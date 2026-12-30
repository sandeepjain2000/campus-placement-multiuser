const { mailPolicy, backoffMinutes, classifySendError, describeSendError } = require('../policy');
const { queuedEmailNotice } = require('../notice');
const { sealPayload, openPayload } = require('../payload');

describe('email queue policy', () => {
  it('orders critical emails before notifications', () => {
    const order = ['password_reset', 'email_verification', 'registration_approved', 'student_formal_offer', 'feedback_reply', 'registration_received'];
    const p = order.map((c) => mailPolicy(c).priority);
    expect(p).toEqual([...p].sort((a, b) => a - b));
    for (const c of ['college_enrollment_key', 'student_welcome']) expect(mailPolicy(c)).toMatchObject({ queueable: true, queueOnFailure: true });
  });

  it('skips demo copies and emails their callers manage', () => {
    for (const c of ['password_reset_yop_copy', 'login_support', 'college_onboarding_setup:abc']) expect(mailPolicy(c).queueable).toBe(false);
  });

  it('classifies provider errors', () => {
    expect(classifySendError({ responseCode: 429 }, 'http')).toBe('transient');
    expect(classifySendError({ responseCode: 400 }, 'http')).toBe('permanent');
    expect(classifySendError({ responseCode: 502 }, 'http')).toBe('uncertain');
    expect(classifySendError({ code: 'ECONNABORTED' }, 'http')).toBe('uncertain');
    expect(classifySendError({ code: 'ECONNREFUSED' }, 'http')).toBe('transient');
    expect(classifySendError({ code: 'ESOCKET', message: 'connect ECONNREFUSED 1.2.3.4:465' }, 'smtp')).toBe('transient');
    expect(classifySendError({ code: 'EMESSAGE', responseCode: 451 }, 'smtp')).toBe('transient');
    expect(classifySendError({ code: 'EENVELOPE', responseCode: 550 }, 'smtp')).toBe('permanent');
    expect(classifySendError({ code: 'ETIMEDOUT', message: 'Timeout' }, 'smtp')).toBe('uncertain');
  });

  it('backs off and hides provider names', () => {
    expect(backoffMinutes(2)).toBeGreaterThan(backoffMinutes(1));
    expect(backoffMinutes(99)).toBe(backoffMinutes(5));
    expect(describeSendError(new Error('ZeptoMail HTTP 429'))).toBe('email provider HTTP 429');
  });

  it('describes queued emails', () => {
    expect(queuedEmailNotice([{ sent: true }, undefined])).toBe('');
    expect(queuedEmailNotice([{ queued: true, reason: 'daily_limit_reached' }, { queued: true }])).toMatch(/limit.*2 emails are queued/);
  });

  it('encrypts stored content and rejects tampering', () => {
    const prev = process.env.NEXTAUTH_SECRET;
    process.env.NEXTAUTH_SECRET = 'unit-test-secret';
    const sealed = sealPayload({ text: 'secret-link' });
    expect(Buffer.from(sealed.split('.')[3], 'base64').toString()).not.toContain('secret-link');
    expect(openPayload(sealed)).toEqual({ text: 'secret-link' });
    process.env.NEXTAUTH_SECRET = 'other';
    expect(() => openPayload(sealed)).toThrow();
    if (prev === undefined) delete process.env.NEXTAUTH_SECRET; else process.env.NEXTAUTH_SECRET = prev;
  });
});
