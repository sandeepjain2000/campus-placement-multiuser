-- Willingness to travel: informational preference on student_profiles.
-- Additive only. Old application code ignores this column.
-- Apply this file before deploying the code that writes the column.
-- Re-running is safe. No existing row is changed. No backfill.
-- Existing students stay NULL (Not specified). Do not SET DEFAULT true.
--
-- Normal application rollback: leave this column in place.
-- Do not DROP COLUMN during an application rollback.
--
-- Preview (read-only):
--   SELECT column_name, data_type, column_default, is_nullable
--   FROM information_schema.columns
--   WHERE table_schema = 'public'
--     AND table_name = 'student_profiles'
--     AND column_name = 'willing_to_travel';

ALTER TABLE student_profiles
  ADD COLUMN IF NOT EXISTS willing_to_travel BOOLEAN;
