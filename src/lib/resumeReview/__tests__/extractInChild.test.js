/**
 * Real child processes: these tests start the actual extraction child and small test children that
 * hang, run out of heap, allocate native memory or abort. No network, no database.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  activeExtractChildren,
  childEnv,
  defaultChildScriptPath,
  extractInChild,
  readLinuxRssMb,
} = require('../extractInChild');
const { SAMPLE_CV_LINES, damagedPdf, makeDocx, makePdf } = require('./makeFixtureFiles');

jest.setTimeout(30_000);

const BASE = { timeoutMs: 8_000, maxChildren: 2, maxRssMb: 512 };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cvreview-child-'));

function testChild(name, source) {
  const file = path.join(tmp, `${name}.mjs`);
  fs.writeFileSync(file, source);
  return file;
}

const HANG = testChild('hang', "process.once('message', () => { const end = Date.now() + 120000; while (Date.now() < end) {} });");
const HEAP_BOMB = testChild('heap', "process.once('message', () => { const a = []; for (;;) a.push(new Array(100000).fill(Math.random())); });");
const NATIVE_ALLOC = testChild(
  'native',
  [
    'const held = [];',
    "setInterval(() => process.send({ type: 'mem', rss: process.memoryUsage().rss }), 50);",
    "process.once('message', () => { setInterval(() => { held.push(Buffer.alloc(32 * 1024 * 1024, 1)); }, 20); });",
  ].join('\n'),
);
const ABORT = testChild('abort', "process.once('message', () => process.abort());");
const SILENT_EXIT = testChild('exit', "process.once('message', () => process.exit(3));");

function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function waitDead(pid, ms = 3_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (!isAlive(pid)) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return !isAlive(pid);
}

afterAll(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

afterEach(() => {
  expect(activeExtractChildren()).toBe(0);
});

describe('real extraction child', () => {
  test('the child script exists where the server looks for it', () => {
    expect(fs.existsSync(defaultChildScriptPath())).toBe(true);
  });

  test('reads a synthetic PDF', async () => {
    let pid;
    const r = await extractInChild({ ...BASE, kind: 'pdf', buffer: makePdf([SAMPLE_CV_LINES]), onSpawn: (c) => { pid = c.pid; } });
    expect(r.ok).toBe(true);
    expect(r.text).toContain('Synthetic Candidate');
    expect(r.text).toContain('B.Tech');
    expect(r.pagesTotal).toBe(1);
    expect(r.pagesRead).toBe(1);
    expect(await waitDead(pid)).toBe(true);
  });

  test('reads only the first 6 pages of a 9-page PDF and reports the total', async () => {
    const pages = Array.from({ length: 9 }, (_, i) => [`Synthetic page ${i + 1} content line`]);
    const r = await extractInChild({ ...BASE, kind: 'pdf', buffer: makePdf(pages) });
    expect(r.ok).toBe(true);
    expect(r.pagesTotal).toBe(9);
    expect(r.pagesRead).toBe(6);
    expect(r.text).toContain('Synthetic page 6');
    expect(r.text).not.toContain('Synthetic page 7');
  });

  test('an image-only PDF gives empty text (no error)', async () => {
    const r = await extractInChild({ ...BASE, kind: 'pdf', buffer: makePdf([[]], { imageOnly: true }) });
    expect(r.ok).toBe(true);
    expect(r.text.replace(/--\s*\d+\s+of\s+\d+\s*--/g, '').trim()).toBe('');
  });

  test('a damaged PDF is reported as a failed read', async () => {
    const r = await extractInChild({ ...BASE, kind: 'pdf', buffer: damagedPdf() });
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('extract_failed');
  });

  test('reads a synthetic DOCX', async () => {
    const r = await extractInChild({ ...BASE, kind: 'docx', buffer: makeDocx(SAMPLE_CV_LINES) });
    expect(r.ok).toBe(true);
    expect(r.text).toContain('Campus Event App');
    expect(r.pagesTotal).toBeNull();
  });
});

describe('containment', () => {
  test('a child that never answers is killed at the timeout', async () => {
    let pid;
    const t0 = Date.now();
    const r = await extractInChild({ ...BASE, timeoutMs: 1_500, kind: 'pdf', buffer: Buffer.from('x'), scriptPath: HANG, onSpawn: (c) => { pid = c.pid; } });
    const took = Date.now() - t0;
    expect(r).toEqual({ ok: false, reason: 'extract_timeout', detail: 'timeout' });
    expect(took).toBeLessThan(1_500 + 1_000);
    expect(await waitDead(pid)).toBe(true);
  });

  test('a child that grows its JavaScript heap past the flag exits and is reported', async () => {
    let pid;
    const r = await extractInChild({ ...BASE, heapMb: 64, kind: 'pdf', buffer: Buffer.from('x'), scriptPath: HEAP_BOMB, onSpawn: (c) => { pid = c.pid; } });
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('extract_failed');
    expect(['child_exit', 'memory']).toContain(r.detail);
    expect(await waitDead(pid)).toBe(true);
  });

  test('a child that allocates native (non-heap) memory past the limit is killed (heartbeat path)', async () => {
    let pid;
    const r = await extractInChild({
      ...BASE,
      maxRssMb: 300,
      pollMs: 50,
      readRssMb: null, // force the heartbeat path, as on Windows and macOS
      kind: 'pdf',
      buffer: Buffer.from('x'),
      scriptPath: NATIVE_ALLOC,
      onSpawn: (c) => { pid = c.pid; },
    });
    expect(r).toEqual({ ok: false, reason: 'extract_failed', detail: 'memory' });
    expect(await waitDead(pid)).toBe(true);
  });

  test('the parent-side reader (Linux /proc path) kills a child even if it never reports', async () => {
    let pid;
    const r = await extractInChild({
      ...BASE,
      pollMs: 50,
      readRssMb: () => 9_999, // simulates /proc showing a huge resident size
      kind: 'pdf',
      buffer: Buffer.from('x'),
      scriptPath: HANG,
      onSpawn: (c) => { pid = c.pid; },
    });
    expect(r).toEqual({ ok: false, reason: 'extract_failed', detail: 'memory' });
    expect(await waitDead(pid)).toBe(true);
  });

  test('a hard native-style crash ends only the child', async () => {
    const r = await extractInChild({ ...BASE, kind: 'pdf', buffer: Buffer.from('x'), scriptPath: ABORT });
    expect(r).toEqual({ ok: false, reason: 'extract_failed', detail: 'child_exit' });
    expect(isAlive(process.pid)).toBe(true);
  });

  test('a child that exits without answering is reported', async () => {
    const r = await extractInChild({ ...BASE, kind: 'pdf', buffer: Buffer.from('x'), scriptPath: SILENT_EXIT });
    expect(r).toEqual({ ok: false, reason: 'extract_failed', detail: 'child_exit' });
  });

  test('at most two children run at once; the third request is busy', async () => {
    const opts = { ...BASE, timeoutMs: 1_500, kind: 'pdf', buffer: Buffer.from('x'), scriptPath: HANG };
    const a = extractInChild(opts);
    const b = extractInChild(opts);
    expect(activeExtractChildren()).toBe(2);
    await expect(extractInChild(opts)).resolves.toEqual({ ok: false, reason: 'busy' });
    await Promise.all([a, b]);
    expect(activeExtractChildren()).toBe(0);
  });

  test('a missing child script is a failed read, not a crash', async () => {
    const r = await extractInChild({ ...BASE, kind: 'pdf', buffer: Buffer.from('x'), scriptPath: path.join(tmp, 'nope.mjs') });
    expect(r).toEqual({ ok: false, reason: 'extract_failed', detail: 'child_missing' });
  });
});

describe('helpers', () => {
  test('the child gets no secrets from the server environment', () => {
    const env = childEnv({ PATH: '/bin', DATABASE_URL: 'postgres://secret', DEEPSEEK_API_KEY: 'sk-secret', AWS_SECRET_ACCESS_KEY: 'x', SystemRoot: 'C:\\Windows' });
    expect(env).toEqual({ NODE_ENV: 'production', PATH: '/bin', SystemRoot: 'C:\\Windows' });
  });

  test('readLinuxRssMb parses VmRSS and tolerates missing files', () => {
    const fake = () => 'Name:\tnode\nVmRSS:\t  262144 kB\nThreads:\t7\n';
    expect(readLinuxRssMb(123, fake)).toBe(256);
    expect(readLinuxRssMb(123, () => { throw new Error('ENOENT'); })).toBeNull();
    expect(readLinuxRssMb(123, () => 'nothing here')).toBeNull();
  });
});
