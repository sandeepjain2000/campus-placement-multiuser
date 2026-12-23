import { containsPlaceholder, isOnlyPlaceholders } from '@/lib/resumeReview/redact';
import { isAllowedTerm } from '@/lib/resumeReview/termAllowList';
import { hasMixedSpellingStyles } from '@/lib/resumeReview/spellingStyles';
import { containsRewrite, FIXED_ISSUE, FIXED_SUGGESTION, prepareCvText } from '@/lib/resumeReview/rewriteGuard';

/**
 * Validation of the AI reply (design §7.3, requirements R5, R6, R11, N2.3, N4.4).
 *
 * The reply is untrusted. Whole-reply problems reject everything; per-finding problems drop just that
 * finding. A quote must occur exactly in the redacted text that was sent; it is then mapped back to the
 * student's original text for display, so placeholders never reach the screen. Nothing is logged.
 */

export const AI_TYPES = Object.freeze({
  spelling_grammar: ['spelling', 'grammar', 'punctuation', 'tense', 'spelling_variant_mix'],
  best_practices: ['vague_description', 'long_paragraph', 'section_order'],
  missing_details: ['entry_without_description'],
});

const ALLOWED_SEVERITY = Object.freeze({
  spelling: ['fix', 'recommended'],
  grammar: ['fix', 'recommended'],
  punctuation: ['fix', 'recommended'],
  tense: ['recommended'],
  spelling_variant_mix: ['optional'],
  vague_description: ['recommended', 'optional'],
  long_paragraph: ['recommended', 'optional'],
  section_order: ['recommended', 'optional'],
  entry_without_description: ['recommended'],
});

const SPELLING_TYPES = new Set(['spelling', 'grammar', 'punctuation', 'tense', 'spelling_variant_mix']);
const MAX_ITEMS = 60;
const MAX_PER_CATEGORY = 20;
const LIMITS = { section: 40, quote: 160, issue: 220, suggestion: 220, replacement: 60 };
const SEVERITY_ORDER = { fix: 0, recommended: 1, optional: 2 };

const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const TAG = /<[^>]*>/;
const LINKISH = /https?:|www\./i;

const collapse = (s) => String(s).replace(/\s+/g, ' ').trim();

function cleanString(value, max, { allowEmpty = false } = {}) {
  if (typeof value !== 'string') return null;
  const s = collapse(value);
  if (!allowEmpty && !s) return null;
  if (s.length > max || CONTROL.test(value) || TAG.test(s)) return null;
  return s;
}

/** Find `quote` in `text` exactly, also tolerating differences in whitespace. Returns [start, end] or null. */
function locate(text, quote) {
  const direct = text.indexOf(quote);
  if (direct >= 0) return [direct, direct + quote.length];
  const pattern = quote
    .split(/\s+/)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('\\s+');
  const m = new RegExp(pattern).exec(text);
  return m ? [m.index, m.index + m[0].length] : null;
}

/**
 * @param {unknown} raw  parsed JSON from the model
 * @param {{ redactedText: string, originalText: string, mapRange: (s: number, e: number) => ({ start: number, end: number } | null) }} ctx
 * @returns {{ ok: true, findings: object[], dropped: Record<string, number> } | { ok: false, reason: 'invalid' }}
 */
export function validateAiReview(raw, ctx) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, reason: 'invalid' };
  const items = raw.findings;
  if (!Array.isArray(items) || items.length > MAX_ITEMS) return { ok: false, reason: 'invalid' };

  const dropped = {};
  const drop = (why) => {
    dropped[why] = (dropped[why] || 0) + 1;
  };
  const kept = [];
  const seen = new Set();
  const cvPrepared = prepareCvText(ctx.originalText ?? ctx.redactedText);

  items.forEach((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return drop('shape');
    const { category, type, severity } = item;
    if (!AI_TYPES[category] || !AI_TYPES[category].includes(type)) return drop('type');
    if (!ALLOWED_SEVERITY[type].includes(severity)) return drop('severity');

    const section = cleanString(item.section ?? '', LIMITS.section, { allowEmpty: true });
    const quote = cleanString(item.quote, LIMITS.quote);
    let issue = cleanString(item.issue, LIMITS.issue);
    let suggestion = cleanString(item.suggestion, LIMITS.suggestion);
    if (section === null || !quote || !issue || !suggestion) return drop('field');
    if (LINKISH.test(issue) || LINKISH.test(suggestion)) return drop('field');

    // D5/AC5.4: free text must not carry a rewritten sentence; replace it with fixed guidance.
    if (containsRewrite(issue, cvPrepared, { field: 'issue' })) {
      issue = FIXED_ISSUE[type];
      dropped.rewrite_text_replaced = (dropped.rewrite_text_replaced || 0) + 1;
    }
    if (containsRewrite(suggestion, cvPrepared, { field: 'suggestion' })) {
      suggestion = FIXED_SUGGESTION[type];
      dropped.rewrite_text_replaced = (dropped.rewrite_text_replaced || 0) + 1;
    }

    // A replacement that breaks the rules (sentence rewrite, link, wrong finding type, same as the
    // quote) is removed; the finding itself stays (measured 2026-12-11: valid grammar findings were
    // being lost only because the suggested rewrite was 7+ words).
    let replacement = null;
    if (item.replacement != null && item.replacement !== '') {
      const r = SPELLING_TYPES.has(type) ? cleanString(item.replacement, LIMITS.replacement) : null;
      const ok =
        r && !LINKISH.test(r) && r.split(/\s+/).length <= 6 && r.toLowerCase() !== quote.toLowerCase();
      if (ok) replacement = r;
      else dropped.replacement_removed = (dropped.replacement_removed || 0) + 1;
    }

    if (isOnlyPlaceholders(quote)) return drop('placeholder');
    if (SPELLING_TYPES.has(type) && containsPlaceholder(quote)) return drop('placeholder');
    if ((type === 'spelling' || type === 'spelling_variant_mix') && isAllowedTerm(quote)) return drop('allow_list');
    // AC5.3: both styles are correct; "mixed" only when the CV really uses both.
    if (type === 'spelling_variant_mix' && !hasMixedSpellingStyles(ctx.originalText ?? ctx.redactedText)) return drop('variant_single_style');

    const at = locate(ctx.redactedText, quote);
    if (!at) return drop('quote_not_found');
    const mapped = ctx.mapRange(at[0], at[1]);
    if (!mapped) return drop('quote_not_found');
    const shownQuote = collapse(ctx.originalText.slice(mapped.start, mapped.end));
    if (!shownQuote) return drop('quote_not_found');

    const key = `${type}|${shownQuote.toLowerCase()}`;
    if (seen.has(key)) return drop('duplicate');
    seen.add(key);

    kept.push({
      id: `ai:${index}`,
      category,
      type,
      severity,
      section: section || 'Whole CV',
      quote: shownQuote,
      issue,
      suggestion,
      ...(replacement ? { replacement } : {}),
      source: 'ai',
      order: index,
    });
  });

  // At most MAX_PER_CATEGORY per category, most important first.
  const findings = [];
  for (const category of Object.keys(AI_TYPES)) {
    const list = kept
      .filter((f) => f.category === category)
      .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || a.order - b.order);
    if (list.length > MAX_PER_CATEGORY) dropped.over_limit = (dropped.over_limit || 0) + list.length - MAX_PER_CATEGORY;
    findings.push(...list.slice(0, MAX_PER_CATEGORY));
  }
  for (const f of findings) delete f.order;

  return { ok: true, findings, dropped };
}
