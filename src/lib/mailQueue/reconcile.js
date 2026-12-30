/**
 * Read-only report on important emails that were skipped or failed before the retry queue existed.
 * It never sends or queues anything. CommonJS so scripts/mail-reconciliation-report.js can share it.
 */

const IMPORTANT_CONTEXTS = {
  email_verification: 'Registration verification',
  password_reset: 'Password reset',
  registration_approved: 'Account approval',
  college_enrollment_key: 'Campus enrollment key',
  student_welcome: 'Student welcome',
};

const VERDICTS = {
  candidate: 'Still needed',
  review: 'Needs review',
  completed: 'Already completed',
  obsolete: 'No longer needed',
};

const STALE_DAYS = 30;

const ADDRESS_SQL = (a) => `LOWER(TRIM(REGEXP_REPLACE(SPLIT_PART(COALESCE(NULLIF(${a}.original_to, ''), ${a}.recipient_login_email, ''), ',', 1), '^.*<([^>]+)>.*$', '\\1')))`;

function classify(r, now) {
  const out = (verdict, reason, action = 'None') => ({ verdict, reason, action });
  if (r.queued_later) return out('completed', 'A newer email of this kind is in the retry queue.');
  if (r.sent_later_at) return out('completed', 'A later email of this kind was sent.');
  if (!r.user_id) return out('obsolete', 'The account no longer exists.');
  if (r.registration_rejected_at) return out('obsolete', 'The registration was rejected.');

  const ageDays = (now - new Date(r.last_at).getTime()) / 86400000;
  const stale = ageDays > STALE_DAYS;
  const signedIn = r.last_login && new Date(r.last_login) >= new Date(r.first_at) - 60000;

  switch (r.context) {
    case 'email_verification': {
      if (r.email_verified_at) return out('completed', 'The email address is already verified.');
      if (r.registration_approved_at || (r.is_active && r.role !== 'student')) return out('completed', 'The account was already approved.');
      if (r.setup_pending) return out('review', 'The account is waiting for college setup.', 'Use Resend on the pending registrations screen.');
      const expired = !r.has_token || (r.email_verification_expires_at && new Date(r.email_verification_expires_at) <= now);
      const action = 'Use Resend verification email on the pending registrations screen. It issues a fresh link.';
      const why = expired ? 'Still unverified. The original link has expired.' : 'Still unverified. The original link is still valid but was never delivered.';
      if (r.role === 'student') return out('review', why, 'Student self-registration is off. Check with the college.');
      return out(stale ? 'review' : 'candidate', stale ? `${why} Skipped more than ${STALE_DAYS} days ago.` : why, action);
    }
    case 'password_reset':
      if (!r.is_active) return out('obsolete', 'The account is not active.');
      return out('obsolete', 'The one-hour reset link has expired or was withdrawn.', 'The user can request a new link from Forgot password.');
    case 'registration_approved':
      if (!r.is_active) return out('obsolete', 'The account is no longer active.');
      if (signedIn) return out('completed', 'The user has signed in since approval.');
      return out(stale ? 'review' : 'candidate', 'Approved, never told by email, and has not signed in.', 'Tell the user their account is approved.');
    case 'college_enrollment_key':
      if (!r.is_active || r.tenant_active === false) return out('obsolete', 'The college or its admin is no longer active.');
      if (!r.has_key) return out('obsolete', 'The college has no enrollment key.');
      if (signedIn) return out('review', 'The admin has signed in and can see the key in College Administration.', 'Usually none. The key is visible in College Administration.');
      return out('review', 'The key was never emailed. Student self-registration is off, so it may not be needed.', 'Point the admin to the Enrollment key screen if they need it.');
    case 'student_welcome':
      if (!r.is_active || r.profile_archived) return out('obsolete', 'The student account is inactive or archived.');
      if (signedIn) return out('completed', 'The student has already signed in.');
      return out(stale ? 'review' : 'candidate', 'The student never received sign-in details and has not signed in.', 'Ask the college to share sign-in details, or have the student use Forgot password.');
    default:
      return out('review', 'Unrecognised email type.');
  }
}

/**
 * @param {(sql: string, params?: any[]) => Promise<{ rows: any[] }>} run
 * @param {{ isDemo?: (email: string) => boolean, now?: Date }} [opts]
 */
