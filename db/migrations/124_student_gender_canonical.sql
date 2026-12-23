-- Student gender: one stored form (approved 2026-12-11).
--
-- Stored values: 'male', 'female', 'other', 'prefer_not_to_say', or NULL (not given).
-- Screens and exports show labels from src/lib/studentGender.js ("Male", "Prefer not to say", ...).
-- Numbered 124 because 123 is the post-deploy file (db/migrations/post-deploy/123_drop_cv_reviews_expires_at.sql).
--
-- Order on each database (local/Vercel share one; AWS has its own):
--   1. Run the read-only preview below and check every value is recognised.
--   2. Deploy the application code that writes canonical values (otherwise the old code's college forms and
--      CSV upload would write "Male" and hit the new CHECK constraint).
--   3. Apply this file: node scripts/db_exec_sql_file.js db/migrations/124_student_gender_canonical.sql
--      The runner wraps the file in one transaction: the check, the clean-up and the constraint succeed or fail together.
--
-- Read-only preview (run first; changes nothing):
--   SELECT gender, COUNT(*) FROM student_profiles GROUP BY gender ORDER BY 2 DESC;
--
-- Mapping (same rules as normalizeGender in src/lib/studentGender.js; case, spaces, "-" and "_" are ignored):
--   m, male -> male | f, female -> female | other -> other | prefer not to say -> prefer_not_to_say
--   blank / whitespace-only -> NULL (blank already meant "not given" everywhere in the app)
-- Any other value stops the migration with the list of values, and nothing is changed. Decide those by hand first.

-- 1. Stop on unrecognised values (nothing has been changed yet).
DO $$
DECLARE
  unknown_values TEXT;
BEGIN
  SELECT string_agg(DISTINCT quote_literal(gender), ', ')
    INTO unknown_values
    FROM student_profiles
   WHERE btrim(gender) <> ''
     AND regexp_replace(lower(btrim(gender)), '[[:space:]_-]+', '_', 'g')
         NOT IN ('m', 'male', 'f', 'female', 'other', 'prefer_not_to_say');

  IF unknown_values IS NOT NULL THEN
    RAISE EXCEPTION 'Migration 124 stopped: unrecognised student_profiles.gender values: %. Decide how each should be stored, then re-run. No rows were changed.', unknown_values;
  END IF;
END
$$;

-- 2. Normalise existing rows (only rows whose value actually changes).
UPDATE student_profiles AS sp
   SET gender = n.canonical
  FROM (
    SELECT id,
           CASE regexp_replace(lower(btrim(gender)), '[[:space:]_-]+', '_', 'g')
             WHEN 'm' THEN 'male'
             WHEN 'male' THEN 'male'
             WHEN 'f' THEN 'female'
             WHEN 'female' THEN 'female'
             WHEN 'other' THEN 'other'
             WHEN 'prefer_not_to_say' THEN 'prefer_not_to_say'
             ELSE NULL -- blank / whitespace-only (anything else was rejected in step 1)
           END AS canonical
      FROM student_profiles
     WHERE gender IS NOT NULL
  ) AS n
 WHERE sp.id = n.id
   AND sp.gender IS DISTINCT FROM n.canonical;

-- 3. Keep it that way.
ALTER TABLE student_profiles DROP CONSTRAINT IF EXISTS student_profiles_gender_check;
ALTER TABLE student_profiles
  ADD CONSTRAINT student_profiles_gender_check
  CHECK (gender IS NULL OR gender IN ('male', 'female', 'other', 'prefer_not_to_say'));
