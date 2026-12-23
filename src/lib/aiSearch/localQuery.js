/**
 * Local (no network) query handling for opportunity search: normalization, tokenizing,
 * light stemming, token matching, and extraction of explicit constraints the user typed (amounts,
 * modes, dates, eligibility). The decision to call DeepSeek lives in routing.js.
 */

/** Words that never carry search meaning. */
export const STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'of', 'for', 'to', 'in', 'on', 'at', 'by', 'with', 'from', 'into', 'about',
  'is', 'are', 'am', 'be', 'me', 'my', 'i', 'we', 'you', 'it', 'that', 'this', 'those', 'these', 'which',
  'please', 'any', 'some', 'all', 'that', 'than', 'as', 'who', 'what', 'where', 'when', 'can', 'could',
  'would', 'should', 'will', 'do', 'does', 'get', 'got', 'has', 'have', 'show', 'find', 'give', 'list',
  'looking', 'look', 'want', 'need', 'interested', 'related', 'based', 'focused', 'focus', 'focusing',
  'job', 'jobs', 'role', 'roles', 'position', 'positions', 'opening', 'openings', 'opportunity',
  'opportunities', 'vacancy', 'vacancies', 'work',
]);

/** Strip control characters and collapse whitespace. */
export function cleanQueryText(input) {
  return String(input ?? '')
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Lower-case NFKC text where every non letter/number (except + # ₹) becomes a space. */
export function normalizeText(input) {
  return String(input ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#₹]+/gu, ' ')
    .trim();
}

/** Light stemming: plural -ies/-s and -ing. Short tokens are left alone. */
export function stemToken(token) {
  let t = String(token || '');
  if (t.length > 4 && t.endsWith('ies')) return `${t.slice(0, -3)}y`;
  if (t.length > 5 && t.endsWith('ing')) t = t.slice(0, -3);
  else if (t.length > 3 && t.endsWith('s') && !t.endsWith('ss') && !t.endsWith('us')) t = t.slice(0, -1);
  return t;
}

/** Tokenize free text (field or query) into stemmed tokens. Stopwords are kept. */
export function tokenizeField(text) {
  const norm = normalizeText(text);
  if (!norm) return [];
  return norm.split(' ').filter(Boolean).map(stemToken);
}

/** Tokenize a query and remove stopwords and duplicates. */
export function tokenizeQuery(text) {
  const seen = new Set();
  const out = [];
  for (const raw of normalizeText(text).split(' ').filter(Boolean)) {
    if (STOPWORDS.has(raw)) continue;
    const t = stemToken(raw);
    if (!t || seen.has(t)) continue;
    seen.add(t);
    out.push(t);
  }
  return out;
}

/** True when a and b differ by at most one insertion, deletion or substitution. */
export function withinOneEdit(a, b) {
  if (a === b) return true;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < la && j < lb) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
      continue;
    }
    edits += 1;
    if (edits > 1) return false;
    if (la > lb) i += 1;
    else if (lb > la) j += 1;
    else {
      i += 1;
      j += 1;
    }
  }
  return edits + (la - i) + (lb - j) <= 1;
}

/**
 * Does a stemmed query token match a stemmed field token?
 * Equal, or query prefix of the field token (length >= 3), or one typo (both >= 5 chars).
 */
export function tokenMatches(queryToken, fieldToken) {
  if (!queryToken || !fieldToken) return false;
  if (queryToken === fieldToken) return true;
  if (queryToken.length >= 3 && fieldToken.startsWith(queryToken)) return true;
  if (queryToken.length >= 5 && fieldToken.length >= 5 && withinOneEdit(queryToken, fieldToken)) return true;
  return false;
}

/**
 * Words that describe HOW to filter rather than WHAT to find. They are removed from the text
 * requirement of a natural-language query, because the constraint extractor (or the AI) handles them.
 */
export const CUE_TOKENS = new Set(
  [
    'pay', 'paying', 'pays', 'paid', 'stipend', 'salary', 'ctc', 'inr', 'rs', 'lpa', 'lakh', 'lakhs',
    'lac', 'lacs', 'k', 'per', 'year', 'yr', 'annum', 'annual', 'annually', 'yearly', 'pa', 'monthly', 'pm', 'mo',
    'between', 'over', 'above', 'under', 'below', 'more', 'less', 'least', 'than', 'up', 'minimum', 'maximum',
    'closing', 'closes', 'close', 'deadline', 'due', 'starting', 'starts', 'start', 'ending', 'ends', 'end',
    'this', 'next', 'month', 'week', 'today', 'tomorrow', 'day', 'within', 'before', 'after', 'by',
    'eligible', 'apply', 'applied', 'remote', 'hybrid', 'virtual', 'onsite', 'online', 'wfh', 'campus',
    'january', 'february', 'march', 'april', 'june', 'july', 'august', 'september', 'october', 'november', 'december',
  ].map((w) => stemToken(w)),
);

