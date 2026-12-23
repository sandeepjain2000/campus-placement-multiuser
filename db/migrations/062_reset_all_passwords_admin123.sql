-- Retired 2026-12-23. This file used to reset every user's password to the shared demo password.
-- It is now a no-op so running it cannot change any password. The file stays so the numbering is intact.

DO $$
BEGIN
  RAISE NOTICE 'Migration 062 is retired and does nothing. No passwords were changed.';
END
$$;
