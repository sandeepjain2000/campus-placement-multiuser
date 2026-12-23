# `data/` — local-only data (contains secrets)

`cursor_prompts.sqlite` is a local log of past prompts. It **contains secret values** and is gitignored. Do not open, read, query, copy or quote it, and never commit it.

Nothing in the app reads this folder.
