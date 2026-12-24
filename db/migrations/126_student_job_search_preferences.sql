-- Job Search Preferences: preferred job titles and work modes on student_profiles.
-- Additive only. Old application code ignores these columns.
-- Apply this file before deploying the code that writes the new columns.
-- Re-running is safe. No existing row is changed. No backfill.
--
-- Normal application rollback: leave these columns in place so saved titles,
-- work modes, and comma-containing preferred_locations stay intact.
-- Do not DROP COLUMN during an application rollback.
--
-- Preview (read-only):
--   SELECT column_name
--   FROM information_schema.columns
--   WHERE table_schema = 'public'
--     AND table_name = 'student_profiles'
--     AND column_name IN ('preferred_job_titles', 'preferred_work_modes');

ALTER TABLE student_profiles
  ADD COLUMN IF NOT EXISTS preferred_job_titles TEXT[],
  ADD COLUMN IF NOT EXISTS preferred_work_modes TEXT[];
