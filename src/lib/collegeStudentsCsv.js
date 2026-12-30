import { parseJoiningBatch, reconcileBatchFields } from '@/lib/studentBatch';
import { defaultAdmissionBatchYear } from '@/lib/admissionBatchYear';
import { validateStudentCgpa } from '@/lib/validators';
import { GENDER_ERROR_MESSAGE, genderLabel, normalizeGender } from '@/lib/studentGender';

/** Display + template defaults for the Add Student form and the sample template row. Import does not fill blanks with these. */
export const CURRENT_ACADEMIC_YEAR = '2026-27';
export const CURRENT_SEMESTER = '6';
/** Joining batch = intake year (YYYY). */
export const CURRENT_JOINING_BATCH = defaultAdmissionBatchYear();
export const CURRENT_ADMISSION_YEAR = defaultAdmissionBatchYear();
/** Expected graduation for a typical 4-year programme from the current intake year. */
export const CURRENT_GRADUATION_YEAR = String(Number(defaultAdmissionBatchYear()) + 4);

/** Columns that must appear in the CSV header row and must be filled on every row. */
export const STUDENT_CSV_REQUIRED_HEADERS = ['Name', 'Roll', 'Email'];

/**
 * Columns a college may omit or leave blank. A filled cell is validated and saved.
 * A blank cell leaves the stored value unchanged (or unset for a new student).
 * Sections was removed: it is computed from the live profile.
 * Older files that still contain Sections are accepted and that column is ignored.
 * Photo URL is optional. A filled Photo URL is saved as the student's profile photo.
 */
export const STUDENT_CSV_OPTIONAL_HEADERS = [
  'Academic Year',
  'Semester',
  'Batch',
  'Admission Year',
  'Graduation Year',
  'Department',
  'Specialization',
  'Gender',
  'Disability Status',
  'Diversity Category',
  'Skills',
  'CGPA',
  'Job Status',
  'Internship Status',
  'Verified',
  'Photo URL',
  'Remarks',
];

/** Kept for callers that listed columns whose cells may be blank. */
export const STUDENT_CSV_BLANKABLE_HEADERS = [...STUDENT_CSV_OPTIONAL_HEADERS];

export const STUDENT_CSV_HEADERS = [
  'Academic Year',
  'Semester',
  'Batch',
  'Admission Year',
  'Graduation Year',
  'Name',
  'Roll',
  'Email',
  'Department',
  'Specialization',
  'Gender',
  'Disability Status',
  'Diversity Category',
  'Skills',
  'CGPA',
  'Job Status',
  'Internship Status',
  'Verified',
  'Photo URL',
  'Remarks',
];

const JOB = ['unplaced', 'placed', 'opted_out', 'higher_studies'];
const INTERN = ['none', 'ongoing', 'completed'];

function normKey(h) {
  return String(h ?? '').trim().toLowerCase();
}

/** Match import / roster rows by roll (trim + case-insensitive). */
export function normalizeStudentRollKey(roll) {
  return String(roll ?? '').trim().toLowerCase();
}

export function buildHeaderIndex(headers) {
  const idx = {};
  headers.forEach((h, i) => {
    const k = normKey(h);
    if (k) idx[k] = i;
  });
  return idx;
}

export function validateStudentCsvHeaders(headers) {
  const idx = buildHeaderIndex(headers);
  const missing = STUDENT_CSV_REQUIRED_HEADERS.filter((col) => idx[normKey(col)] === undefined);
  if (missing.length) {
    return { ok: false, error: `Missing columns: ${missing.join(', ')}` };
  }
  return { ok: true, idx };
}

/**
 * Name, Roll and Email must be filled. Every other import column may be blank.
 * @param {string[]} cells
 * @param {Record<string, number>} idx
 * @param {number} line — 1-based row number in the file (for errors)
 */
export function validateStudentCsvRowNoBlanks(cells, idx, line) {
  const missing = [];
  for (const col of STUDENT_CSV_REQUIRED_HEADERS) {
    const key = normKey(col);
    const colIdx = idx[key];
    if (colIdx === undefined) continue;
    if (!String(cells[colIdx] ?? '').trim()) {
      missing.push(col);
    }
  }
  if (missing.length) {
    return {
      ok: false,
      error: `Row ${line}: Missing required value(s): ${missing.join(', ')}. Only Name, Roll and Email are required; other columns may be left blank.`,
    };
  }
  return { ok: true };
}

/** Stored photo URL behind the app's `/api/s3/view?url=` display link. */
export function storedStudentPhotoUrl(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw, 'https://placementhub.local');
    if (parsed.pathname === '/api/s3/view') {
      return String(parsed.searchParams.get('url') || '').trim();
    }
  } catch {
    return raw;
  }
  return raw;
}

/** Academic year stored on a student. Older imports used `academicYear`; the app reads `academicYearLabel`. */
export function studentAcademicYearFromAux(aux) {
  const profile = aux && typeof aux === 'object' && !Array.isArray(aux) ? aux : {};
  return String(profile.academicYearLabel || profile.academicYear || '').trim();
}

