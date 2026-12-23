/**
 * Browser-side request helpers for applying and for saving or discarding application drafts.
 * They only build requests; every rule (visibility, eligibility, withdrawal) is enforced by the
 * server routes. Submitting a resumed draft uses the same apply endpoints as a normal submit.
 */

async function readJson(res) {
  return res.json().catch(() => ({}));
}

function result(res, json, fallback) {
  if (res.ok && json?.error == null) return { ok: true, status: res.status, data: json };
  return { ok: false, status: res.status, error: json?.error || fallback, data: json };
}

/** @param {{ driveId?: string, jobId?: string, cvId?: string | null, locationPreference?: string }} body */
export async function saveApplicationDraft(body, fetchFn = fetch) {
  try {
    const res = await fetchFn('/api/student/application-drafts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return result(res, await readJson(res), 'Could not save draft.');
  } catch {
    return { ok: false, status: 0, error: 'Network error. Your draft was not saved.' };
  }
}

export async function discardApplicationDraft(id, fetchFn = fetch) {
  try {
    const res = await fetchFn(`/api/student/application-drafts/${encodeURIComponent(id)}`, { method: 'DELETE' });
    return result(res, await readJson(res), 'Could not discard draft.');
  } catch {
    return { ok: false, status: 0, error: 'Network error. The draft was not discarded.' };
  }
}

/** Same request the drives page sends today. */
export async function submitDriveApplication({ driveId, cvId, locationPreference }, fetchFn = fetch) {
  const body = { drive_id: driveId, location_preference: locationPreference || '' };
  if (cvId) body.cvId = cvId;
  try {
    const res = await fetchFn('/api/student/applications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await readJson(res);
    if (res.ok || json?.success) return { ok: true, status: res.status, data: json };
    return { ok: false, status: res.status, error: json?.error || 'Could not record application. Try again.', data: json };
  } catch {
    return { ok: false, status: 0, error: 'Network error' };
  }
}

/** Same request useProgramApplicationWithCv sends today. */
export async function submitProgramApplication({ jobId, cvId }, fetchFn = fetch) {
  const body = { jobId };
  if (cvId) body.cvId = cvId;
  try {
    const res = await fetchFn('/api/student/program-applications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return result(res, await readJson(res), 'Could not apply');
  } catch {
    return { ok: false, status: 0, error: 'Network error' };
  }
}
