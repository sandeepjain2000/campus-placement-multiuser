/**
 * Text-extraction child process for AI Resume Strength Review (design §4.2, AC3.8, E1).
 *
 * Started by `extractInChild.js` with `child_process.fork`. Runs the parser in its own OS process,
 * so a native crash in pdf-parse's canvas addon ends only this child, never the PlacementHub server.
 * The parent kills it at the time limit or when its memory grows past the limit.
 *
 * Self-contained on purpose: plain Node ESM, no `@/` imports, no env secrets (the parent passes a
 * minimal environment). It never writes files and never logs; stdout and stderr are discarded by the
 * parent. CV bytes and text travel only over the in-memory IPC channel.
 *
 * IPC in (once):  { kind: 'pdf' | 'docx', bytes: Uint8Array, maxPages: number }
 * IPC out:        { type: 'mem', rss }  every 250 ms (memory heartbeat)
 *                 { type: 'result', ok: true, text, pagesTotal, pagesRead } | { type: 'result', ok: false, reason }
 */

/** Upper bound on returned text, well above the 30,000-character review limit. */
const MAX_RETURN_CHARS = 200_000;
const HEARTBEAT_MS = 250;

function reasonFor(error) {
  const name = String(error?.name || '');
  if (name === 'PasswordException') return 'password_protected';
  return 'extract_failed';
}

async function extractPdf(data, maxPages) {
  const { PDFParse } = await import('pdf-parse');
  const parser = new PDFParse({ data, isEvalSupported: false, disableFontFace: true, verbosity: 0 });
  try {
    const result = await parser.getText({ first: maxPages });
    const total = Number(result?.total);
    const pagesTotal = Number.isInteger(total) && total > 0 ? total : null;
    return {
      ok: true,
      text: String(result?.text || '').slice(0, MAX_RETURN_CHARS),
      pagesTotal,
      pagesRead: pagesTotal == null ? null : Math.min(pagesTotal, maxPages),
    };
  } finally {
    await parser.destroy().catch(() => {});
  }
}

async function extractDocx(data) {
  const mod = await import('mammoth');
  const mammoth = mod.default || mod;
  const result = await mammoth.extractRawText({ buffer: Buffer.from(data.buffer, data.byteOffset, data.byteLength) });
  return { ok: true, text: String(result?.value || '').slice(0, MAX_RETURN_CHARS), pagesTotal: null, pagesRead: null };
}

async function run(message) {
  const kind = message?.kind;
  const bytes = message?.bytes;
  const maxPages = Number.isInteger(message?.maxPages) && message.maxPages > 0 ? message.maxPages : 6;
  if (!(bytes instanceof Uint8Array)) return { ok: false, reason: 'extract_failed' };
  if (kind === 'pdf') return extractPdf(bytes, maxPages);
  if (kind === 'docx') return extractDocx(bytes);
  return { ok: false, reason: 'unsupported_format' };
}

function send(message) {
  return new Promise((resolve) => {
    try {
      process.send(message, () => resolve());
    } catch {
      resolve();
    }
  });
}

if (typeof process.send === 'function') {
  const heartbeat = setInterval(() => {
    send({ type: 'mem', rss: process.memoryUsage().rss });
  }, HEARTBEAT_MS);

  process.once('message', async (message) => {
    let result;
    try {
      result = await run(message);
    } catch (error) {
      result = { ok: false, reason: reasonFor(error) };
    }
    clearInterval(heartbeat);
    await send({ type: 'result', ...result });
    process.exit(0);
  });

  // The parent going away means nobody needs the answer.
  process.once('disconnect', () => process.exit(0));
}
