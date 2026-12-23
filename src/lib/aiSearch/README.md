# `src/lib/aiSearch/` — student opportunity search

One search box on every student browse page. Keyword search always works; longer or vaguer queries can be interpreted by DeepSeek after a one-time notice. Results are always filtered and ranked **locally** over the list the page already loaded. Built from the spec in the workspace `.kiro/specs/ai-nl-job-search/`.

Ops (env names, kill switch, limits, release checklist): `docs/project-cortex/domains/ai-opportunity-search.md`. Product summary: product manual §7.3b.

## Flow

```text
OpportunitySearchBox (components/student) → hooks/useOpportunitySearch
  → localQuery.js + searchSpec.js   (local interpretation, always)
  → routing.js                      (does this query need DeepSeek?)
  → POST /api/student/opportunity-search/interpret   (only if needed, notice accepted, key present)
       → deepseekClient.js (src/lib) → intentSchema.js (validate untrusted JSON)
  → scorer.js + sortOptions.js       (deterministic filter / rank, "Best match" only while searching)
  → chips.js                         (removable criteria chips)
```

| File | Role |
|---|---|
| `config.js` | Env read (server only): `DEEPSEEK_API_KEY`, `DEEPSEEK_API_BASE_URL`, `DEEPSEEK_SEARCH_MODEL`, `AI_SEARCH_ENABLED`, `AI_SEARCH_RATE_LIMIT_PER_MIN`, `AI_SEARCH_DAILY_TOKEN_BUDGET`, `AI_SEARCH_PRICE_IN_PER_M`, `AI_SEARCH_PRICE_OUT_PER_M`. Key never leaves the server |
| `localQuery.js`, `searchSpec.js` | Normalise and tokenize; build the `SearchSpec` both the scorer and chips use |
| `routing.js` | Sends a query to DeepSeek only for signals local rules cannot handle (linking words, place phrases, experience, generic category nouns). Length alone never triggers a call |
| `intentSchema.js` | Strict validator for the model's JSON; unknown keys dropped |
| `dates.js` | Date presets resolved in the viewer's local time (the model never sees today's date) |
| `pageAdapters.js` | Per-page field mapping and which criteria each page supports |
| `scorer.js`, `sortOptions.js`, `chips.js` | Local ranking, sort menu, chips |
| `notice.js` | One-time notice shown before the first external AI request (version constant) |
| `rateLimiter.js`, `usageMeter.js` | In-memory per-user call limit and metadata-only usage counters (no query text stored) |

Tests: `__tests__/`, fixtures in `__fixtures__/`.

## Rules

- AI off, no key, rate-limited, slow or failing **always** falls back to local keyword search. Never show an error instead of results.
- Do not log or store query text or model output. Counters are metadata only.
- Changing the notice wording means bumping its version so students see it again.
- The browse API (`/api/student/program-opportunities`, `/api/student/drives`) still enforces visibility and the browse gate; search only narrows what the page already has.
