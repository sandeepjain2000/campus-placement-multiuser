-- Student Not interested. Additive. Old application code ignores this table.
-- Apply this file before deploying the code that writes exclusions.
-- Re-running is safe. No existing row is changed. No backfill.
--
-- Normal application rollback: leave this table in place so saved
-- exclusions are preserved. Do not DROP TABLE during an application rollback.
--
-- Preview (read-only):
--   SELECT to_regclass('public.student_opportunity_exclusions');

CREATE TABLE IF NOT EXISTS student_opportunity_exclusions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    student_id UUID NOT NULL REFERENCES student_profiles(id) ON DELETE CASCADE,
    opportunity_kind VARCHAR(20) NOT NULL,
    drive_id UUID REFERENCES placement_drives(id) ON DELETE CASCADE,
    job_id UUID REFERENCES job_postings(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT student_opportunity_exclusions_kind
      CHECK (opportunity_kind IN ('drive', 'internship', 'job', 'project', 'hackathon')),
    CONSTRAINT student_opportunity_exclusions_one_target
      CHECK ((drive_id IS NOT NULL) <> (job_id IS NOT NULL)),
    CONSTRAINT student_opportunity_exclusions_kind_matches_target
      CHECK (
        (opportunity_kind = 'drive' AND drive_id IS NOT NULL AND job_id IS NULL)
        OR (opportunity_kind <> 'drive' AND job_id IS NOT NULL AND drive_id IS NULL)
      ),
    CONSTRAINT uq_student_opportunity_exclusion_drive UNIQUE (student_id, drive_id),
    CONSTRAINT uq_student_opportunity_exclusion_job UNIQUE (student_id, job_id)
);

CREATE INDEX IF NOT EXISTS idx_student_opportunity_exclusions_student
    ON student_opportunity_exclusions (student_id, created_at DESC);
