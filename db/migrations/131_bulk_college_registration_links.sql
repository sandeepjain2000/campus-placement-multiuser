-- Bulk College Registration: link later uploads to earlier outstanding work.
-- Additive. Old application code ignores the new column and never writes status 'linked'.
-- Apply this file after 130, before deploying the code that uses linked rows.
-- Re-running is safe. No existing row is changed. No backfill.
-- No password, password hash or verification token is stored here.
--
-- Normal application rollback: leave the column and CHECK value in place.
--
-- Preview (read-only):
--   SELECT column_name FROM information_schema.columns
--     WHERE table_name = 'college_registration_records' AND column_name = 'linked_record_id';

ALTER TABLE college_registration_records
    ADD COLUMN IF NOT EXISTS linked_record_id UUID REFERENCES college_registration_records(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_college_reg_records_linked
    ON college_registration_records (linked_record_id) WHERE linked_record_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_college_reg_records_pending_identity
    ON college_registration_records (email_key, college_key)
    WHERE registration_status IN ('pending', 'failed', 'processing');

ALTER TABLE college_registration_records DROP CONSTRAINT IF EXISTS college_reg_records_status;
ALTER TABLE college_registration_records
    ADD CONSTRAINT college_reg_records_status CHECK (registration_status IN
      ('pending', 'processing', 'initiated', 'failed', 'already_registered', 'excluded', 'linked'));
