# Skills map

Check this map before every non-trivial task and read the matching skills in full. Bare names mean `.agents/skills/<name>/SKILL.md`. Files under `skills/` are in this pack; their rules and sources are in [skills/README.md](skills/README.md). All 37 skills.sh skills the owner chose are in [skills/skills-catalog.md](skills/skills-catalog.md). Project rules win over any skill.

## UI

| Task | Read |
|---|---|
| Any UI work: screen, component, layout, restyle | All four: `shadcn`, `frontend-design`, `web-design-guidelines`, `tailwind-design-system` |
| UX decisions, critique or polish | `ui-ux-pro-max` or `impeccable` |
| Redesigning a screen from a mock or by name | [skills/ui-redesign-procedure.md](skills/ui-redesign-procedure.md), [skills/visual-design-superset.md](skills/visual-design-superset.md), [skills/saas-superset.md](skills/saas-superset.md) |
| Designing a new flow inside a feature | Relevant sections of [skills/saas-superset.md](skills/saas-superset.md) |
| Shared React component APIs | [vercel-composition-patterns](https://www.skills.sh/vercel-labs/agent-skills/vercel-composition-patterns) |
| Page performance or web quality audit | [web-quality-audit](https://www.skills.sh/tech-leads-club/agent-skills/web-quality-audit) |
| Content, site structure, brand | `content-strategy`, `site-architecture`, `brand-guidelines` when the task is about those |

UI migration batches use only the template the user names for that batch. Every screen in a batch gets the same depth (Card / Table / Field / Dialog / Alert by surface type).

## Backend, data and security

| Task | Read |
|---|---|
| New API handler, server module or script | [nodejs-best-practices](https://www.skills.sh/midudev/autoskills/nodejs-best-practices) |
| Migration, index or slow query | [supabase-postgres-best-practices](https://www.skills.sh/midudev/autoskills/supabase-postgres-best-practices) |
| Login, sessions, OAuth, role checks | [auth-implementation-patterns](https://www.skills.sh/wshobson/agents/auth-implementation-patterns). Keep the existing auth design |
| Security review, CSP/CORS, secrets | [security-expert](https://www.skills.sh/shipshitdev/skills/security-expert) |
| Personal data export, retention or deletion | [gdpr-data-handling](https://www.skills.sh/wshobson/agents/gdpr-data-handling) |
| Bug diagnosis | `diagnose` or `systematic-debugging` |
| Architecture review or refactor | `improve-codebase-architecture` |
| Full code review, when asked | [skills/code-review-v3/README.md](skills/code-review-v3/README.md) |

Online skills usually target TypeScript, ORMs or Supabase Auth. Apply the principle to this app's JavaScript, `pg` and NextAuth code.

## Testing

| Task | Read |
|---|---|
| QA pass over a feature | [skills/qa-test-plan-and-test-making.md](skills/qa-test-plan-and-test-making.md) |
| Test plan or coverage matrix | [skills/test-plan-generation.md](skills/test-plan-generation.md) |
| Fixtures or test data | [skills/test-data-generation.md](skills/test-data-generation.md) |
| Manual test cases | [skills/manual-test-case-generator.md](skills/manual-test-case-generator.md); suites in [skills/test-case-generation-prompts.md](skills/test-case-generation-prompts.md); with user docs, [skills/manual-test-case-prompt.md](skills/manual-test-case-prompt.md) |
| Playwright tests | [playwright-best-practices](https://www.skills.sh/midudev/autoskills/playwright-best-practices) or `webapp-testing` |
| Unit tests | `tdd` |

## Other

Plan / build / verify: workspace `Development prompts for cursor to use/`. Documents: `docx`, `xlsx`, `pdf`. Versions of installed skills are pinned in `skills-lock.json`.

Do not paste skill text into domain docs. Copies of skill material belong in `skills/`.
