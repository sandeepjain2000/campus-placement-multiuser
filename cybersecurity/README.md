# `cybersecurity/` — external scan results

| File | What |
|---|---|
| `Zap Security Report.pdf` | OWASP ZAP scan report |
| `ZAP-REMEDIATION.md` | What was fixed for each ZAP finding |

Current security headers and CSP are built in the root `securityHeaders.mjs` (used by `next.config.mjs` for static assets and by `src/middleware.js` with a per-request nonce; `src/lib/securityHeaders.js` re-exports it). Open security findings are tracked in `docs/project-cortex/work/project-health/Known Gaps.md` (PH-SEC-*), not here.
