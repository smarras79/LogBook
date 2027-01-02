// Sends the "confirm your email" message.
//
// Preferred: the server function, which sends a formatted email with a button
// whose link opens this site directly. If that function is not deployed or its
// mail account is not set up, Firebase's own plain confirmation email is used.

import { sendEmailVerification } from 'firebase/auth';
import { app } from '../config/firebase';

export const siteUrl = () => new URL(import.meta.env.BASE_URL, window.location.origin).href;

// The server's two deliberate refusals; after these no second email is sent.
// Anything else (function missing, mail account not set up, mail server
// trouble, …) falls back to Firebase's own email, so that a new user is never
// left without a confirmation message.
const SERVER_REFUSED = new Set(['functions/resource-exhausted', 'functions/failed-precondition']);

const callServer = async (name, data) => {
  const { getFunctions, httpsCallable, connectFunctionsEmulator } = await import('firebase/functions');
  const functions = getFunctions(app, 'us-central1');
  if (import.meta.env.VITE_USE_EMULATORS === '1') connectFunctionsEmulator(functions, '127.0.0.1', 5001);
  return httpsCallable(functions, name, { timeout: 30000 })(data);
};

const sendThroughServer = () => callServer('sendVerificationEmail', { site: siteUrl() });

/** Confirms the address from the code in the emailed button ("?confirm=…"). */
export const confirmEmailCode = async (code) => { await callServer('confirmEmail', { code }); };

/**
 * @param {import('firebase/auth').User} user the signed-in, not yet confirmed user
 * @returns {Promise<{via: 'server'|'firebase'}>}
 */
export const sendConfirmationEmail = async (user) => {
  try {
    await sendThroughServer();
    return { via: 'server' };
  } catch (e) {
    if (SERVER_REFUSED.has(e && e.code)) throw e;
    console.error('Confirmation email: server function unavailable, using Firebase\'s email:', (e && e.code) || 'error');
  }
  try {
    await sendEmailVerification(user, { url: siteUrl() });
  } catch (e) {
    // Firebase refuses a "continue" address it does not know (a domain missing
    // from Authentication → Settings → Authorized domains): send without it.
    if (!/continue-uri|invalid-continue|unauthorized-domain/.test((e && e.code) || '')) throw e;
    await sendEmailVerification(user);
  }
  // (a refusal for asking too often, auth/too-many-requests, is passed on:
  // the page then asks the user to wait)
  return { via: 'firebase' };
};