/** True for tokens like "15", "15k", "1,50,000", "₹", "₹50". */
export function isNumericLikeToken(token) {
  return /^₹$|^₹?\d[\d,.]*(k|lpa|l)?$/.test(String(token || ''));
}

const MONTHS = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
];
const MONTH_SHORT = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const PAY_DIRECTION_MIN = /^(over|above|more than|at least|atleast|minimum|min|>=|>|greater than)$/;
const PAY_DIRECTION_MAX = /^(under|below|less than|up to|upto|maximum|max|<=|<|within)$/;
const TIME_WORD_AFTER = /^\s*(years?|yrs?|months?|days?|weeks?|hours?|mo\b|openings?|vacancies|students?|people)/;

const PAY_RE =
  /(?:(over|above|more than|at least|atleast|minimum|min|greater than|under|below|less than|up to|upto|maximum|max)\s+)?(₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)\s*(?:(k|lpa|lakhs?|lacs?|l)\b)?(\s*\+)?/gi;

/** "Between A and B", "A-B", "A to B" with a unit or currency on at least one side. */
const PAY_RANGE_RE =
  /(\bbetween\s+)?(₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|lpa|lakhs?|lacs?|l)?\s*(-|–|—|\bto\b|\band\b)\s*(₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)\s*(?:(k|lpa|lakhs?|lacs?|l)\b)?/gi;

/** Strict bounds: "more than 8 lakh" excludes exactly 8 lakh; "at least 8 lakh" includes it. */
const PAY_STRICT = /^(over|above|more than|greater than|under|below|less than)$/;

/** Pay period words. Long forms anywhere in the query; "pm"/"pa" only right after the amount. */
const PERIOD_MONTH_RE = /\b(per\s+month|a\s+month|every\s+month|monthly|per\s+mo)\b|\/\s*(month|mo|mth)\b/i;
const PERIOD_YEAR_RE = /\b(per\s+(year|yr|annum)|a\s+year|every\s+year|annually|yearly|annual)\b|\/\s*(year|yr|annum)\b/i;
const PERIOD_MONTH_AFTER = /^\s*(pm|p\.m\.?)(?![a-z])/i;
const PERIOD_YEAR_AFTER = /^\s*(pa|p\.a\.?)(?![a-z])/i;

function unitOf(raw) {
  const u = raw ? raw.toLowerCase() : '';
  return u === 'k' ? 'k' : u ? 'lakh' : 'plain';
}
const UNIT_MULT = { k: 1_000, lakh: 100_000, plain: 1 };

function payPeriod(src, after, unitRaws) {
  if (unitRaws.some((u) => u && u.toLowerCase() === 'lpa')) return 'year';
  const month = PERIOD_MONTH_RE.test(src) || PERIOD_MONTH_AFTER.test(after);
  const year = PERIOD_YEAR_RE.test(src) || PERIOD_YEAR_AFTER.test(after);
  if (month && !year) return 'month';
  if (year && !month) return 'year';
  return null;
}

/**
 * Extract the explicit pay criterion the user typed. Returns null when nothing unambiguous is found.
 * `unit` is a hint ('lakh', 'k' or 'plain'); `period` is 'month', 'year' or null when the user said so.
 * The page decides the meaning (monthly stipend or annual pay) and converts by period.
 * Single figures carry strictness: "more than"/"over"/"under" exclude the amount itself,
 * "at least"/"up to"/a bare figure include it. Both ends of a range are inclusive.
 * @returns {{ minInr: number | null, maxInr: number | null, minInclusive: boolean, maxInclusive: boolean,
 *             unit: 'lakh' | 'k' | 'plain', period: 'month' | 'year' | null } | null}
 */
