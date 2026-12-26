-- Preferred job types: informational preference on student_profiles.
-- Additive only. Old application code ignores this column.
-- Apply before deploying code that writes non-empty lists, or rely on hasColumn gating.
-- Re-running is safe. No existing row is changed. No backfill.
-- Existing students stay NULL (no preference).
--
-- Normal application rollback: leave this column in place.
-- Do not DROP COLUMN during an application rollback.
--
-- Preview (read-only):
--   SELECT column_name, data_type, is_nullable, column_default
--   FROM information_schema.columns
--   WHERE table_schema = 'public'
--     AND table_name = 'student_profiles'
--     AND column_name = 'preferred_job_types';

ALTER TABLE student_profiles
  ADD COLUMN IF NOT EXISTS preferred_job_types TEXT[];
