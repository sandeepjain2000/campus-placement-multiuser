-- Bulk College Registration: hold one daily email slot before a send starts.
-- Additive. Old application code ignores this table.
-- Apply this file after 131, before deploying the code that reserves capacity.
-- Re-running is safe. No existing row is changed. No backfill.
-- No password, password hash or verification token is stored here.
--
-- Normal application rollback: leave this table in place.
--
-- Preview (read-only):
--   SELECT to_regclass('public.college_registration_mail_holds');

CREATE TABLE IF NOT EXISTS college_registration_mail_holds (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    record_id UUID REFERENCES college_registration_records(id) ON DELETE CASCADE,
    state VARCHAR(20) NOT NULL DEFAULT 'held',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT college_reg_mail_holds_state CHECK (state IN ('held', 'consumed', 'released'))
);

CREATE INDEX IF NOT EXISTS idx_college_reg_mail_holds_held
    ON college_registration_mail_holds (created_at)
    WHERE state = 'held';
