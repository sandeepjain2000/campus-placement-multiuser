'use client';

/**
 * State and logic for the shared opportunity search box.
 *
 * Behaviour (requirements R1, R2, R9, R11; design 4):
 *  - Typing filters and ranks LOCALLY and instantly (120 ms debounce) with the deterministic scorer.
 *    Typing never calls DeepSeek.
 *  - Only an explicit submit may call the interpret route, and only when `decideSearchRoute` says the
 *    local interpreter cannot account for the query. Simple keyword and constraint queries never do.
 *  - The first call needs the privacy notice to be acknowledged. "Search without AI" skips the call.
 *  - Interpretations are cached per tab session by page and text. The same text again makes no call.
 *  - A request can be cancelled (Escape) and times out on the client after 12 seconds.
 *  - Every failure (unavailable, disabled, rate limited, budget, invalid, network) leaves the local
 *    results exactly as they were. The page is never blocked.
 *  - The query is only sent in a POST body; nothing is logged.
 *
 * `items` is the list the page already holds (the browse API result). Nothing here fetches postings.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { rankOpportunities } from '@/lib/aiSearch/scorer';
import { applyCapabilities, getPageAdapter } from '@/lib/aiSearch/pageAdapters';
import { buildSearchSpec } from '@/lib/aiSearch/searchSpec';
import { decideSearchRoute } from '@/lib/aiSearch/routing';
import { validateIntent } from '@/lib/aiSearch/intentSchema';
import { cleanQueryText, normalizeText } from '@/lib/aiSearch/localQuery';
import { applyRefinementChip, buildRefinementChips, buildUnderstoodChips, removeChip } from '@/lib/aiSearch/chips';
import {
  AI_SEARCH_NOTICE_TEXT,
  AI_SEARCH_NOTICE_VERSION,
  AI_SEARCH_STATUS_MESSAGES,
  rateLimitedMessage,
  readNoticeAck,
  writeNoticeAck,
} from '@/lib/aiSearch/notice';

export const SEARCH_DEBOUNCE_MS = 120;
export const AI_CLIENT_TIMEOUT_MS = 12_000;
export const MIN_AI_QUERY_LENGTH = 3;
export const MAX_AI_QUERY_LENGTH = 300;
const ENDPOINT = '/api/student/opportunity-search/interpret';

const IDLE = { status: 'idle', forKey: null, intent: null, retryAfterSec: 0 };
const NO_OPS = [];
const queryKey = (text) => normalizeText(cleanQueryText(text));

function browserStorage() {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** Default transport: POST the text in the body (never in the URL). */
async function defaultInterpret({ page, text, signal }) {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ page, text }),
    signal,
    cache: 'no-store',
  });
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { status: res.status, body };
}

/**
 * @param {{
 *   page: 'drives'|'internship'|'job'|'project'|'hackathon',
 *   items: object[],
 *   eligibility?: object | null,
 *   now?: Date,
 *   interpret?: (args: { page: string, text: string, signal: AbortSignal }) => Promise<{ status: number, body: any }>,
 *   storage?: Storage | null,
 * }} options
 */
