/**
 * Production-safe student CV URLs.
 * Vercel may omit App Router routes whose path contains `cvs/` — use these paths in UI code.
 * Legacy `/api/student/cvs/*` URLs are rewritten in next.config.mjs for older clients.
 */

export const STUDENT_CV_LIST_PATH = '/api/student/cv-list';
export const STUDENT_MY_CVS_PATH = '/dashboard/student/my-cvs';

export async function fetchStudentCvList(query = '') {
  const suffix = query ? (query.startsWith('?') ? query : `?${query}`) : '';
  let res = await fetch(`${STUDENT_CV_LIST_PATH}${suffix}`);
  if (res.status === 404) {
    res = await fetch(`/api/student/cvs${suffix}`);
  }
  return res;
}

export function studentCvItemUrl(id) {
  return `/api/student/cv-item/${encodeURIComponent(id)}`;
}

export function studentCvViewUrl(id) {
  return `/api/student/cv-view/${encodeURIComponent(id)}`;
}

export function studentCvDownloadUrl(id) {
  return `${studentCvViewUrl(id)}?download=1`;
}

export function collegeStudentCvViewUrl(studentId, cvId) {
  return `/api/college/students/${encodeURIComponent(studentId)}/student-cv-view/${encodeURIComponent(cvId)}`;
}

export function collegeStudentCvDownloadUrl(studentId, cvId) {
  return `${collegeStudentCvViewUrl(studentId, cvId)}?download=1`;
}

export function appendCvDownloadParam(url) {
  if (!url) return '';
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}download=1`;
}

export async function postStudentCvUpload(formData) {
  let res = await fetch('/api/student/cv-upload', { method: 'POST', body: formData });
  if (res.status === 404) {
    res = await fetch('/api/student/cvs/upload', { method: 'POST', body: formData });
  }
  return res;
}

export function studentCvReplaceUrl(id) {
  return `/api/student/cv-replace/${encodeURIComponent(id)}`;
}

/** Replace the file of an active CV (same label and default; old file kept for past applications). */
export async function postStudentCvReplace(id, file) {
  const fd = new FormData();
  fd.append('file', file);
  return fetch(studentCvReplaceUrl(id), { method: 'POST', body: fd });
}

export async function patchStudentCv(id, body) {
  let res = await fetch(studentCvItemUrl(id), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (res.status === 404) {
    res = await fetch(`/api/student/cvs/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }
  return res;
}

// ---- AI Resume Strength Review (paths avoid the `cvs/` segment on purpose) ----

export const STUDENT_CV_REVIEW_CONFIG_PATH = '/api/student/cv-review/config';

export function studentCvReviewUrl(id) {
  return `/api/student/cv-review/${encodeURIComponent(id)}`;
}

const REVIEW_CONFIG_OFF = Object.freeze({ enabled: false, aiAvailable: false, noticeVersion: null, approvedNoticeVersions: [] });

/** Feature switches for the review button (public version ids only). Any failure means "not available". */
export async function fetchCvReviewConfig() {
  try {
    const res = await fetch(STUDENT_CV_REVIEW_CONFIG_PATH, { cache: 'no-store' });
    if (!res.ok) return { ...REVIEW_CONFIG_OFF };
    const json = await res.json();
    return {
      enabled: json?.enabled === true,
      aiAvailable: json?.aiAvailable === true,
      noticeVersion: typeof json?.noticeVersion === 'string' ? json.noticeVersion : null,
      approvedNoticeVersions: Array.isArray(json?.approvedNoticeVersions)
        ? json.approvedNoticeVersions.filter((v) => typeof v === 'string')
        : [],
    };
  } catch {
    return { ...REVIEW_CONFIG_OFF };
  }
}

/** The latest stored review of one CV (`review: null` when there is none). Read only. */
export async function getStoredCvReview(id, { signal } = {}) {
  return fetch(studentCvReviewUrl(id), { method: 'GET', cache: 'no-store', signal });
}

/** @param {{ stage: 'local' | 'ai', noticeVersion?: string | null }} body */
export async function postStudentCvReview(id, body, { signal } = {}) {
  return fetch(studentCvReviewUrl(id), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
    signal,
  });
}
