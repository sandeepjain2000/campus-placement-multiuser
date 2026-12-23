# Domain: Help Chat

## Responsibility

Public help widget and help pages. Help Chat answers anyone, including on the sign-in page.

## Central sources

| Path | Role |
|------|------|
| `src/app/api/help/ask/route.js` | Help Chat answers |
| `src/app/api/help/faq/route.js` | Help FAQ, keyword-only since 2026-12-23 |
| `src/lib/helpChatLimits.js` | Length and per-caller limits |
| `src/lib/helpChatDeepseek.js`, `helpRag.js`, `helpEmbeddings.js` | Answer generation |
| `src/lib/helpKnowledgeBuild.js`, `helpKnowledgeExport.js` | Corpus build |
| `src/content/helpDocumentation.js`, `docs/help/` | Corpus sources |
| `src/components/help/` | Help UI |

## Answer path

```mermaid
flowchart TD
  Q[Question submitted] --> L{Length and rate limits ok?}
  L -->|no| R[Refuse]
  L -->|yes| D[DeepSeek]
  D -->|fail| O[OpenAI]
  O -->|fail| E[Help excerpt]
  D -->|ok| A[Answer]
  O -->|ok| A
```

## Confirmed behaviour (2026-12-23)

- `/api/help/ask` stays public. No session check.
- Limits are per caller, not a platform daily cap (`helpChatLimits.js`, in memory):
  - Question length 2–500 characters.
  - Signed-in caller: 10 per minute, 40 per hour.
  - IP: 40 per minute, 200 per hour.
- AI is called only on submit.
- Order: DeepSeek → OpenAI → help excerpt. NVIDIA is not a Help Chat overflow.
- Help FAQ (`/api/help/faq`) is keyword-only. The FAQ AI fallback was removed.
- Help Chat shows the DeepSeek training and retention disclosure before Search.
- Corpus: `helpDocumentation.js` plus `docs/help/` markdown, stored in `documentation_help_chunks`. `developerNotes.js` is excluded.
- `npm run qa:sync-help-knowledge` leaves `docs/help` markdown unchanged unless `--export-markdown` is passed (PH-OPS-03).
- Developer help rows were deactivated on the shared database on 2026-12-16. AWS still needs that (PH-SEC-03).

## Constraints

- The corpus must stay public-safe.
- Do not put demo credentials in help content.
- Do not name the email vendor in help text.

## Related domains

integrations, testing.

## Inspect before modifying

`src/app/api/help/ask/route.js`, `helpChatLimits.js`, and the corpus sources.
