/** Read-only check that the isolated database has the schema pieces job alerts depend on. */
import pg from 'pg';

const url = new URL(process.env.PH_ISOLATED_TEST_DATABASE_URL || 'x://');
if (!['127.0.0.1', 'localhost'].includes(url.hostname) || url.pathname !== '/ph_isolated_test') {
  console.error('Refusing: not the isolated database.');
  process.exit(2);
}
const c = new pg.Client({ host: url.hostname, port: Number(url.port) || 5432, user: decodeURIComponent(url.username) || 'postgres', database: 'ph_isolated_ja_template' });
await c.connect();
const has = async (t, col) =>
  (await c.query(`SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name=$1 AND column_name=$2`, [t, col])).rowCount > 0;
const tbl = async (t) => (await c.query(`SELECT to_regclass($1) IS NOT NULL AS ok`, [`public.${t}`])).rows[0].ok;
const checks = [
  ['student_profiles.is_alumni', await has('student_profiles', 'is_alumni')],
  ['student_profiles.member_tenant_id', await has('student_profiles', 'member_tenant_id')],
  ['student_profiles.archived_at', await has('student_profiles', 'archived_at')],
  ['student_profiles.is_deleted', await has('student_profiles', 'is_deleted')],
  ['student_profiles.resume_url', await has('student_profiles', 'resume_url')],
  ['job_postings.published_at', await has('job_postings', 'published_at')],
  ['job_posting_visibility.college_status', await has('job_posting_visibility', 'college_status')],
  ['placement_drives.approved_at', await has('placement_drives', 'approved_at')],
  ['student_cvs', await tbl('student_cvs')],
  ['student_documents', await tbl('student_documents')],
  ['student_application_drafts', await tbl('student_application_drafts')],
  ['student_opportunity_exclusions', await tbl('student_opportunity_exclusions')],
  ['college_settings', await tbl('college_settings')],
  ['platform_settings', await tbl('platform_settings')],
  ['mail_send_slots (133)', await tbl('mail_send_slots')],
  ['mail_queue (133)', await tbl('mail_queue')],
  ['applications.is_deleted', await has('applications', 'is_deleted')],
  ['program_applications.is_deleted', await has('program_applications', 'is_deleted')],
];
const role = await c.query(`SELECT pg_get_constraintdef(oid) d FROM pg_constraint WHERE conname='users_role_check'`);
checks.push(['users role allows placement_committee', /placement_committee/.test(role.rows[0]?.d || '')]);
for (const [n, ok] of checks) console.log(`${ok ? 'ok     ' : 'MISSING'} ${n}`);
await c.end();
process.exit(checks.every(([, ok]) => ok) ? 0 : 1);

