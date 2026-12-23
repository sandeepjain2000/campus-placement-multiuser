-- AI Resume Strength Review (Stage C): latest stored review per CV (requirements R15, FD1–FD3; design §15.1).
-- Additive: new table only. No change to existing tables, no backfill.
-- One row per CV (latest review only, no history). Stored: validated findings (fixed messages, bounded
-- quotes), extraction metadata, per-part dates and the notice version of the AI part. Never the extracted or
-- redacted CV text, prompts or provider replies.
-- Retention: expires 180 days after the later of the two part dates (enforced on every read); deleted with the
-- CV archive (same transaction), by ON DELETE CASCADE, and by the daily cleanup (/api/cron/resume-review-cleanup).
CREATE TABLE IF NOT EXISTS student_cv_reviews (
    student_cv_id     UUID PRIMARY KEY REFERENCES student_cvs(id) ON DELETE CASCADE,
    student_id        UUID NOT NULL REFERENCES student_profiles(id) ON DELETE CASCADE,
    engine_version    VARCHAR(32) NOT NULL,
    extraction        JSONB NOT NULL,
    local_findings    JSONB NOT NULL,
    local_reviewed_at TIMESTAMPTZ NOT NULL,
    ai_findings       JSONB,
    ai_reviewed_at    TIMESTAMPTZ,
    ai_notice_version VARCHAR(64),
    summary           JSONB NOT NULL,
    expires_at        TIMESTAMPTZ NOT NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT student_cv_reviews_ai_pair CHECK ((ai_findings IS NULL) = (ai_reviewed_at IS NULL)),
    CONSTRAINT student_cv_reviews_size CHECK (pg_column_size(local_findings) + COALESCE(pg_column_size(ai_findings), 0) < 262144)
);

CREATE INDEX IF NOT EXISTS idx_student_cv_reviews_student ON student_cv_reviews (student_id);

-- Guarded: a database built from db/schema.sql already has student_cv_reviews without expires_at
-- (123 dropped it), and CREATE TABLE IF NOT EXISTS leaves that table as it is.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'student_cv_reviews'
       AND column_name = 'expires_at'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_student_cv_reviews_expires ON student_cv_reviews (expires_at);
  END IF;
END
$$;
