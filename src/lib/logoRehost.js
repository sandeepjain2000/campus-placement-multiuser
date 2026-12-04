/**
 * Server-only: turn a pasted logo link into a copy in our own S3 bucket, so the browser
 * only ever loads logos from our storage (keeps CSP img-src strict).
 *
 * - Same value as already saved → nothing fetched, nothing stored.
 * - Site path (/…) or a URL already in our bucket → kept as is.
 * - Any other https link → downloaded safely (remoteImageFetch) and stored under
 *   {keyPrefix}/linked/{uuid}.{ext}.
 * - When the saved logo was one of our copies under {keyPrefix}/linked/ and it is replaced,
 *   that copy is deleted after the database update succeeds (one copy per account).
 */
import { fetchRemoteImage, RemoteImageError } from '@/lib/remoteImageFetch';
import { ownBucketKeyFromUrl, uploadLinkedLogoBuffer, deleteS3Object } from '@/lib/s3';

export { RemoteImageError };

const noop = async () => {};

/** Key of a re-hosted copy that belongs to this prefix, else null (uploads are never touched). */
export function linkedLogoKey(url, keyPrefix, keyFromUrl = ownBucketKeyFromUrl) {
  const key = keyFromUrl(url);
  if (!key || !keyPrefix) return null;
  return key.startsWith(`${keyPrefix}/linked/`) ? key : null;
}

/**
 * @param {{
 *   incoming: string,
 *   current: string | null | undefined,
 *   keyPrefix: string,
 *   deps?: { fetchImage?: Function, upload?: Function, remove?: Function, keyFromUrl?: Function },
 * }} args
 * @returns {Promise<{ logoUrl: string, rehosted: boolean, afterSave: () => Promise<void>, discard: () => Promise<void> }>}
 *   Throws RemoteImageError (safe message) when a link cannot be used.
 */
export async function prepareLogoForSave({ incoming, current, keyPrefix, deps = {} }) {
  const fetchImage = deps.fetchImage ?? fetchRemoteImage;
  const upload = deps.upload ?? uploadLinkedLogoBuffer;
  const remove = deps.remove ?? deleteS3Object;
  const keyFromUrl = deps.keyFromUrl ?? ownBucketKeyFromUrl;

  const next = String(incoming || '').trim();
  const prev = String(current || '').trim();

  if (next === prev) return { logoUrl: next, rehosted: false, afterSave: noop, discard: noop };

  let logoUrl = next;
  let rehosted = false;
  if (next && !next.startsWith('/') && !keyFromUrl(next)) {
    const image = await fetchImage(next);
    const stored = await upload({
      keyPrefix,
      body: image.body,
      contentType: image.contentType,
      extension: image.extension,
    });
    logoUrl = stored.fileUrl;
    rehosted = true;
  }

  const staleKey = linkedLogoKey(prev, keyPrefix, keyFromUrl);
  const afterSave = staleKey && staleKey !== keyFromUrl(logoUrl)
    ? async () => {
        try {
          await remove(staleKey);
        } catch (e) {
          // Never fail a save over cleanup; the old copy just stays.
          console.error('[logoRehost] could not delete replaced logo copy', e?.name || e?.message);
        }
      }
    : noop;

  // If the database update fails, drop the copy we just stored so nothing is orphaned.
  const discard = rehosted
    ? async () => {
        try {
          await remove(keyFromUrl(logoUrl));
        } catch (e) {
          console.error('[logoRehost] could not delete unused logo copy', e?.name || e?.message);
        }
      }
    : noop;

  return { logoUrl, rehosted, afterSave, discard };
}

/** For the upload-button routes: after a new upload is saved, drop the old linked copy. */
export async function deleteReplacedLinkedLogo(previousUrl, newUrl, keyPrefix) {
  const staleKey = linkedLogoKey(previousUrl, keyPrefix);
  if (!staleKey || staleKey === ownBucketKeyFromUrl(newUrl)) return;
  try {
    await deleteS3Object(staleKey);
  } catch (e) {
    console.error('[logoRehost] could not delete replaced logo copy', e?.name || e?.message);
  }
}
