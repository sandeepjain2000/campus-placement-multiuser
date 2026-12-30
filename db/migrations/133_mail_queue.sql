-- Durable, priority-ordered queue for emails that could not be sent (daily limit or a temporary failure),
-- plus short-lived reservations that stop concurrent sends from exceeding the daily limit.
-- Additive. Old application code ignores these tables. Needs only users and mail_delivery_logs.
-- Apply this file before deploying the code that uses it. Re-running is safe.
-- No existing row is changed and no backfill is needed. Earlier skipped emails are not queued.
-- `payload` holds the encrypted message and is cleared once the email reaches a final state.
--
-- Normal application rollback: leave these tables in place.
--
-- Preview (read-only):
--   SELECT to_regclass('public.mail_queue'), to_regclass('public.mail_queue_logs'), to_regclass('public.mail_send_slots');

CREATE TABLE IF NOT EXISTS mail_queue (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    scope VARCHAR(255) NOT NULL,
    context VARCHAR(80) NOT NULL,
    priority SMALLINT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    dedupe_key VARCHAR(128) NOT NULL,
    content_key VARCHAR(64) NOT NULL,
    recipient TEXT NOT NULL,
    subject VARCHAR(500),
    account_user_id UUID,
    validation JSONB NOT NULL DEFAULT '{}'::jsonb,
    payload TEXT,
    retry_count INTEGER NOT NULL DEFAULT 0,
    max_retries INTEGER NOT NULL DEFAULT 5,
    last_attempt_at TIMESTAMPTZ,
    next_attempt_at TIMESTAMPTZ,
    waiting_for_capacity BOOLEAN NOT NULL DEFAULT false,
    expires_at TIMESTAMPTZ NOT NULL,
    reason_code VARCHAR(60),
    failure_reason TEXT,
    claim_id UUID,
    claimed_at TIMESTAMPTZ,
    send_started_at TIMESTAMPTZ,
    message_id TEXT,
    sent_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT mail_queue_status_check CHECK (status IN ('pending', 'sending', 'sent', 'failed', 'unknown', 'cancelled', 'expired'))
);

-- One live copy of the same email.
CREATE UNIQUE INDEX IF NOT EXISTS uq_mail_queue_active_dedupe
    ON mail_queue (scope, dedupe_key) WHERE status IN ('pending', 'sending', 'unknown');
CREATE INDEX IF NOT EXISTS idx_mail_queue_due
    ON mail_queue (scope, priority, created_at) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_mail_queue_sending
    ON mail_queue (claimed_at) WHERE status = 'sending';
CREATE INDEX IF NOT EXISTS idx_mail_queue_created ON mail_queue (created_at DESC);

-- Links each delivery log row to the queued email it belongs to.
CREATE TABLE IF NOT EXISTS mail_queue_logs (
    log_id UUID PRIMARY KEY REFERENCES mail_delivery_logs(id) ON DELETE CASCADE,
    queue_id UUID NOT NULL REFERENCES mail_queue(id) ON DELETE CASCADE,
    claim_id UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_mail_queue_logs_queue ON mail_queue_logs (queue_id);

-- One row per send in progress. 'counted' keeps the slot used for the day when the email may have
-- gone out but no 'sent' log row exists.
CREATE TABLE IF NOT EXISTS mail_send_slots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    state VARCHAR(10) NOT NULL DEFAULT 'held',
    queue_id UUID REFERENCES mail_queue(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT mail_send_slots_state_check CHECK (state IN ('held', 'counted'))
);
CREATE INDEX IF NOT EXISTS idx_mail_send_slots_created ON mail_send_slots (created_at);
