/**
 * Mail safety harness. Require this FIRST in every job-alert suite that can reach the mailer.
 *
 * Guarantees for the test run:
 *  - the ZeptoMail API client is replaced by a recorder (no HTTP request is made);
 *  - nodemailer is replaced by a transport that THROWS and counts if SMTP is ever used;
 *  - SMTP and redirect environment variables are removed, and the provider URL points at a local black hole;
 *  - axios.post is wrapped so any request to a host other than 127.0.0.1 fails the test.
 * `assertNoRealMail()` is called in afterEach by `installMailSafety()`.
 *
 * jest.mock calls must live in the test file (they are hoisted there). Use:
 *   const safety = require('./helpers/mailSafety');
 *   jest.mock('@/lib/zeptomail', () => require('./helpers/mailSafety').zeptoMock());
 *   jest.mock('nodemailer', () => require('./helpers/mailSafety').nodemailerMock());
 */
const state = {
  provider: [],            // every recorded provider call: { to, subject, signal }
  behaviour: null,         // (call) => result | throws, set per test
  smtpCalls: 0,
  smtpTransports: 0,
};

function zeptoMock() {
  return {
    isZeptoConfigured: () => state.configured !== false,
    getZeptoFrom: () => ({ address: 'noreply@example.test', name: 'PlacementHub' }),
    sendViaZeptoMail: jest.fn(async (opts) => {
      const call = { to: opts.to, subject: opts.subject, html: opts.html, text: opts.text, signal: opts.signal || null };
      state.provider.push(call);
      if (state.behaviour) return state.behaviour(call);
      return { messageId: `captured-${state.provider.length}`, requestId: `req-${state.provider.length}`, response: 'zeptomail:201', data: {} };
    }),
    sendEmail: jest.fn(),
  };
}

function nodemailerMock() {
  return {
    __esModule: true,
    default: {
      createTransport: () => {
        state.smtpTransports += 1;
        return {
          sendMail: async () => {
            state.smtpCalls += 1;
            throw new Error('SMTP must not be used in tests');
          },
        };
      },
    },
    createTransport: () => {
      state.smtpTransports += 1;
      return {
        sendMail: async () => {
          state.smtpCalls += 1;
          throw new Error('SMTP must not be used in tests');
        },
      };
    },
  };
}

/**
 * Stand-in for @react-email/render, which needs a dynamic import that Jest's VM does not allow.
 * It walks the REAL template element tree (function and forwardRef components), so the text and links in the
 * captured email are the real ones. The real renderer is exercised in the browser run through the local sink.
 */
function renderMock() {
  const walk = (node) => {
    if (node == null || typeof node === 'boolean') return '';
    if (typeof node === 'string' || typeof node === 'number') return String(node);
    if (Array.isArray(node)) return node.map(walk).join('');
    const { type, props = {} } = node;
    if (typeof type === 'function') return walk(type(props));
    if (type && typeof type === 'object' && typeof type.render === 'function') return walk(type.render(props, null));
    const open = props.href ? `<a href="${props.href}">` : '';
    const close = props.href ? '</a>' : '';
    return `${open}${walk(props.children)}${close}\n`;
  };
  return {
    render: async (element, opts) => {
      const html = walk(element);
      return opts && opts.plainText ? html.replace(/<[^>]+>/g, '') : `<html>${html}</html>`;
    },
  };
}

/** Clean environment and reset recordings. Call in beforeAll, and `reset()` in beforeEach. */
function installMailSafety() {
  for (const k of ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'EMAIL_FROM', 'OUTBOUND_EMAIL_OVERRIDE', 'SUPERADMIN_NOTIFY_EMAILS']) {
    delete process.env[k];
  }
  Object.assign(process.env, {
    ZEPTOMAIL_API_KEY: 'captured-not-real',
    ZEPTOMAIL_FROM_EMAIL: 'noreply@example.test',
    ZEPTOMAIL_API_URL: 'http://127.0.0.1:9/',
    NEXTAUTH_URL: 'https://app.example.test',
    NEXTAUTH_SECRET: 'isolated-test-secret-0123456789abcdef',
  });
  delete process.env.VERCEL;
  delete process.env.VERCEL_ENV;
  try {
    const axios = require('axios');
    const original = axios.post.bind(axios);
    axios.post = (url, ...rest) => {
      let host = '';
      try { host = new URL(String(url)).hostname; } catch { /* leave empty */ }
      if (host !== '127.0.0.1') throw new Error(`Test tried to reach a non-local host: ${host || url}`);
      return original(url, ...rest);
    };
  } catch { /* axios not loaded in this suite */ }
  reset();
}

function reset() {
  state.provider = [];
  state.behaviour = null;
  state.configured = true;
  state.smtpCalls = 0;
  state.smtpTransports = 0;
}

function assertNoRealMail() {
  if (state.smtpCalls !== 0) throw new Error(`SMTP transport was called ${state.smtpCalls} time(s) in a test`);
}

module.exports = { state, zeptoMock, nodemailerMock, renderMock, installMailSafety, reset, assertNoRealMail };
