/**
 * Save a filled CSV Photo URL as the student's profile photo.
 * External https images are copied into students/<userId>/avatar/ so the browser
 * only loads photos from our storage.
 */
import { fetchRemoteImage } from '@/lib/remoteImageFetch';
import { isS3Configured, ownBucketKeyFromUrl, uploadStudentAvatarBuffer } from '@/lib/s3';
import { validateStudentAvatarBuffer } from '@/lib/studentAvatarUpload';
import { storedStudentPhotoUrl } from '@/lib/collegeStudentsCsv';

const PHOTO_ERROR = 'Photo URL must be an https:// link to a PNG, JPEG, WebP or GIF image of 2 MB or less';

/**
 * @param {{ incoming: string, userId: string, current?: string | null }} args
 * @returns {Promise<string>} avatar_url to store
 */
export async function prepareImportedStudentPhoto({ incoming, userId, current }, deps = {}) {
  const fetchImage = deps.fetchImage || fetchRemoteImage;
  const upload = deps.upload || uploadStudentAvatarBuffer;
  const keyFromUrl = deps.keyFromUrl || ownBucketKeyFromUrl;
  const configured = deps.isConfigured || isS3Configured;
  const validate = deps.validate || validateStudentAvatarBuffer;

  const stored = storedStudentPhotoUrl(incoming);
  const previous = storedStudentPhotoUrl(current);
  if (!stored) return previous;
  if (stored === previous) return previous;

  const ownKey = keyFromUrl(stored);
  if (ownKey) {
    const prefix = `students/${userId}/avatar/`;
    if (!ownKey.startsWith(prefix)) {
      throw new Error('Photo URL must be a photo for this student');
    }
    return stored;
  }

  if (!/^https:\/\//i.test(stored)) {
    throw new Error(PHOTO_ERROR);
  }
  if (!configured()) {
    throw new Error('Photo URL cannot be saved because photo storage is not available');
  }

  let image;
  try {
    image = await fetchImage(stored);
  } catch {
    throw new Error(PHOTO_ERROR);
  }
  const checked = validate(image.body, image.contentType);
  if (!checked.ok) throw new Error(PHOTO_ERROR);

  const extension = image.extension || 'jpg';
  const uploaded = await upload({
    userId,
    fileName: `photo.${extension}`,
    contentType: checked.contentType || image.contentType,
    body: image.body,
  });
  return uploaded.fileUrl;
}