/**
 * Parse Verified cell. Blank → false (No). Accepts common Yes/No aliases from Excel.
 * @param {unknown} raw
 * @param {{ allowEmpty?: boolean }} [opts] — allowEmpty true: blank → false; false: blank → null (invalid)
 * @returns {boolean | null}
 */
function parseVerified(raw, { allowEmpty = true } = {}) {
  let v = String(raw ?? '')
    .replace(/^\uFEFF/, '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim()
    .toLowerCase();
  if (!v) return allowEmpty ? false : null;
  v = v.replace(/[\s._-]+/g, '');
  if (['yes', 'y', 'true', '1', 'verified', 'ok', 'done'].includes(v)) return true;
  if (['no', 'n', 'false', '0', 'unverified', 'pending', 'none'].includes(v)) return false;
  return null;
}

export function normalizeJobStatus(raw) {
  let t = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if (t === 'higherstudies') t = 'higher_studies';
  if (t === 'optedout') t = 'opted_out';
  if (JOB.includes(t)) return t;
  return null;
}

export function normalizeInternshipStatus(raw) {
  const t = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if (INTERN.includes(t)) return t;
  return null;
}

export function studentToCsvRow(s) {
  return STUDENT_CSV_HEADERS.map((h) => {
    if (h === 'Skills') return (s.skills || []).join('; ');
    if (h === 'Verified') return s.verified ? 'Yes' : 'No';
    if (h === 'CGPA') return String(s.cgpa ?? '');
    const map = {
      'Academic Year': s.academicYear,
      // The list shows "—" when there is no semester; export it blank so the file uploads again.
      Semester: s.semester === '—' ? '' : s.semester,
      Batch: s.batch || s.joiningAcademicYear || '',
      'Admission Year': s.batchYear != null ? String(s.batchYear) : '',
      'Graduation Year': s.graduationYear != null ? String(s.graduationYear) : '',
      Name: s.name,
      Roll: s.systemId || s.roll,
      Email: s.email,
      Department: s.dept,
      Specialization: s.specialization,
      // Readable label ("Male"), so a downloaded file can be edited and uploaded again as-is.
      Gender: s.gender === '—' ? '' : genderLabel(s.gender),
      'Disability Status': s.disabilityStatus === '—' ? '' : s.disabilityStatus,
      'Diversity Category': s.diversityCategory === '—' ? '' : s.diversityCategory,
      'Job Status': s.jobStatus,
      'Internship Status': s.internshipStatus,
      'Photo URL': storedStudentPhotoUrl(s.photo),
      Remarks: s.importRemarks ?? s.remarks ?? '',
    };
    return String(map[h] ?? '');
  });
}

export function studentCsvTemplateExampleRow() {
  // Mid-programme sample: admitted 2024 → graduate 2028 (not same year).
  return [
    CURRENT_ACADEMIC_YEAR,
    '5',
    '2024',
    '2024',
    '2028',
    'Karthik Iyer',
    'IT2024049',
    'student.sample@example.com',
    'Information Technology',
    'Software Engineering',
    'Male',
    'None',
    'General',
    'Python; SQL; React',
    '8.25',
    'unplaced',
    'none',
    'Yes',
    '',
    'Sample row — replace with real students before import',
  ];
}

/** Browser download filename for the college students import template. */
export const STUDENTS_IMPORT_TEMPLATE_FILENAME = 'students_import_template.csv';

/**
 * Sample import CSV (header + one example row). Same columns as export.
 * @returns {string} CSV body without BOM (caller may prepend BOM)
 */
export function buildStudentsImportTemplateCsv() {
  const headers = [...STUDENT_CSV_HEADERS];
  const example = studentCsvTemplateExampleRow();
  if (example.length !== headers.length) {
    throw new Error('Import template columns are misaligned');
  }
  const escape = (value) => {
    if (value == null || value === '') return '';
    const s = String(value);
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  return [headers.map(escape).join(','), example.map(escape).join(',')].join('\n');
}

/**
 * @param {string[]} cells
 * @param {Record<string, number>} idx — normalized header → column index
 * @param {number} line — 1-based data line in file (for errors)
 * @param {{ strictNoBlanks?: boolean }} [options]
 */
export function parseStudentRow(cells, idx, line, options = {}) {
  const strictNoBlanks = options.strictNoBlanks !== false;

  if (strictNoBlanks) {
    const blankCheck = validateStudentCsvRowNoBlanks(cells, idx, line);
    if (!blankCheck.ok) return blankCheck;
  }

  const g = (name) => {
    const i = idx[normKey(name)];
    return i === undefined ? '' : String(cells[i] ?? '').trim();
  };

  const name = g('Name');
  const roll = g('Roll');
  const email = g('Email').toLowerCase();
  if (!name) return { ok: false, error: `Line ${line}: Name is required` };
  if (!roll) return { ok: false, error: `Line ${line}: Roll is required` };
  if (!email || !email.includes('@')) return { ok: false, error: `Line ${line}: Valid Email is required` };

  const skillsRaw = g('Skills');
  // Older imports asked for "None" when a student had no skills. Treat it as blank.
  const skills = skillsRaw
    .split(/[;,]/)
    .map((x) => x.trim())
    .filter((x) => x && x.toLowerCase() !== 'none');
  const tooLongSkill = skills.find((skill) => skill.length > 100);
  if (tooLongSkill) {
    return { ok: false, error: `Line ${line}: Each skill must be 100 characters or fewer` };
  }

  const cgpaRaw = g('CGPA');
  let cgpa = null;
  if (cgpaRaw !== '') {
    const cgpaErr = validateStudentCgpa(cgpaRaw);
    if (cgpaErr) {
      return { ok: false, error: `Line ${line}: ${cgpaErr}` };
    }
    cgpa = Number(cgpaRaw);
  }

  const verifiedRaw = g('Verified');
  let verified = null;
  if (verifiedRaw) {
    verified = parseVerified(verifiedRaw, { allowEmpty: false });
    if (verified === null) {
      return {
        ok: false,
        error: `Line ${line}: Verified must be Yes or No (got "${String(verifiedRaw).slice(0, 40)}")`,
      };
    }
  }

  const jobStatusRaw = g('Job Status');
  const jobStatus = jobStatusRaw ? normalizeJobStatus(jobStatusRaw) : null;
  if (jobStatusRaw && !jobStatus) {
    return {
      ok: false,
      error: `Line ${line}: Job Status must be one of: ${JOB.join(', ')}`,
    };
  }

  const internshipStatusRaw = g('Internship Status');
  const internshipStatus = internshipStatusRaw ? normalizeInternshipStatus(internshipStatusRaw) : null;
  if (internshipStatusRaw && !internshipStatus) {
    return {
      ok: false,
      error: `Line ${line}: Internship Status must be one of: ${INTERN.join(', ')}`,
    };
  }

  const semester = g('Semester');
  if (semester && !/^[1-8]$/.test(semester)) {
    return { ok: false, error: `Line ${line}: Semester must be 1–8` };
  }

  const academicYear = g('Academic Year');

  const dept = g('Department');
  const specialization = g('Specialization');
  const genderRaw = g('Gender');
  const disabilityStatus = g('Disability Status');
  const diversityCategory = g('Diversity Category');
  const photoRaw = g('Photo URL');
  const photo = storedStudentPhotoUrl(photoRaw);
  if (photoRaw && !/^https:\/\/\S+$/i.test(photo)) {
    return { ok: false, error: `Line ${line}: Photo URL must be an https:// image link` };
  }
  // Sections was removed from the template. Older files may still have it; it is ignored.

  // Accepts Male / male / MALE / M (etc.) and stores the canonical value; rejects anything else.
  const genderParsed = normalizeGender(genderRaw);
  if (!genderParsed.ok) {
    return { ok: false, error: `Line ${line}: ${GENDER_ERROR_MESSAGE}` };
  }
  const gender = genderParsed.value;

  const batchReconciled = reconcileBatchFields({
    batch: g('Batch'),
    batch_year: g('Admission Year'),
    graduation_year: g('Graduation Year'),
  });
  if (batchReconciled.error) {
    return { ok: false, error: `Line ${line}: ${batchReconciled.error}` };
  }
  if (g('Batch')) {
    const check = parseJoiningBatch(g('Batch'));
    if (!check.ok) return { ok: false, error: `Line ${line}: ${check.error}` };
  }
  if (g('Admission Year') && batchReconciled.batchYear == null) {
    return { ok: false, error: `Line ${line}: Admission Year must be a 4-digit year` };
  }
  if (g('Graduation Year') && batchReconciled.graduationYear == null) {
    return { ok: false, error: `Line ${line}: Graduation Year must be a 4-digit year` };
  }
  if (
    batchReconciled.batchYear &&
    batchReconciled.graduationYear &&
    batchReconciled.graduationYear < batchReconciled.batchYear
  ) {
    return { ok: false, error: `Line ${line}: Graduation Year must be on or after Admission Year` };
  }

  const remarks = g('Remarks');

  return {
    ok: true,
    student: {
      academicYear: academicYear || null,
      semester: semester || null,
      batch:
        batchReconciled.joiningAcademicYear ||
        batchReconciled.batchLabel ||
        (g('Admission Year') && batchReconciled.batchYear != null ? String(batchReconciled.batchYear) : null),
      joiningAcademicYear:
        batchReconciled.joiningAcademicYear ||
        (g('Admission Year') && batchReconciled.batchYear != null ? String(batchReconciled.batchYear) : null),
      batchYear: batchReconciled.batchYear,
      graduationYear: batchReconciled.graduationYear,
      name,
      roll,
      email,
      dept: dept || null,
      specialization: specialization || null,
      gender,
      disabilityStatus: disabilityStatus || null,
      diversityCategory: diversityCategory || null,
      skills,
      cgpa,
      jobStatus,
      internshipStatus,
      verified,
      photo: photo || null,
      importRemarks: remarks,
    },
  };
}
