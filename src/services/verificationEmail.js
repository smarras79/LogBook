// Sends the "confirm your email" message.
//
// Preferred: the server function, which sends a formatted email with a button
// whose link opens this site directly. If that function is not deployed or its
// mail account is not set up, Firebase's own plain confirmation email is used.

import { sendEmailVerification } from 'firebase/auth';
import { app } from '../config/firebase';

export const siteUrl = () => new URL(import.meta.env.BASE_URL, window.location.origin).href;

// Errors that mean "the function cannot send" (as opposed to "it refused").
const USE_FALLBACK = new Set(['functions/not-found', 'functions/unavailable', 'functions/internal', 'functions/unimplemented', 'functions/deadline-exceeded']);

const sendThroughServer = async () => {
  const { getFunctions, httpsCallable, connectFunctionsEmulator } = await import('firebase/functions');
  const functions = getFunctions(app, 'us-central1');
  if (import.meta.env.VITE_USE_EMULATORS === '1') connectFunctionsEmulator(functions, '127.0.0.1', 5001);
  await httpsCallable(functions, 'sendVerificationEmail', { timeout: 30000 })({ site: siteUrl() });
};

/**
 * @param {import('firebase/auth').User} user the signed-in, not yet confirmed user
 * @returns {Promise<{via: 'server'|'firebase'}>}
 */
export const sendConfirmationEmail = async (user) => {
  try {
    await sendThroughServer();
    return { via: 'server' };
  } catch (e) {
    if (!USE_FALLBACK.has(e && e.code)) throw e;
  }
  await sendEmailVerification(user, { url: siteUrl() });
  return { via: 'firebase' };
};
