-- Job Tracker: explicitly saved application drafts (students and alumni).
-- A draft is NOT an application. It lives apart from applications / program_applications so that
-- employer lists, drive counters, FCFS, placement-lock checks and dashboards never see it.
-- It is created only by an explicit "Save draft" action and removed after a successful submit
-- (the submit itself goes through the existing apply endpoints). No expiry, no status column.
CREATE TABLE IF NOT EXISTS student_application_drafts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    student_id UUID NOT NULL REFERENCES student_profiles(id) ON DELETE CASCADE,
    drive_id UUID REFERENCES placement_drives(id) ON DELETE CASCADE,
    job_id UUID REFERENCES job_postings(id) ON DELETE CASCADE,
    student_cv_id UUID REFERENCES student_cvs(id) ON DELETE SET NULL,
    location_preference VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT student_application_drafts_one_target CHECK ((drive_id IS NOT NULL) <> (job_id IS NOT NULL)),
    CONSTRAINT student_application_drafts_location_only_drive CHECK (job_id IS NULL OR location_preference IS NULL),
    -- NULLs are distinct in a UNIQUE constraint, so these give one draft per student and drive, and one per student and job.
    CONSTRAINT uq_app_drafts_student_drive UNIQUE (student_id, drive_id),
    CONSTRAINT uq_app_drafts_student_job UNIQUE (student_id, job_id)
);

CREATE INDEX IF NOT EXISTS idx_app_drafts_student_updated
    ON student_application_drafts (student_id, updated_at DESC);
