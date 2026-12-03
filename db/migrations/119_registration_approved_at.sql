-- Migration 119: remember when a college admin / employer account was approved.
-- Lets the Super Admin screens tell "new registration" apart from "approved, later deactivated".
-- Additive only: one nullable column + a trigger. No rows are deleted or rewritten here.
-- Existing accounts are filled once by a separate, temporary script (see Project Cortex 09-work/2026-12-02-approval-status).

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS registration_approved_at TIMESTAMPTZ;

-- Stamp the first time a college admin or employer becomes active, whichever code path does it
-- (pending approval, approve without verification, Approve/Reactivate buttons, Users page, data entry, seeds).
CREATE OR REPLACE FUNCTION set_registration_approved_at()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.role IN ('college_admin', 'employer')
     AND NEW.is_active IS TRUE
     AND NEW.registration_approved_at IS NULL THEN
    NEW.registration_approved_at := NOW();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_users_registration_approved_at ON users;
CREATE TRIGGER trg_users_registration_approved_at
  BEFORE INSERT OR UPDATE OF is_active, role ON users
  FOR EACH ROW
  EXECUTE FUNCTION set_registration_approved_at();
