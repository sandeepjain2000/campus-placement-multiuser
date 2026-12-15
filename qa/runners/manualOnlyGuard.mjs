/**
 * Stops the xlsx runners from marking a case Pass just because a page loaded.
 *
 * - Retired generic placeholders (TC-NN-UNIV-01, TC-NN-PERF-01, …) were removed from the
 *   main workbook on 2026-12-11. If one comes back in a case JSON, it is reported Not Run.
 * - IDs in qa/data/placementhub_manual_only_ids.json are concrete workflow cases with no
 *   executor yet. They must be run by hand; a route load proves nothing for them.
 */
import fs from 'node:fs';
import path from 'node:path';

export const RETIRED_GENERIC_ID =
  /^TC-\d\d-(UNIV|AUD|BIZ|COMP|CONS|DB|ERR|FUNC|INT|NAV|NOTIF|PERF|REC|REP|SEC|STATE|UI|VAL|A11Y)-\d\d$/;

const MANUAL_ONLY_PATH = path.join(process.cwd(), 'qa/data/placementhub_manual_only_ids.json');

let manualOnlyIds = null;

function loadManualOnlyIds() {
  if (manualOnlyIds) return manualOnlyIds;
  try {
    const parsed = JSON.parse(fs.readFileSync(MANUAL_ONLY_PATH, 'utf8'));
    manualOnlyIds = new Set(Array.isArray(parsed?.ids) ? parsed.ids : []);
  } catch {
    manualOnlyIds = new Set();
  }
  return manualOnlyIds;
}

/**
 * @param {string} id
 * @returns {string | null} Not Run reason, or null when the runner may handle the case.
 */
export function manualOnlyReason(id) {
  const tcId = String(id || '').trim();
  if (RETIRED_GENERIC_ID.test(tcId)) {
    return 'Retired generic placeholder (removed from the workbook on 2026-12-11). Not a runnable case.';
  }
  if (loadManualOnlyIds().has(tcId)) {
    return 'Manual-only case. A page load does not prove this flow; run the steps by hand.';
  }
  return null;
}
