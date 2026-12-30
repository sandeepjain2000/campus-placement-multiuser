/**
 * Starts a background queue run after an API response, at most once a minute per server instance.
 * This covers retries between scheduled runs. Kept free of static imports so every route stays light.
 */
const INTERVAL_MS = 60_000;
const state = globalThis.__phMailQueueTrigger || (globalThis.__phMailQueueTrigger = { at: 0, running: false });

function enabled() {
  const flag = String(process.env.MAIL_QUEUE_WORKER || '').trim().toLowerCase();
  if (flag === 'off') return false;
  if (flag === 'on') return true;
  return process.env.NODE_ENV === 'production' && Boolean(process.env.NEXT_RUNTIME);
}

async function run() {
  try {
    const { hasWork, isMailQueueWorkerEnabled } = await import('./queue');
    if (!isMailQueueWorkerEnabled() || !(await hasWork())) return;
    const { runMailQueue } = await import('@/lib/mailer');
    const out = await runMailQueue({ max: 30, budgetMs: 20_000 });
    console.info('[mail-queue] background run', JSON.stringify(out));
  } catch (e) {
    console.error('[mail-queue] background run failed:', e?.message || e);
  } finally {
    state.running = false;
  }
}

export function scheduleMailQueueRun() {
  if (!enabled() || state.running || Date.now() - state.at < INTERVAL_MS) return;
  state.at = Date.now();
  state.running = true;
  import('next/server')
    .then(({ after }) => after(run))
    .catch(() => { state.running = false; });
}
