import { getObjectBufferFromKey, isS3Configured } from '@/lib/s3';
import { extractS3KeyFromFileUrl } from '@/lib/studentCvPresign';
import { checkDocxZip } from '@/lib/resumeReview/docxZipGuard';
import { extractInChild } from '@/lib/resumeReview/extractInChild';

/**
 * Read the text of ONE student CV row for the review (design §4.1, D10). Also used by Suggest Skills
 * (PH-SEC-02 fix), which replaced its own broken extractor (`extractResumeText.js`, removed) with this one.
 *
 * Never logs, never writes files, never returns CV text in an error. Returned `detail` values are fixed
 * codes for usage counters only.
 */

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
const DOWNLOAD_SLACK_BYTES = 64 * 1024;
export const MAX_PAGES = 6;
export const LOCAL_MAX_CHARS = 30_000;
/** Below this many non-space characters per page read, the PDF text is treated as partial. */
export const LOW_DENSITY_CHARS_PER_PAGE = 200;
export const DOWNLOAD_TIMEOUT_MS = 5_000;

// Spaces and tabs only, so the marker's own line is cleared without joining neighbouring lines.
const PAGE_MARKER = /^[ \t]*--[ \t]*\d+[ \t]+of[ \t]+\d+[ \t]*--[ \t]*$/gim;

/** Remove pdf-parse 2.x page markers ("-- 1 of 3 --") and trailing whitespace. */
export function stripPageMarkers(text) {
  return String(text || '').replace(PAGE_MARKER, '').replace(/\s+$/, '');
}

function kindFromExtension(ext, allowTxt = false) {
  const e = String(ext || '').trim().toLowerCase().replace(/^\./, '');
  if (e === 'pdf') return 'pdf';
  if (e === 'docx') return 'docx';
  if (allowTxt && e === 'txt') return 'txt';
  return null;
}

/** Plain-text CVs (Suggest Skills only): UTF-8, no binary content. Never parsed in a child process. */
function decodeTxt(buf) {
  if (buf.includes(0)) return null;
  return buf.toString('utf8').replace(/^\uFEFF/, '');
}

function magicMatches(kind, buf) {
  if (kind === 'pdf') return buf.length >= 5 && buf.toString('latin1', 0, 5) === '%PDF-';
  if (kind === 'docx') return buf.length >= 4 && buf.readUInt32LE(0) === 0x04034b50;
  return false;
}

function isNotFound(error) {
  const name = String(error?.name || error?.Code || '');
  return name === 'NoSuchKey' || name === 'NotFound' || Number(error?.$metadata?.httpStatusCode) === 404;
}

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve({ __timeout: true }), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

const fail = (reason, detail) => ({ ok: false, reason, ...(detail ? { detail } : {}) });

/**
 * @param {{
 *   row: { file_url?: string, file_size?: number | string | null, file_extension?: string },
 *   config: { extractTimeoutMs: number, extractMaxWorkers: number, extractMaxRssMb: number },
 *   deps?: { getObject?: Function, s3Configured?: Function, extract?: Function },
 *   allowTxt?: boolean,
 * }} input  `allowTxt` (default false; the CV review never sets it) also reads plain-text .txt files.
 */
export async function extractCvText({ row, config, deps = {}, allowTxt = false }) {
  const getObject = deps.getObject || getObjectBufferFromKey;
  const s3Configured = deps.s3Configured || isS3Configured;
  const extract = deps.extract || extractInChild;

  // 1. Format: only PDF and DOCX can be read (D1), plus TXT when the caller opts in. DOC and anything else
  //    are refused.
  const kind = kindFromExtension(row?.file_extension, allowTxt);
  if (!kind) return fail('unsupported_format');

  // 2. Size and location.
  const declared = Number(row?.file_size);
  if (Number.isFinite(declared) && declared > MAX_FILE_BYTES) return fail('file_too_large');
  const fileUrl = String(row?.file_url || '').trim();
  if (!fileUrl) return fail('file_missing');
  if (!s3Configured()) return fail('storage_unavailable', 's3_not_configured');
  const key = extractS3KeyFromFileUrl(fileUrl);
  if (!key) return fail('file_missing', 'bad_url');

  // 3. Download with a time limit.
  let buffer;
  try {
    const got = await withTimeout(getObject(key), DOWNLOAD_TIMEOUT_MS);
    if (got?.__timeout) return fail('storage_unavailable', 'download_timeout');
    buffer = got?.buffer;
  } catch (error) {
    return isNotFound(error) ? fail('file_missing', 's3_not_found') : fail('storage_unavailable', 's3_error');
  }
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) return fail('file_missing', 'empty_object');
  if (buffer.length > MAX_FILE_BYTES + DOWNLOAD_SLACK_BYTES) return fail('file_too_large');

  let parsed;
  if (kind === 'txt') {
    // 4-6 (TXT): no parser involved; refuse binary content.
    const decoded = decodeTxt(buffer);
    if (decoded == null) return fail('extract_failed', 'txt_binary');
    parsed = { ok: true, text: decoded, pagesTotal: null, pagesRead: null };
  } else {
    // 4. Magic bytes must match the stored type.
    if (!magicMatches(kind, buffer)) return fail('extract_failed', 'magic_mismatch');

    // 5. DOCX expansion guard before any parser runs.
    if (kind === 'docx') {
      const guard = checkDocxZip(buffer);
      if (!guard.ok) return fail('extract_failed', `docx_guard_${guard.why}`);
    }

    // 6. Parse in an isolated child process.
    parsed = await extract({
      kind,
      buffer,
      maxPages: MAX_PAGES,
      timeoutMs: config.extractTimeoutMs,
      maxChildren: config.extractMaxWorkers,
      maxRssMb: config.extractMaxRssMb,
    });
    if (!parsed?.ok) {
      const reason = ['busy', 'extract_timeout', 'password_protected', 'unsupported_format'].includes(parsed?.reason)
        ? parsed.reason
        : 'extract_failed';
      return fail(reason, parsed?.detail);
    }
  }

  // 7. Text checks.
  let text = stripPageMarkers(parsed.text);
  const meaningful = text.replace(/\s+/g, '');
  if (!meaningful) return fail('no_text');

  let truncated = false;
  if (text.length > LOCAL_MAX_CHARS) {
    const cut = text.lastIndexOf('\n', LOCAL_MAX_CHARS);
    text = text.slice(0, cut > LOCAL_MAX_CHARS * 0.8 ? cut : LOCAL_MAX_CHARS);
    truncated = true;
  }

  const pagesTotal = kind === 'pdf' ? parsed.pagesTotal : null;
  const pagesRead = kind === 'pdf' ? parsed.pagesRead : null;
  const pageCut = kind === 'pdf' && pagesTotal != null && pagesTotal > MAX_PAGES;
  const lowDensity = kind === 'pdf' && Number(pagesRead) > 0 && meaningful.length / pagesRead < LOW_DENSITY_CHARS_PER_PAGE;

  let partialReason = null;
  if (pageCut) partialReason = 'pages';
  else if (truncated) partialReason = 'length';
  else if (lowDensity) partialReason = 'low_text';

  return {
    ok: true,
    kind,
    text,
    pagesTotal,
    pagesRead,
    charsRead: text.length,
    truncated: truncated || pageCut,
    lowDensity,
    partialReason,
  };
}
