-- CV review retention change, step 1 of 2 (approved 2026-12-16): the latest review is kept while its CV is
-- active; there is no automatic expiry and no scheduled clean-up any more.
--
-- Apply BEFORE deploying the application code that no longer reads or writes `expires_at`.
-- Compatible with both versions of the code:
--   * the old code still writes `expires_at` and filters on it (it can still read a NULL-able column);
--   * the new code inserts rows without `expires_at`, which needs the column to accept NULL.
-- The expiry index is only used by the old clean-up queries, so it is dropped here.
--
-- Step 2 (`db/migrations/post-deploy/123_drop_cv_reviews_expires_at.sql`) removes the column, and must only run
-- after the new code is deployed and verified.
-- Guarded: if `expires_at` is already gone (a database built from db/schema.sql), this step does nothing.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'student_cv_reviews'
       AND column_name = 'expires_at'
  ) THEN
    ALTER TABLE student_cv_reviews ALTER COLUMN expires_at DROP NOT NULL;
  END IF;
END
$$;

DROP INDEX IF EXISTS idx_student_cv_reviews_expires;
