/**
 * Rank SuperAdmin catalogue entries for the student Certifications name field.
 * Exact, prefix and word-prefix matches beat incidental substrings such as
 * "da" inside "Fundamentals".
 */

const MAX_RESULTS = 8;

function normalize(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9+]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function words(value) {
  const text = normalize(value);
  return text ? text.split(' ') : [];
}

function wordPrefixMatch(value, query) {
  return words(value).some((word) => word.startsWith(query));
}

function allQueryWordsMatch(value, queryWords) {
  const hay = words(value);
  return queryWords.every((part) => hay.some((word) => word.startsWith(part)));
}

/**
 * @param {{ name?: string, issuer?: string, aliases?: string[] }} entry
 * @param {string} query
 * @returns {number} 0 when the entry should be hidden
 */
export function scoreCertificationMatch(entry, query) {
  const q = normalize(query);
  if (!q) return 0;
  const name = normalize(entry?.name);
  const issuer = normalize(entry?.issuer);
  const aliases = (entry?.aliases || []).map(normalize).filter(Boolean);
  const queryWords = q.split(' ');

  if (name === q) return 100;
  if (aliases.includes(q)) return 95;
  if (name.startsWith(q)) return 90;
  if (aliases.some((alias) => alias.startsWith(q))) return 85;
  if (wordPrefixMatch(entry?.name, q)) return 80;
  if ((entry?.aliases || []).some((alias) => wordPrefixMatch(alias, q))) return 75;
  if (queryWords.length > 1 && allQueryWordsMatch(entry?.name, queryWords)) return 72;
  if (queryWords.length > 1 && (entry?.aliases || []).some((alias) => allQueryWordsMatch(alias, queryWords))) return 68;
  if (issuer === q || issuer.startsWith(q)) return 64;
  if (wordPrefixMatch(entry?.issuer, q)) return 60;
  if (queryWords.length > 1 && allQueryWordsMatch(`${entry?.name || ''} ${entry?.issuer || ''}`, queryWords)) return 55;

  // Longer queries may still use a contained match, after the stronger ranks.
  if (q.length >= 3) {
    if (name.includes(q) || aliases.some((alias) => alias.includes(q))) return 20;
    if (issuer.includes(q)) return 10;
  }
  return 0;
}

/**
 * @param {object[]} entries
 * @param {string} query
 * @param {number} [limit]
 */
export function rankCertificationCatalogue(entries, query, limit = MAX_RESULTS) {
  const list = Array.isArray(entries) ? entries : [];
  return list
    .map((entry, index) => ({ entry, index, score: scoreCertificationMatch(entry, query) }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || String(a.entry?.name || '').localeCompare(String(b.entry?.name || '')) || a.index - b.index)
    .slice(0, limit)
    .map((row) => row.entry);
}
