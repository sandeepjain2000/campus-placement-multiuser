/**
 * Opt-in: evaluates the real Skill Insights SQL on Postgres inside one READ ONLY transaction.
 * Fixtures are passed as query parameters and exposed through CTEs that shadow the table names,
 * so nothing is inserted. Run with PH_SKILL_INSIGHTS_SQL_CHECK=1.
 */
const mockGetServerSession = jest.fn();
let mockLiveQuery;
jest.mock('@/lib/db', () => ({ query: (...a) => mockLiveQuery(...a) }));
jest.mock('next-auth/next', () => ({ getServerSession: (...a) => mockGetServerSession(...a) }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));
jest.mock('@/lib/platformErrorRoute', () => ({ withApiHandlers: (h) => h }));

const fs = require('fs');
const path = require('path');

const ENABLED = process.env.PH_SKILL_INSIGHTS_SQL_CHECK === '1';
const d = ENABLED ? describe : describe.skip;

const SCHEMA = {
  employer_profiles: 'id uuid, company_name varchar',
  employer_approvals: 'tenant_id uuid, employer_id uuid, status varchar',
  job_postings: 'id uuid, employer_id uuid, title varchar, job_type varchar, skills_required text[], eligible_branches text[], batch_year int, status varchar, is_deleted boolean, published_at timestamptz, created_at timestamp',
  job_posting_visibility: 'job_id uuid, tenant_id uuid, college_status varchar',
  placement_drives: 'id uuid, tenant_id uuid, employer_id uuid, job_id uuid, title varchar, skills_required text[], eligible_branches text[], batch_year int, status varchar, is_deleted boolean, approved_at timestamp, created_at timestamp',
  student_profiles: 'id uuid, user_id uuid, tenant_id uuid, department varchar, branch varchar, graduation_year int, aux_profile jsonb, archived_at timestamp, is_deleted boolean, is_alumni boolean',
  student_skills: 'student_id uuid, skill_name varchar',
};

function loadUrl() {
  const env = {};
  for (const f of ['.env', '.env.local']) {
    const file = path.join(process.cwd(), f);
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const i = line.indexOf('=');
      if (i < 1 || line.trim().startsWith('#')) continue;
      env[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^["']|["']$/g, '');
    }
  }
  for (const k of ['DATABASE_SSL_CA', 'DATABASE_SSL_REJECT_UNAUTHORIZED', 'DB_SSL_REJECT_UNAUTHORIZED']) {
    if (env[k] && !process.env[k]) process.env[k] = env[k];
  }
  const url = new URL(env.DATABASE_URL);
  if (!/(^|\.)supabase\.(com|co)$/.test(url.hostname)) throw new Error('Refusing a non-Supabase host');
  return url;
}

function referencedTables(sql) {
  return [...sql.matchAll(/\b(?:FROM|JOIN)\s+([a-z_.]+)/gi)].map((m) => m[1]);
}

if (!ENABLED) {
  test.skip('SQL shadow checks (set PH_SKILL_INSIGHTS_SQL_CHECK=1)', () => {});
} else d('Skill Insights SQL on Postgres (read-only)', () => {
  jest.setTimeout(60000);
  const D = require('@/lib/skillInsights/data');
  const { defineDataScenarios } = require('./scenarios');
  let client;
  let chain = Promise.resolve();
  const log = [];

  // One connection: serialise statements, each in its own savepoint.
  const ro = (text, values) => {
    const next = chain.then(async () => {
      log.push(text);
      await client.query('SAVEPOINT q');
      try {
        const r = await client.query(text, values);
        await client.query('RELEASE SAVEPOINT q');
        return r;
      } catch (e) {
        await client.query('ROLLBACK TO SAVEPOINT q');
        throw e;
      }
    });
    chain = next.catch(() => {});
    return next;
  };

  beforeAll(async () => {
    const { Client } = require('pg');
    const { getPgSslOption } = require('@/lib/pgSsl');
    const url = loadUrl();
    client = new Client({
      host: url.hostname, port: Number(url.port || 5432), user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password), database: url.pathname.slice(1),
      ssl: getPgSslOption(url.hostname), connectionTimeoutMillis: 15000,
    });
    await client.connect();
    await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await client.query("SET LOCAL statement_timeout = '20s'");
  });
  afterAll(async () => {
    if (!client) return;
    await client.query('ROLLBACK').catch(() => {});
    await client.end();
  });

  test('the transaction is read-only', async () => {
    expect((await ro('SHOW transaction_read_only')).rows[0].transaction_read_only).toBe('on');
  });

  test('every referenced table is shadowed', () => {
    const t = '00000000-0000-4000-8000-000000000001';
    const range = { from: new Date(0), to: new Date() };
    for (const q of [D.postingsQuery({ tenantIds: [t], types: ['internship'], ...range }), D.drivesQuery({ tenantId: t, ...range }), D.collegeStudentsQuery(t), D.studentProfileQuery(t)]) {
      for (const table of referencedTables(q.text)) expect(Object.keys(SCHEMA)).toContain(table);
    }
  });

  defineDataScenarios(async (world) => (text, values) => {
    const tables = [...new Set(referencedTables(text))];
    const params = [...values];
    const ctes = tables.map((table) => {
      params.push(JSON.stringify(world[table]));
      return `${table} AS (SELECT * FROM jsonb_to_recordset($${params.length}::jsonb) AS x(${SCHEMA[table]}))`;
    });
    return ro(`WITH ${ctes.join(', ')} ${text.replace(/^\/\*.*?\*\//, '')}`, params);
  });

  test('real statements run on live tables and handlers only read', async () => {
    const users = (await ro(
      `SELECT u.id, u.tenant_id, u.role FROM users u JOIN tenants t ON t.id = u.tenant_id
       WHERE t.name = 'Westbridge Institute (Testing)' AND u.role IN ('student', 'college_admin')`,
    )).rows;
    expect(users.length).toBeGreaterThan(0);
    mockLiveQuery = ro;
    const student = require('@/app/api/student/skill-insights/route').GET;
    const college = require('@/app/api/college/reports/skills/route').GET;
    log.length = 0;
    const report = [];
    for (const u of users) {
      mockGetServerSession.mockResolvedValue({ user: { id: u.id, role: u.role, tenantId: u.tenant_id } });
      const handler = u.role === 'student' ? student : college;
      const started = Date.now();
      const res = await handler(new Request('http://localhost:3000/api/x'));
      const body = await res.json();
      expect(res.status).toBe(200);
      report.push({ role: u.role, audience: body.audience, state: body.state, ms: Date.now() - started, counted: body.sample?.counted, employers: body.sample?.employers, students: body.students });
    }
    // Also exercise both filters and every type against the live schema.
    const admin = users.find((u) => u.role === 'college_admin');
    mockGetServerSession.mockResolvedValue({ user: { id: admin.id, role: admin.role, tenantId: admin.tenant_id } });
    expect((await college(new Request('http://localhost:3000/api/x?days=90&types=drive,internship,hackathon&batch=2026'))).status).toBe(200);
    for (const sql of log) {
      expect(sql).toMatch(/^\s*(\/\*.*?\*\/\s*)?SELECT\b/i);
      expect(sql).not.toMatch(/\b(INSERT|UPDATE|DELETE)\b/i);
    }
    console.log(JSON.stringify({ statements: log.length, report }));
  });
});
