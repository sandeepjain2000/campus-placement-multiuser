-- Instant Job Alerts: per-campus activation, duplicate protection and the capped, pilot-only email attempts.
-- Additive. Old application code ignores these tables. Needs tenants and users. Email delivery also needs
-- migration 133 (mail_send_slots), but that is checked by the application, not by this file.
-- Apply this file before deploying the code that uses it. Re-running is safe.
-- No existing row is changed and no backfill is needed. With these tables empty every campus is Off, so
-- applying this file or deploying the code activates nothing, sends no email and creates no notification.
--
-- Normal application rollback: leave these tables in place. job_alert_deliveries is the only record that
-- stops a repeated alert, so dropping it is a separate, owner-approved step.
--
-- Preview (read-only):
--   SELECT to_regclass('public.job_alert_campus_settings'), to_regclass('public.job_alert_events'),
--          to_regclass('public.job_alert_deliveries'), to_regclass('public.job_alert_user_prefs'),
--          to_regclass('public.job_alert_email_attempts');

CREATE TABLE IF NOT EXISTS job_alert_campus_settings (
    tenant_id    UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
    mode         VARCHAR(20) NOT NULL DEFAULT 'off',
    activated_at TIMESTAMPTZ,
    updated_by   UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT job_alert_mode_check CHECK (mode IN ('off', 'in_app', 'in_app_and_email'))
);

-- One row per campus and opportunity. 'baseline' and 'armed' rows are written at activation; the rest by approvals.
CREATE TABLE IF NOT EXISTS job_alert_events (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id            UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    opportunity_kind     VARCHAR(20) NOT NULL,
    opportunity_id       UUID NOT NULL,
    source               VARCHAR(10) NOT NULL,
    status               VARCHAR(12) NOT NULL,
    counts               JSONB NOT NULL DEFAULT '{}'::jsonb,
    email_job_started_at TIMESTAMPTZ,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at         TIMESTAMPTZ,
    CONSTRAINT job_alert_events_kind_check CHECK (opportunity_kind IN ('drive', 'internship', 'project', 'hackathon', 'alumni_job')),
    CONSTRAINT job_alert_events_source_check CHECK (source IN ('approval', 'activation')),
    CONSTRAINT job_alert_events_status_check CHECK (status IN ('armed', 'baseline', 'processing', 'done', 'skipped', 'error')),
    CONSTRAINT uq_job_alert_events UNIQUE (tenant_id, opportunity_kind, opportunity_id)
);

-- The permanent per-recipient record. Separate from notifications because users can delete those rows.
CREATE TABLE IF NOT EXISTS job_alert_deliveries (
    user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    opportunity_kind VARCHAR(20) NOT NULL,
    opportunity_id   UUID NOT NULL,
    event_id         UUID REFERENCES job_alert_events(id) ON DELETE SET NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, opportunity_kind, opportunity_id)
);
CREATE INDEX IF NOT EXISTS idx_job_alert_deliveries_event ON job_alert_deliveries (event_id);

-- The user's email switch and the owner-confirmed pilot marker. pilot_email_hash is sha256 of the lower-cased
-- login email at confirmation; it holds no address.
CREATE TABLE IF NOT EXISTS job_alert_user_prefs (
    user_id            UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    email_enabled      BOOLEAN NOT NULL DEFAULT false,
    pilot_confirmed_at TIMESTAMPTZ,
    pilot_confirmed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    pilot_email_hash   VARCHAR(64),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Claims and outcomes. UNIQUE (event_id, user_id) makes a repeated job run harmless.
CREATE TABLE IF NOT EXISTS job_alert_email_attempts (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    event_id   UUID NOT NULL REFERENCES job_alert_events(id) ON DELETE CASCADE,
    slot_id    UUID,
    claimed_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    outcome    VARCHAR(10),
    reason     VARCHAR(60),
    settled_at TIMESTAMPTZ,
    CONSTRAINT job_alert_attempt_outcome_check CHECK (outcome IS NULL OR outcome IN ('sent', 'unknown', 'not_sent')),
    CONSTRAINT uq_job_alert_attempt UNIQUE (event_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_job_alert_attempts_user ON job_alert_email_attempts (user_id, claimed_at DESC);
CREATE INDEX IF NOT EXISTS idx_job_alert_attempts_day ON job_alert_email_attempts (claimed_at);
