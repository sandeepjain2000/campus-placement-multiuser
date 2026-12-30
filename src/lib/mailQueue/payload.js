import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes } from 'crypto';

/** Queued messages can hold links and starting passwords, so they are stored encrypted. */
function key(purpose) {
  const secret = String(process.env.NEXTAUTH_SECRET || '');
  if (!secret) throw new Error('NEXTAUTH_SECRET is required to queue email');
  return Buffer.from(hkdfSync('sha256', secret, 'placementhub-mail-queue', purpose, 32));
}

export function canStorePayload() {
  return Boolean(process.env.NEXTAUTH_SECRET);
}

export function sealPayload(value) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key('payload'), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), body.toString('base64')].join('.');
}

export function openPayload(sealed) {
  const [v, iv, tag, body] = String(sealed || '').split('.');
  if (v !== 'v1' || !body) throw new Error('Unreadable queued email');
  const d = createDecipheriv('aes-256-gcm', key('payload'), Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(body, 'base64')), d.final()]).toString('utf8'));
}

/** Keyed fingerprint, so stored comparisons reveal nothing about the value. */
export function fingerprint(value) {
  return createHmac('sha256', key('fingerprint')).update(String(value ?? '')).digest('hex');
}

export function sha256(value) {
  return createHash('sha256').update(String(value ?? '')).digest('hex');
}
