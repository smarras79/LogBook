// Admin-only operations used by the admin dashboard.

import { doc, deleteDoc } from 'firebase/firestore';
import { app, db } from '../config/firebase';
import { registryKey } from '../utils/flights';

// Errors that mean "the server function is not there / not reachable" rather
// than "the server refused": only then is the browser-side clean-up used.
const SERVER_MISSING = new Set(['functions/not-found', 'functions/unavailable', 'functions/internal', 'functions/deadline-exceeded', 'functions/unimplemented']);

const callDeleteFunction = async (uid) => {
  const { getFunctions, httpsCallable, connectFunctionsEmulator } = await import('firebase/functions');
  const functions = getFunctions(app, 'us-central1');
  if (import.meta.env.VITE_USE_EMULATORS === '1') connectFunctionsEmulator(functions, '127.0.0.1', 5001);
  const result = await httpsCallable(functions, 'deleteUserAccount', { timeout: 30000 })({ uid });
  return result.data || {};
};

// What the browser itself may delete as admin (see firestore.rules): the
// logbook, the leaderboard entry and the passenger-finder entries. It cannot
// delete the sign-in account or the user's chats.
const deleteInBrowser = async (user) => {
  const keys = [...new Set((user.flights || []).map(registryKey).filter(Boolean))];
  let registryEntries = 0;
  for (const key of keys) {
    try { await deleteDoc(doc(db, 'flightRegistry', key, 'passengers', user.uid)); registryEntries += 1; } catch (_) { /* best effort */ }
  }
  try { await deleteDoc(doc(db, 'publicStats', user.uid)); } catch (_) { /* may not exist */ }
  await deleteDoc(doc(db, 'users', user.uid));
  return { accountDeleted: false, logbookDeleted: true, registryEntries, chats: 0 };
};

/**
 * Deletes a user: everything (including the sign-in account) through the
 * server function when it is deployed, otherwise the data the browser can reach.
 * @param {{uid: string, flights?: Array}} user
 * @returns {Promise<{accountDeleted: boolean, viaServer: boolean, registryEntries: number, chats: number}>}
 */
export const deleteUserEverywhere = async (user) => {
  try {
    return { ...(await callDeleteFunction(user.uid)), viaServer: true };
  } catch (e) {
    if (!SERVER_MISSING.has(e && e.code)) throw e;
    return { ...(await deleteInBrowser(user)), viaServer: false };
  }
};