export function extractPayConstraint(text) {
  const src = String(text ?? '');

  PAY_RANGE_RE.lastIndex = 0;
  let r;
  while ((r = PAY_RANGE_RE.exec(src)) !== null) {
    const [full, between, curA, aRaw, unitA, sep, curB, bRaw, unitB] = r;
    const sepWord = sep.trim().toLowerCase();
    if (sepWord === 'and' && !between) continue;
    if (!(unitA || unitB || curA || curB)) continue;
    const after = src.slice(r.index + full.length);
    if (!unitA && !unitB && TIME_WORD_AFTER.test(after)) continue;
    const uA = unitOf(unitA || unitB);
    const uB = unitOf(unitB || unitA);
    let lo = Number(String(aRaw).replace(/,/g, '')) * UNIT_MULT[uA];
    let hi = Number(String(bRaw).replace(/,/g, '')) * UNIT_MULT[uB];
    if (!Number.isFinite(lo) || !Number.isFinite(hi) || lo <= 0 || hi <= 0) continue;
    if (lo > hi) [lo, hi] = [hi, lo];
    const unit = uA === 'lakh' || uB === 'lakh' ? 'lakh' : uA === 'k' || uB === 'k' ? 'k' : 'plain';
    return {
      minInr: Math.round(lo),
      maxInr: Math.round(hi),
      minInclusive: true,
      maxInclusive: true,
      unit,
      period: payPeriod(src, after, [unitA, unitB]),
    };
  }

  PAY_RE.lastIndex = 0;
  let m;
  while ((m = PAY_RE.exec(src)) !== null) {
    const [full, dirWord, currency, numRaw, unitRaw, plus] = m;
    const after = src.slice(m.index + full.length);
    const num = Number(String(numRaw).replace(/,/g, ''));
    if (!Number.isFinite(num) || num <= 0) continue;
    const unit = unitOf(unitRaw);
    const hasCue = Boolean(dirWord || currency || unitRaw || plus);
    if (!hasCue) continue;
    if (unit === 'plain' && TIME_WORD_AFTER.test(after)) continue;
    if (unit === 'plain' && !currency && !dirWord && !plus) continue;
    // A bare small number after a direction word ("over 3") is not money.
    if (unit === 'plain' && !currency && num < 1000) continue;
    const dir = dirWord ? dirWord.toLowerCase() : '';
    const amount = Math.round(num * UNIT_MULT[unit]);
    const inclusive = !PAY_STRICT.test(dir);
    const isMax = PAY_DIRECTION_MAX.test(dir);
    return {
      minInr: isMax ? null : amount,
      maxInr: isMax ? amount : null,
      minInclusive: isMax ? true : inclusive,
      maxInclusive: isMax ? inclusive : true,
      unit,
      period: payPeriod(src, after, [unitRaw]),
    };
  }
  return null;
}

/** @param {string} norm normalized text */
function extractModes(norm) {
  const modes = [];
  if (/\b(remote|wfh|work from home)\b/.test(norm)) modes.push('remote');
  if (/\bhybrid\b/.test(norm)) modes.push('hybrid');
  if (/\b(onsite|on site)\b/.test(norm) && !/\bon campus\b/.test(norm)) modes.push('onsite');
  if (/\bon campus\b/.test(norm)) modes.push('on_campus');
  if (/\boff campus\b/.test(norm)) modes.push('off_campus');
  if (/\b(virtual|online)\b/.test(norm)) modes.push('virtual');
  return modes;
}

function monthNumber(word) {
  const w = String(word || '').toLowerCase();
  let i = MONTHS.indexOf(w);
  if (i < 0) i = MONTH_SHORT.indexOf(w.slice(0, 3));
  return i >= 0 ? i + 1 : null;
}

/**
 * Extract an explicit date phrase. `field` is the cue ('deadline' | 'start' | 'end' | 'drive') or null.
 * Presets use the same grammar the intent schema accepts.
 */
export function extractDateConstraint(text) {
  const norm = normalizeText(text);
  let preset = null;
  let m;
  if ((m = /\b(?:in|within|next|in the next)\s+(\d{1,3})\s+days?\b/.exec(norm))) {
    const n = Number(m[1]);
    if (n >= 1 && n <= 365) preset = `within_days:${n}`;
  } else if (/\bnext month\b/.test(norm)) preset = 'next_month';
  else if (/\bthis month\b/.test(norm)) preset = 'this_month';
  else if (/\bthis week\b/.test(norm)) preset = 'this_week';
  else if (/\btomorrow\b/.test(norm)) preset = 'tomorrow';
  else if (/\btoday\b/.test(norm)) preset = 'today';
  else if ((m = /\b(?:in|during|by|before|of)\s+(january|february|march|april|may|june|july|august|september|october|november|december)\b/.exec(norm))) {
    const n = monthNumber(m[1]);
    if (n) preset = `month:${n}`;
  }
  if (!preset) return null;
  let field = null;
  if (/\b(closing|closes|close|deadline|due|last date|apply by|applications? (?:close|end))\b/.test(norm)) field = 'deadline';
  else if (/\b(start|starts|starting|begin|begins|beginning|commence)\b/.test(norm)) field = 'start';
  else if (/\b(end|ends|ending|finish|finishes)\b/.test(norm)) field = 'end';
  else if (/\bdrives?\b/.test(norm)) field = 'drive';
  return { field, preset };
}

/** True when the user explicitly asks for what they can apply to now. */
export function extractEligibleOnly(text) {
  const norm = normalizeText(text);
  return /\b(i am eligible|eligible for me|eligible to apply|that i can apply|i can apply|can i apply|eligible (?:opportunities|jobs|internships|drives|hackathons|projects))\b/.test(
    norm,
  );
}

/**
 * Pull explicit constraints out of what the user typed.
 * @returns {{ pay: ReturnType<typeof extractPayConstraint>, modes: string[], date: ReturnType<typeof extractDateConstraint>, eligibleOnly: boolean }}
 */
export function extractLocalConstraints(text) {
  const cleaned = cleanQueryText(text);
  return {
    pay: extractPayConstraint(cleaned),
    modes: extractModes(normalizeText(cleaned)),
    date: extractDateConstraint(cleaned),
    eligibleOnly: extractEligibleOnly(cleaned),
  };
}
