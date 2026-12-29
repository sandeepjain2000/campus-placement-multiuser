-- Bulk College Registration tracking. Additive. Old application code ignores these tables.
-- Apply this file before deploying the code that uses it. Requires migration 119.
-- Re-running is safe. No existing row is changed. No backfill.
-- No password, password hash or verification token is stored here.
--
-- Normal application rollback: leave these tables in place.
--
-- Preview (read-only):
--   SELECT to_regclass('public.college_registration_batches'), to_regclass('public.college_registration_records');

CREATE TABLE IF NOT EXISTS college_registration_batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    file_name VARCHAR(255) NOT NULL,
    sheet_name VARCHAR(100),
    content_sha256 CHAR(64) NOT NULL,
    request_key VARCHAR(100) NOT NULL UNIQUE,
    total_rows INTEGER NOT NULL DEFAULT 0,
    interested_rows INTEGER NOT NULL DEFAULT 0,
    eligible_rows INTEGER NOT NULL DEFAULT 0,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_processed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_college_reg_batches_content ON college_registration_batches (content_sha256);
CREATE INDEX IF NOT EXISTS idx_college_reg_batches_created ON college_registration_batches (created_at DESC);

CREATE TABLE IF NOT EXISTS college_registration_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_id UUID NOT NULL REFERENCES college_registration_batches(id) ON DELETE CASCADE,
    row_number INTEGER NOT NULL,
    college_name VARCHAR(500) NOT NULL DEFAULT '',
    contact_name VARCHAR(500) NOT NULL DEFAULT '',
    email VARCHAR(500) NOT NULL DEFAULT '',
    email_key VARCHAR(500) NOT NULL DEFAULT '',
    college_key VARCHAR(500) NOT NULL DEFAULT '',
    phone VARCHAR(500) NOT NULL DEFAULT '',
    source_status VARCHAR(500) NOT NULL DEFAULT '',
    validation_category VARCHAR(30) NOT NULL,
    validation_message TEXT,
    tenant_id UUID REFERENCES tenants(id) ON DELETE SET NULL,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    replaces_record_id UUID UNIQUE REFERENCES college_registration_records(id) ON DELETE SET NULL,
    requires_confirmation BOOLEAN NOT NULL DEFAULT false,
    registration_status VARCHAR(30) NOT NULL,
    email_status VARCHAR(20) NOT NULL DEFAULT 'not_sent',
    error_code VARCHAR(50),
    error_message TEXT,
    trigger_count INTEGER NOT NULL DEFAULT 0,
    last_triggered_at TIMESTAMPTZ,
    last_triggered_by UUID REFERENCES users(id) ON DELETE SET NULL,
    registered_at TIMESTAMPTZ,
    email_sent_at TIMESTAMPTZ,
    claim_id UUID,
    claim_type VARCHAR(20),
    claimed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT college_reg_records_status CHECK (registration_status IN
      ('pending', 'processing', 'initiated', 'failed', 'already_registered', 'excluded')),
    CONSTRAINT college_reg_records_email_status CHECK (email_status IN
      ('not_sent', 'sending', 'sent', 'skipped', 'failed', 'unknown'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_college_reg_records_row
    ON college_registration_records (batch_id, row_number) WHERE replaces_record_id IS NULL;
CREATE INDEX IF NOT EXISTS idx_college_reg_records_batch ON college_registration_records (batch_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_college_reg_records_user
    ON college_registration_records (user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_college_reg_records_tenant
    ON college_registration_records (tenant_id) WHERE tenant_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_college_reg_records_claim_email
    ON college_registration_records (email_key) WHERE claim_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_college_reg_records_claim_college
    ON college_registration_records (college_key) WHERE claim_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_college_reg_records_email ON college_registration_records (email_key);
CREATE INDEX IF NOT EXISTS idx_college_reg_records_status ON college_registration_records (registration_status, email_status);
CREATE INDEX IF NOT EXISTS idx_college_reg_records_triggered ON college_registration_records (last_triggered_at DESC);
