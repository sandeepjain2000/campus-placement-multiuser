-- CV review retention change, step 2 of 2 (approved 2026-12-16). POST-DEPLOY ONLY.
--
-- Run ONLY after:
--   1. migration 122 (`db/migrations/122_cv_reviews_expiry_nullable.sql`) is applied, and
--   2. the application code that no longer reads or writes `expires_at` is deployed AND verified on every
--      environment that uses this database (local and Vercel share one database; AWS has its own).
-- If the old code is still live anywhere on this database, dropping the column breaks its CV list query
-- (My CVs shows "Failed to load CVs" for every student). This file lives permanently in
-- `db/migrations/post-deploy/`, outside the normal migration sequence. Do not move it back into `db/migrations/`.
--
-- Guard: refuses to run unless step 1 is in place (expires_at already nullable).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'student_cv_reviews'
       AND column_name = 'expires_at' AND is_nullable = 'NO'
  ) THEN
    RAISE EXCEPTION 'Migration 122 has not been applied (student_cv_reviews.expires_at is still NOT NULL). Apply 122, deploy and verify the new code, then run 123.';
  END IF;
END
$$;

ALTER TABLE student_cv_reviews DROP COLUMN IF EXISTS expires_at;
