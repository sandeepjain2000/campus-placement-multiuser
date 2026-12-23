import { query } from '@/lib/db';
import { extractCvText } from '@/lib/resumeReview/extractCvText';
import { normalizeCvText } from '@/lib/resumeReview/normalizeText';
import { resolveStudentResumeUrl, resolveStudentResumeFileName } from '@/lib/studentResumeUrl';

/**
 * CV and profile text for Suggest Skills (PH-SEC-02).
 *
 * The CV is the one the profile page shows: the default active My CVs row (else the newest active one). Accounts with
 * no My CVs rows use the legacy profile CV (`student_profiles.resume_url` + `student_documents`). The legacy resolver
 * alone missed My CVs uploads, because those have no `student_documents` resume row (found 2026-12-17). It is read with the CV review extractor (PDF and DOCX in an
 * isolated child process, size/page/time limits; TXT read directly). Profile text is the fallback when there is no
 * readable CV. Five reads; nothing here is logged.
 *
 * Profile text is kept to what describes skills: bio, project titles/descriptions/tech stacks, internship and work
 * titles and descriptions, and legacy summary/objective/experience/projects. Employer names, periods, education
 * institutions and boards, and the existing skill list are left out (they are not needed to find skills).
 */

function asObject(value) {
  if (value == null) return {};
  if (typeof value === 'object' && !Array.isArray(value)) return value;
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

function linesFromActivities(rows) {
  const out = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || typeof row !== 'object') continue;
    const bits = [row.title, row.description].filter(Boolean);
    if (bits.length) out.push(bits.join(' — '));
  }
  return out;
}

function linesFromProjects(rows) {
  const out = [];
  for (const row of rows || []) {
    if (!row) continue;
    const tech = Array.isArray(row.tech_stack) ? row.tech_stack.join(', ') : '';
    const bits = [row.title, row.description, tech].filter(Boolean);
    if (bits.length) out.push(bits.join(' — '));
  }
  return out;
}

/** Skill-relevant profile text, used when the CV can't be read. */
export function buildProfileFallbackText({ bio, aux = {}, projects, internships, otherWork }) {
  const parts = [];
  if (bio) parts.push(String(bio));
  for (const line of linesFromProjects(projects)) parts.push(line);
  for (const line of linesFromActivities(internships)) parts.push(line);
  for (const line of linesFromActivities(otherWork)) parts.push(line);
  const legacy = [aux.summary, aux.objective, aux.experience, aux.projects].filter(Boolean).join('\n');
  if (legacy.trim()) parts.push(legacy);
  return parts.filter(Boolean).join('\n').trim();
}

/** File extension of the stored CV, from its name or URL (".pdf", ".docx", ".txt", ".doc" …). */
export function cvExtensionOf(fileName, fileUrl) {
  for (const raw of [fileName, fileUrl]) {
    const s = String(raw || '').split(/[?#]/)[0];
    const m = /\.([a-z0-9]{2,5})$/i.exec(s);
    if (m) return m[1].toLowerCase();
  }
  return '';
}

/**
 * @param {string} studentId
 * @param {{ config: { extractTimeoutMs: number, extractMaxWorkers: number, extractMaxRssMb: number },
 *           q?: typeof query, extract?: typeof extractCvText }} opts
 * @returns {Promise<{ skills: string[], hasCv: boolean, cvExtract: object | null, cvText: string, profileText: string }>}
 */
/**
 * The CV the profile page shows: the default active My CVs row, else the newest active one. Null when the student has
 * none, or when this database has no `student_cvs` table yet (then the legacy profile/documents CV is used).
 */
async function loadDefaultMyCv(studentId, q) {
  try {
    const res = await q(
      `SELECT file_url, file_size, file_extension, original_file_name
         FROM student_cvs
        WHERE student_id = $1::uuid AND archived_at IS NULL AND COALESCE(file_url, '') <> ''
        ORDER BY is_default DESC, created_at DESC
        LIMIT 1`,
      [studentId],
    );
    return res.rows[0] || null;
  } catch {
    return null;
  }
}

export async function loadStudentResumeSkillContext(studentId, { config, q = query, extract = extractCvText }) {
  const [profRes, skillsRes, docsRes, projectsRes, myCv] = await Promise.all([
    q(`SELECT resume_url, bio, aux_profile FROM student_profiles WHERE id = $1::uuid`, [studentId]),
    q(`SELECT skill_name FROM student_skills WHERE student_id = $1::uuid ORDER BY created_at ASC`, [studentId]),
    q(
      `SELECT document_type, document_name, file_url, uploaded_at
       FROM student_documents WHERE student_id = $1::uuid ORDER BY uploaded_at DESC`,
      [studentId],
    ),
    q(`SELECT title, description, tech_stack FROM student_projects WHERE student_id = $1::uuid`, [studentId]),
    loadDefaultMyCv(studentId, q),
  ]);

  const sp = profRes.rows[0] || {};
  const aux = asObject(sp.aux_profile);
  const skills = skillsRes.rows.map((r) => r.skill_name).filter(Boolean);
  const documentRows = docsRes.rows.map((row) => ({
    type: row.document_type,
    name: row.document_name,
    url: row.file_url,
    uploadedAt: row.uploaded_at,
  }));

  // My CVs default first (what the profile page shows); legacy profile/documents CV for older accounts.
  let resumeUrl = '';
  let extension = '';
  if (myCv?.file_url) {
    resumeUrl = String(myCv.file_url).trim();
    extension = String(myCv.file_extension || '').replace(/^\./, '').toLowerCase() || cvExtensionOf(myCv.original_file_name, resumeUrl);
  } else {
    resumeUrl = resolveStudentResumeUrl({ resumeUrl: sp.resume_url, documents: documentRows });
    const cvFileName = resolveStudentResumeFileName({ resumeUrl, documents: documentRows, cvFileName: aux.cvFileName });
    extension = resumeUrl ? cvExtensionOf(cvFileName, resumeUrl) : '';
  }

  let cvExtract = null;
  let cvText = '';
  if (resumeUrl) {
    cvExtract = await extract({
      row: { file_url: resumeUrl, file_extension: extension, ...(myCv?.file_url ? { file_size: myCv.file_size } : {}) },
      config,
      allowTxt: true,
    });
    if (cvExtract?.ok) cvText = normalizeCvText(cvExtract.text);
  }

  const profileText = normalizeCvText(
    buildProfileFallbackText({
      bio: sp.bio,
      aux,
      projects: projectsRes.rows,
      internships: aux.internships,
      otherWork: aux.otherWork,
    }),
  );

  return { skills, hasCv: Boolean(resumeUrl), cvExtract, cvText, profileText };
}
