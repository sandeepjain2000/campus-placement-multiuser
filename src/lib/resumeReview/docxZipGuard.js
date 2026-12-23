import zlib from 'node:zlib';

/**
 * DOCX expansion guard (design §4.1 step 5, AC3.8). Runs in the server process BEFORE any DOCX
 * parser sees the file, so a compressed file cannot make the parser expand it hugely.
 *
 * 1. Central directory checks: no ZIP64, no encryption, at most MAX_ENTRIES entries, only stored or
 *    deflated entries, declared totals within limits, every offset inside the file.
 * 2. A real inflate of every deflated entry with `maxOutputLength` equal to its declared size. Declared
 *    sizes can lie; the real inflate cannot, and it stops as soon as the output would exceed what the
 *    entry declared. Peak memory is therefore bounded by the (already limited) declared sizes.
 *
 * Returns { ok: true } or { ok: false, why } where `why` is a fixed code for metadata only.
 */

export const DOCX_GUARD_LIMITS = Object.freeze({
  maxEntries: 2_000,
  maxTotalBytes: 20 * 1024 * 1024,
  maxDocumentXmlBytes: 10 * 1024 * 1024,
});

const SIG_EOCD = 0x06054b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_LOCAL = 0x04034b50;
const SIG_ZIP64_LOCATOR = 0x07064b50;
const SIG_ZIP64_EOCD = 0x06064b50;

function findEocd(buf) {
  const min = Math.max(0, buf.length - (0xffff + 22));
  for (let i = buf.length - 22; i >= min; i -= 1) {
    if (buf.readUInt32LE(i) === SIG_EOCD) return i;
  }
  return -1;
}

/**
 * @param {Buffer} buf
 * @param {typeof DOCX_GUARD_LIMITS} [limits]
 */
export function checkDocxZip(buf, limits = DOCX_GUARD_LIMITS) {
  if (!Buffer.isBuffer(buf) || buf.length < 22) return { ok: false, why: 'too_small' };

  const eocd = findEocd(buf);
  if (eocd < 0) return { ok: false, why: 'no_directory' };

  if (eocd >= 20 && buf.readUInt32LE(eocd - 20) === SIG_ZIP64_LOCATOR) return { ok: false, why: 'zip64' };
  for (let i = Math.max(0, eocd - 76); i < eocd - 3; i += 1) {
    const sig = buf.readUInt32LE(i);
    if (sig === SIG_ZIP64_LOCATOR || sig === SIG_ZIP64_EOCD) return { ok: false, why: 'zip64' };
  }

  const entries = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  if (entries === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) return { ok: false, why: 'zip64' };
  if (entries === 0) return { ok: false, why: 'empty' };
  if (entries > limits.maxEntries) return { ok: false, why: 'too_many_entries' };
  if (cdOffset + cdSize > eocd) return { ok: false, why: 'bad_directory' };

  // Pass 1: central directory.
  const list = [];
  let p = cdOffset;
  let declaredTotal = 0;
  for (let n = 0; n < entries; n += 1) {
    if (p + 46 > eocd || buf.readUInt32LE(p) !== SIG_CENTRAL) return { ok: false, why: 'bad_directory' };
    const flags = buf.readUInt16LE(p + 8);
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const size = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    if (p + 46 + nameLen > eocd) return { ok: false, why: 'bad_directory' };
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);

    if (flags & 0x1) return { ok: false, why: 'encrypted' };
    if (method !== 0 && method !== 8) return { ok: false, why: 'unsupported_method' };
    if (compSize === 0xffffffff || size === 0xffffffff || localOffset === 0xffffffff) return { ok: false, why: 'zip64' };
    if (name === 'word/document.xml' && size > limits.maxDocumentXmlBytes) return { ok: false, why: 'document_too_large' };

    declaredTotal += size;
    if (declaredTotal > limits.maxTotalBytes) return { ok: false, why: 'total_too_large' };

    list.push({ name, method, compSize, size, localOffset });
    p += 46 + nameLen + extraLen + commentLen;
  }

  // Pass 2: real, bounded inflate of every entry.
  let actualTotal = 0;
  for (const e of list) {
    const lp = e.localOffset;
    if (lp + 30 > cdOffset || buf.readUInt32LE(lp) !== SIG_LOCAL) return { ok: false, why: 'bad_local_header' };
    const start = lp + 30 + buf.readUInt16LE(lp + 26) + buf.readUInt16LE(lp + 28);
    const end = start + e.compSize;
    if (end > cdOffset) return { ok: false, why: 'bad_local_header' };
    const data = buf.subarray(start, end);

    let actual;
    if (e.method === 0) {
      actual = data.length;
    } else {
      try {
        // Stops (throws) as soon as the output would exceed the declared size.
        actual = zlib.inflateRawSync(data, { maxOutputLength: Math.max(1, e.size) }).length;
      } catch {
        return { ok: false, why: 'size_mismatch' };
      }
    }
    if (actual !== e.size) return { ok: false, why: 'size_mismatch' };
    actualTotal += actual;
    if (actualTotal > limits.maxTotalBytes) return { ok: false, why: 'total_too_large' };
  }

  if (!list.some((e) => e.name === 'word/document.xml')) return { ok: false, why: 'not_docx' };
  return { ok: true };
}
