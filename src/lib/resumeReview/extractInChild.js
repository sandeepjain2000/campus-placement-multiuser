import { fork } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Run CV text extraction in a separate child process (design §4.2, AC3.8, E1).
 *
 * Why a child process: pdf-parse 2.x loads the native `@napi-rs/canvas` addon. Inside a worker
 * thread it crashed the whole Node process; in a child process a native crash ends only the child.
 *
 * Containment, stated plainly:
 *  - time: at `timeoutMs` the child is killed (`SIGKILL`; on Windows the process is terminated);
 *  - JavaScript heap: `--max-old-space-size` (default 256 MB). This does NOT limit native memory and is
 *    NOT a cap on total process memory;
 *  - resident memory: polled every `pollMs`. On Linux it is read from `/proc/<pid>/status`, which works
 *    even while the child is stuck in native code. Elsewhere the child's own heartbeat is used (best
 *    effort: a child blocked in native code cannot report, and then only the timeout ends it). Above
 *    `maxRssMb` the child is killed. Memory can overshoot between polls, so this is a monitored limit,
 *    not a guaranteed hard cap;
 *  - every path (result, exit, crash, IPC error, timeout, memory) kills the child if it is still
 *    running and frees its slot; at most `maxChildren` run at once in this server process;
 *  - privacy: CV bytes and text go only through the in-memory IPC channel; the child gets a minimal
 *    environment (no database URL or API keys) and its stdout/stderr are discarded. Nothing is logged.
 */

export const CHILD_SCRIPT_RELATIVE = path.join('src', 'lib', 'resumeReview', 'extractChild.mjs');
export const DEFAULT_HEAP_MB = 256;
const MAX_RETURN_CHARS = 200_000;

/** Only what Node needs to start on Linux, macOS and Windows. Never secrets. */
const CHILD_ENV_KEYS = ['PATH', 'Path', 'SystemRoot', 'SYSTEMROOT', 'windir', 'TEMP', 'TMP', 'TMPDIR', 'HOME', 'USERPROFILE'];

export function childEnv(source = process.env) {
  const env = { NODE_ENV: 'production' };
  for (const key of CHILD_ENV_KEYS) {
    if (typeof source[key] === 'string') env[key] = source[key];
  }
  return env;
}

export function defaultChildScriptPath(cwd = process.cwd()) {
  return path.join(cwd, CHILD_SCRIPT_RELATIVE);
}

/** Resident memory in MB from /proc on Linux; null when unavailable. */
export function readLinuxRssMb(pid, readFile = fs.readFileSync) {
  try {
    const status = readFile(`/proc/${pid}/status`, 'utf8');
    const match = /VmRSS:\s+(\d+)\s+kB/.exec(String(status));
    return match ? Number(match[1]) / 1024 : null;
  } catch {
    return null;
  }
}

let active = 0;

/** Number of extraction children running in this server process (for tests and metadata). */
export function activeExtractChildren() {
  return active;
}

function sanitizeResult(message) {
  if (message?.ok === true) {
    const toCount = (v) => (Number.isInteger(v) && v > 0 ? v : null);
    return {
      ok: true,
      text: typeof message.text === 'string' ? message.text.slice(0, MAX_RETURN_CHARS) : '',
      pagesTotal: toCount(message.pagesTotal),
      pagesRead: toCount(message.pagesRead),
    };
  }
  const allowed = new Set(['password_protected', 'unsupported_format', 'extract_failed']);
  return { ok: false, reason: allowed.has(message?.reason) ? message.reason : 'extract_failed', detail: 'child_reported' };
}

/**
 * @param {{
 *   kind: 'pdf' | 'docx',
 *   buffer: Buffer | Uint8Array,
 *   maxPages?: number,
 *   timeoutMs: number,
 *   maxChildren: number,
 *   maxRssMb: number,
 *   heapMb?: number,
 *   pollMs?: number,
 *   scriptPath?: string,
 *   readRssMb?: (pid: number) => number | null,
 *   onSpawn?: (child: import('node:child_process').ChildProcess) => void,
 * }} options
 * @returns {Promise<{ ok: true, text: string, pagesTotal: number | null, pagesRead: number | null }
 *   | { ok: false, reason: 'busy' | 'extract_timeout' | 'extract_failed' | 'password_protected' | 'unsupported_format', detail?: string }>}
 *   `detail` is metadata for usage counters only (never shown, never contains CV content).
 */
export function extractInChild({
  kind,
  buffer,
  maxPages = 6,
  timeoutMs,
  maxChildren,
  maxRssMb,
  heapMb = DEFAULT_HEAP_MB,
  pollMs = 250,
  scriptPath,
  readRssMb = process.platform === 'linux' ? readLinuxRssMb : null,
  onSpawn,
}) {
  if (active >= maxChildren) return Promise.resolve({ ok: false, reason: 'busy' });

  const script = scriptPath || defaultChildScriptPath();
  if (!fs.existsSync(script)) return Promise.resolve({ ok: false, reason: 'extract_failed', detail: 'child_missing' });

  let child;
  try {
    child = fork(script, [], {
      execArgv: [`--max-old-space-size=${heapMb}`],
      serialization: 'advanced',
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      env: childEnv(),
      windowsHide: true,
    });
  } catch {
    return Promise.resolve({ ok: false, reason: 'extract_failed', detail: 'spawn_failed' });
  }
  active += 1;
  if (typeof onSpawn === 'function') onSpawn(child); // tests only: lets them confirm the child is gone

  return new Promise((resolve) => {
    let settled = false;
    let heartbeatRssMb = null;
    const timers = [];

    const finish = (result) => {
      if (settled) return;
      settled = true;
      for (const t of timers) clearTimeout(t);
      clearInterval(timers.poll);
      active -= 1;
      child.removeAllListeners();
      // Late errors from a dying child must never become uncaught exceptions in the server.
      child.on('error', () => {});
      if (child.exitCode === null && child.signalCode === null) {
        try {
          child.kill('SIGKILL');
        } catch {
          // already gone
        }
      }
      resolve(result);
    };

    timers.push(setTimeout(() => finish({ ok: false, reason: 'extract_timeout', detail: 'timeout' }), timeoutMs));

    timers.poll = setInterval(() => {
      const rss = readRssMb ? readRssMb(child.pid) : heartbeatRssMb;
      if (rss != null && rss > maxRssMb) finish({ ok: false, reason: 'extract_failed', detail: 'memory' });
    }, pollMs);

    child.on('message', (message) => {
      if (message?.type === 'mem') {
        const mb = Number(message.rss) / (1024 * 1024);
        if (Number.isFinite(mb)) heartbeatRssMb = mb;
        if (!readRssMb && heartbeatRssMb > maxRssMb) finish({ ok: false, reason: 'extract_failed', detail: 'memory' });
        return;
      }
      if (message?.type === 'result') finish(sanitizeResult(message));
    });
    child.once('error', () => finish({ ok: false, reason: 'extract_failed', detail: 'child_error' }));
    child.once('exit', () => finish({ ok: false, reason: 'extract_failed', detail: 'child_exit' }));

    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    try {
      child.send({ kind, bytes, maxPages }, (error) => {
        if (error) finish({ ok: false, reason: 'extract_failed', detail: 'ipc' });
      });
    } catch {
      finish({ ok: false, reason: 'extract_failed', detail: 'ipc' });
    }
  });
}