export function useOpportunitySearch({ page, items, eligibility = null, now: nowOverride, interpret = defaultInterpret, storage }) {
  const adapter = getPageAdapter(page);
  const safeItems = useMemo(() => (Array.isArray(items) ? items : []), [items]);

  const [query, setQuery] = useState('');
  const [committed, setCommitted] = useState(''); // the text local ranking currently uses
  const [ai, setAi] = useState(IDLE);
  const [needsNotice, setNeedsNotice] = useState(false);
  const [opsState, setOpsState] = useState({ key: '', list: [] });
  const [includeMissing, setIncludeMissing] = useState([]);

  const cache = useRef(new Map()); // `${page}|${key}` -> validated intent, per tab session
  const aiOff = useRef(false); // server said AI is disabled: stop calling for this session
  const noticeAck = useRef(null); // lazily read from storage
  const pendingText = useRef('');
  const controller = useRef(null);
  const callId = useRef(0);
  const timedOut = useRef(false);
  const mounted = useRef(true);

  const store = storage === undefined ? browserStorage() : storage;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      controller.current?.abort();
    };
  }, []);

  // Instant local ranking: blank clears at once, other text after a short debounce.
  useEffect(() => {
    if (!query.trim()) {
      setCommitted('');
      return undefined;
    }
    const t = setTimeout(() => setCommitted(query), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [query]);

  const currentKey = queryKey(committed);
  const aiForCurrent = ai.forKey && ai.forKey === currentKey ? ai : IDLE;
  const activeIntent = aiForCurrent.status === 'ready' ? aiForCurrent.intent : null;

  const baseSpec = useMemo(
    () =>
      applyCapabilities(
        buildSearchSpec({ rawQuery: committed, page, intent: activeIntent, defaultDateField: adapter.defaultDateField }),
        adapter,
      ),
    [committed, page, activeIntent, adapter],
  );

  const specKey = `${committed}|${activeIntent ? currentKey : ''}`;
  const ops = opsState.key === specKey ? opsState.list : NO_OPS;
  const spec = useMemo(() => {
    let s = baseSpec;
    for (const op of ops) {
      if (op.type === 'remove') {
        const chip = buildUnderstoodChips(s).find((c) => c.id === op.id);
        if (chip) s = removeChip(s, chip);
      } else {
        s = applyRefinementChip(s, op.chip);
      }
    }
    return s;
  }, [baseSpec, ops]);

  // The clock is read again whenever the list or the criteria change, so deadline windows stay current.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const now = useMemo(() => nowOverride ?? new Date(), [nowOverride, spec, safeItems]);
  const active = Boolean(committed.trim());

  const ranked = useMemo(
    () => rankOpportunities({ items: safeItems, adapter, spec, now, eligibility, includeMissing }),
    [safeItems, adapter, spec, now, eligibility, includeMissing],
  );

  const chips = useMemo(() => (active ? buildUnderstoodChips(spec) : []), [active, spec]);
  const refinements = useMemo(
    () =>
      active
        ? buildRefinementChips({ results: ranked.results, adapter, spec, rankArgs: { items: safeItems, now, eligibility, includeMissing } })
        : [],
    [active, ranked, adapter, spec, safeItems, now, eligibility, includeMissing],
  );

  const results = useMemo(() => ranked.results.map((r) => r.item), [ranked]);

  const finish = useCallback((id, next) => {
    if (!mounted.current || id !== callId.current) return;
    setAi(next);
  }, []);

  const runCall = useCallback(
    async (text) => {
      const key = queryKey(text);
      const cacheKey = `${page}|${key}`;
      const id = ++callId.current;
      controller.current?.abort();
      const ctl = new AbortController();
      controller.current = ctl;
      timedOut.current = false;
      const timer = setTimeout(() => {
        timedOut.current = true;
        ctl.abort();
      }, AI_CLIENT_TIMEOUT_MS);
      setAi({ status: 'loading', forKey: key, intent: null, retryAfterSec: 0 });
      try {
        const { status, body } = await interpret({ page, text, signal: ctl.signal });
        if (body?.ok === true) {
          const v = validateIntent(body.intent, { page });
          if (v.ok) {
            cache.current.set(cacheKey, v.intent);
            finish(id, { status: 'ready', forKey: key, intent: v.intent, retryAfterSec: 0 });
          } else {
            finish(id, { status: 'unavailable', forKey: key, intent: null, retryAfterSec: 0 });
          }
        } else if (body?.reason === 'disabled') {
          aiOff.current = true;
          finish(id, IDLE); // quiet: the box simply keeps working as keyword search
        } else if (body?.reason === 'browse_blocked') {
          finish(id, IDLE);
        } else if (body?.reason === 'rate_limited') {
          finish(id, { status: 'rate_limited', forKey: key, intent: null, retryAfterSec: Number(body.retryAfterSec) || 0 });
        } else if (body?.reason === 'budget') {
          finish(id, { status: 'budget', forKey: key, intent: null, retryAfterSec: 0 });
        } else if (status === 400 || body?.reason === 'invalid_input') {
          finish(id, { status: 'invalid', forKey: key, intent: null, retryAfterSec: 0 });
        } else {
          finish(id, { status: 'unavailable', forKey: key, intent: null, retryAfterSec: 0 });
        }
      } catch {
        // Aborted by the user: back to idle. Timed out or network failure: unavailable.
        finish(id, timedOut.current || !ctl.signal.aborted ? { status: 'unavailable', forKey: key, intent: null, retryAfterSec: 0 } : IDLE);
      } finally {
        clearTimeout(timer);
        if (controller.current === ctl) controller.current = null;
      }
    },
    [finish, interpret, page],
  );

  /** Explicit submit (Enter or the inline search icon). */
  const submit = useCallback(() => {
    const text = cleanQueryText(query);
    setCommitted(query);
    if (!text) {
      setAi(IDLE);
      return;
    }
    const key = queryKey(text);
    if (safeItems.length === 0) {
      setAi(IDLE); // nothing to rank, so nothing to interpret (R2.6)
      return;
    }
    const decision = decideSearchRoute({ text, page, items: safeItems });
    if (decision.route === 'local' || aiOff.current) {
      setAi(IDLE);
      return;
    }
    if (text.length < MIN_AI_QUERY_LENGTH || text.length > MAX_AI_QUERY_LENGTH || !/[\p{L}\p{N}]/u.test(text)) {
      setAi({ status: 'invalid', forKey: key, intent: null, retryAfterSec: 0 });
      return;
    }
    const cached = cache.current.get(`${page}|${key}`);
    if (cached) {
      setAi({ status: 'ready', forKey: key, intent: cached, retryAfterSec: 0 });
      return;
    }
    if (noticeAck.current === null) noticeAck.current = readNoticeAck(store);
    if (!noticeAck.current) {
      pendingText.current = text;
      setNeedsNotice(true);
      return;
    }
    runCall(text);
  }, [query, safeItems, page, store, runCall]);

  const acceptNotice = useCallback(() => {
    noticeAck.current = true;
    writeNoticeAck(store);
    setNeedsNotice(false);
    const text = pendingText.current;
    pendingText.current = '';
    if (text) runCall(text);
  }, [store, runCall]);

  const declineNotice = useCallback(() => {
    pendingText.current = '';
    setNeedsNotice(false);
    setAi(IDLE);
  }, []);

  const cancel = useCallback(() => {
    controller.current?.abort();
  }, []);

  const clear = useCallback(() => {
    controller.current?.abort();
    callId.current += 1;
    pendingText.current = '';
    setNeedsNotice(false);
    setQuery('');
    setCommitted('');
    setAi(IDLE);
    setIncludeMissing([]);
  }, []);

  const removeChipById = useCallback(
    (chip) => {
      if (!chip?.remove) return;
      setOpsState((prev) => ({ key: specKey, list: [...(prev.key === specKey ? prev.list : []), { type: 'remove', id: chip.id }] }));
    },
    [specKey],
  );

  const applyRefinement = useCallback(
    (chip) => {
      setOpsState((prev) => ({ key: specKey, list: [...(prev.key === specKey ? prev.list : []), { type: 'refine', chip }] }));
    },
    [specKey],
  );

  const toggleIncludeMissing = useCallback((constraint) => {
    setIncludeMissing((prev) => (prev.includes(constraint) ? prev.filter((c) => c !== constraint) : [...prev, constraint]));
  }, []);

  // A new search text starts with a clean slate of "include missing" choices.
  useEffect(() => {
    setIncludeMissing([]);
  }, [currentKey]);

  const aiStatus = aiForCurrent.status;
  const statusMessage =
    aiStatus === 'loading'
      ? AI_SEARCH_STATUS_MESSAGES.loading
      : aiStatus === 'rate_limited'
        ? rateLimitedMessage(aiForCurrent.retryAfterSec)
        : aiStatus === 'unavailable' || aiStatus === 'budget' || aiStatus === 'invalid'
          ? AI_SEARCH_STATUS_MESSAGES[aiStatus]
          : '';

  const total = ranked.results.length;
  const announcement = !active
    ? ''
    : statusMessage
      ? statusMessage
      : ranked.globalBlockedReason
        ? ranked.globalBlockedReason
        : `${total} ${total === 1 ? 'result' : 'results'}${aiStatus === 'ready' ? '. AI interpreted your search.' : ''}`;

  return {
    page,
    query,
    setQuery,
    submit,
    clear,
    cancel,
    active,
    loading: aiStatus === 'loading',
    ai: { status: aiStatus, retryAfterSec: aiForCurrent.retryAfterSec, message: statusMessage },
    notice: {
      needed: needsNotice,
      text: AI_SEARCH_NOTICE_TEXT,
      version: AI_SEARCH_NOTICE_VERSION,
      accept: acceptNotice,
      decline: declineNotice,
    },
    spec,
    chips,
    refinements,
    removeChip: removeChipById,
    applyRefinement,
    results,
    ranked: ranked.results,
    total,
    excludedForMissingData: ranked.excludedForMissingData,
    includeMissing,
    toggleIncludeMissing,
    globalBlockedReason: ranked.globalBlockedReason,
    announcement,
  };
}