async function buildReconciliationReport(run, { isDemo = () => false, now = new Date() } = {}) {
  const hasQueue = (await run(`SELECT to_regclass('public.mail_queue_logs') IS NOT NULL AS ok`)).rows[0].ok;
  const notQueued = hasQueue ? `AND NOT EXISTS (SELECT 1 FROM mail_queue_logs l WHERE l.log_id = m.id)` : '';
  const queuedLater = hasQueue
    ? `EXISTS (SELECT 1 FROM mail_queue q WHERE q.context = g.context AND q.account_user_id = u.id AND q.created_at > g.last_at
         AND q.status IN ('pending', 'sending', 'sent', 'unknown'))`
    : 'false';

  const { rows } = await run(
    `WITH missed AS (
       SELECT m.context, ${ADDRESS_SQL('m')} AS address, m.created_at, m.status, m.skip_reason
       FROM mail_delivery_logs m
       WHERE m.context = ANY($1::text[]) AND m.status IN ('skipped', 'failed') ${notQueued}
     ), g AS (
       SELECT context, address, COUNT(*)::int AS times, MIN(created_at) AS first_at, MAX(created_at) AS last_at,
              (ARRAY_AGG(COALESCE(skip_reason, status) ORDER BY created_at DESC))[1] AS last_reason
       FROM missed GROUP BY context, address
     )
     SELECT g.*, u.id AS user_id, u.role, u.is_active, u.email_verified_at, u.email_verification_expires_at,
            (u.email_verification_token IS NOT NULL) AS has_token,
            (u.password_hash LIKE '!college-onboarding:%') AS setup_pending,
            u.registration_approved_at, u.registration_rejected_at, u.last_login,
            t.name AS college, t.is_active AS tenant_active,
            EXISTS (SELECT 1 FROM shard_binding_pairs k WHERE k.ref_scope_id = u.tenant_id) AS has_key,
            EXISTS (SELECT 1 FROM student_profiles sp WHERE sp.user_id = u.id
              AND (to_jsonb(sp) ->> 'archived_at' IS NOT NULL OR COALESCE((to_jsonb(sp) ->> 'is_deleted')::boolean, false))) AS profile_archived,
            (SELECT MAX(s.created_at) FROM mail_delivery_logs s WHERE s.context = g.context AND s.status = 'sent'
               AND s.created_at > g.last_at AND ${ADDRESS_SQL('s')} = g.address) AS sent_later_at,
            ${queuedLater} AS queued_later
     FROM g
     LEFT JOIN LATERAL (SELECT * FROM users x WHERE LOWER(TRIM(x.email)) = g.address OR LOWER(TRIM(x.communication_email)) = g.address
       ORDER BY (LOWER(TRIM(x.email)) = g.address) DESC LIMIT 1) u ON true
     LEFT JOIN tenants t ON t.id = u.tenant_id
     ORDER BY g.last_at DESC`,
    [Object.keys(IMPORTANT_CONTEXTS)],
  );

  const order = Object.keys(VERDICTS);
  const items = rows.map((r) => {
    let c = classify(r, now);
    if ((c.verdict === 'candidate' || c.verdict === 'review') && isDemo(r.address)) {
      c = { verdict: 'obsolete', reason: 'Demo or test address.', action: 'None' };
    }
    return {
      context: r.context,
      type: IMPORTANT_CONTEXTS[r.context],
      recipient: r.address,
      role: r.role || null,
      organisation: r.college || null,
      timesMissed: r.times,
      firstMissedAt: new Date(r.first_at).toISOString(),
      lastMissedAt: new Date(r.last_at).toISOString(),
      missedBecause: r.last_reason,
      ...c,
      verdictLabel: VERDICTS[c.verdict],
    };
  }).sort((a, b) => order.indexOf(a.verdict) - order.indexOf(b.verdict) || b.lastMissedAt.localeCompare(a.lastMissedAt));

  const totals = Object.fromEntries(order.map((v) => [v, items.filter((i) => i.verdict === v).length]));
  const byType = Object.entries(IMPORTANT_CONTEXTS).map(([context, type]) => {
    const mine = items.filter((i) => i.context === context);
    return { context, type, total: mine.length, ...Object.fromEntries(order.map((v) => [v, mine.filter((i) => i.verdict === v).length])) };
  });
  const other = (await run(
    `SELECT COALESCE(m.context, 'unspecified') AS context, COUNT(*)::int AS count FROM mail_delivery_logs m
     WHERE m.status = 'skipped' AND m.skip_reason = 'daily_limit_reached' AND NOT (COALESCE(m.context, '') = ANY($1::text[])) ${notQueued}
     GROUP BY 1 ORDER BY 2 DESC`, [Object.keys(IMPORTANT_CONTEXTS)])).rows;

  return {
    generatedAt: now.toISOString(),
    missedAttempts: items.reduce((n, i) => n + i.timesMissed, 0),
    totals, byType, items, otherSkipped: other,
  };
}

module.exports = { buildReconciliationReport, IMPORTANT_CONTEXTS, VERDICTS };
