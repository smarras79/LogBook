import { vi } from 'vitest';

let callable;
const firebaseMails = [];

vi.mock('../../config/firebase', () => ({ app: {} }));
let rejectContinueUrl = false;
vi.mock('firebase/auth', () => ({ sendEmailVerification: async (user, settings) => {
  if (settings && rejectContinueUrl) throw Object.assign(new Error('x'), { code: 'auth/unauthorized-continue-uri' });
  firebaseMails.push({ user, settings });
} }));
vi.mock('firebase/functions', () => ({
  getFunctions: () => ({}),
  connectFunctionsEmulator: () => {},
  httpsCallable: () => (data) => callable(data),
}));

import { sendConfirmationEmail, siteUrl } from '../verificationEmail';

const user = { uid: 'u1', email: 'someone@example.com' };
const fails = (code) => async () => { throw Object.assign(new Error(code), { code }); };

beforeEach(() => { firebaseMails.length = 0; rejectContinueUrl = false; });

describe('sendConfirmationEmail', () => {
  test('uses the server function and tells it which site the link should open', async () => {
    const calls = [];
    callable = async (data) => { calls.push(data); return { data: { sent: true } }; };
    expect(await sendConfirmationEmail(user)).toEqual({ via: 'server' });
    expect(calls).toEqual([{ site: siteUrl() }]);
    expect(firebaseMails).toHaveLength(0);
  });

  test.each(['functions/not-found', 'functions/unavailable', 'functions/internal', 'functions/permission-denied', 'functions/unauthenticated', undefined])('falls back to Firebase\'s own email on %s', async (code) => {
    callable = fails(code);
    expect(await sendConfirmationEmail(user)).toEqual({ via: 'firebase' });
    expect(firebaseMails).toEqual([{ user, settings: { url: siteUrl() } }]);
  });

  test.each(['functions/resource-exhausted', 'functions/failed-precondition'])('does not send a second email when the server refuses (%s)', async (code) => {
    callable = fails(code);
    await expect(sendConfirmationEmail(user)).rejects.toMatchObject({ code });
    expect(firebaseMails).toHaveLength(0);
  });

  test('still sends when Firebase does not accept the link back to the site', async () => {
    callable = fails('functions/not-found');
    rejectContinueUrl = true;
    expect(await sendConfirmationEmail(user)).toEqual({ via: 'firebase' });
    expect(firebaseMails).toEqual([{ user, settings: undefined }]);
  });
});
