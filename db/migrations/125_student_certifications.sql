-- Certifications Entry: structured certifications recorded by a student on My Profile.
-- Additive only. Old application code ignores this table.
-- Apply this file before deploying the code that reads the table.
-- Re-running is safe. No existing row is changed. No backfill.
--
-- Normal application rollback: leave this table in place so saved student
-- certifications are preserved. Do not DROP TABLE during an application rollback.
--
-- Preview (read-only):
--   SELECT to_regclass('public.student_certifications');

CREATE TABLE IF NOT EXISTS student_certifications (
    id                 UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    student_id         UUID NOT NULL REFERENCES student_profiles(id) ON DELETE CASCADE,
    name               VARCHAR(200) NOT NULL,
    issuer             VARCHAR(200),
    issue_month        DATE,
    expiry_month       DATE,
    credential_id      VARCHAR(100),
    credential_url     VARCHAR(500),
    description        TEXT,
    catalogue_entry_id VARCHAR(80),
    sort_order         INTEGER NOT NULL DEFAULT 0,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT student_certifications_name_present
        CHECK (char_length(btrim(name)) BETWEEN 1 AND 200),
    CONSTRAINT student_certifications_description_len
        CHECK (description IS NULL OR char_length(description) <= 2000),
    CONSTRAINT student_certifications_issue_month_start
        CHECK (issue_month IS NULL OR issue_month = date_trunc('month', issue_month)::date),
    CONSTRAINT student_certifications_expiry_month_start
        CHECK (expiry_month IS NULL OR expiry_month = date_trunc('month', expiry_month)::date),
    CONSTRAINT student_certifications_expiry_after_issue
        CHECK (issue_month IS NULL OR expiry_month IS NULL OR expiry_month >= issue_month),
    CONSTRAINT student_certifications_url_scheme
        CHECK (credential_url IS NULL OR credential_url ~* '^https?://'),
    CONSTRAINT student_certifications_sort_order
        CHECK (sort_order >= 0)
);

CREATE INDEX IF NOT EXISTS idx_student_certifications_student_order
    ON student_certifications (student_id, sort_order);
