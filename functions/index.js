// LogBook server-side functions.
//
// The website runs entirely in the browser, and a browser can only delete the
// account of the person who is signed in. Removing someone else's sign-in
// account needs Firebase's admin access, which must never be shipped to a
// public site — so that one operation lives here, behind an admin check.

const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');

initializeApp();

const PRIMARY_ADMIN_EMAIL = 'simone.marras@gmail.com';

// Same key the website uses for the passenger finder (src/utils/flights.js).
const registryKey = (flight) =>
  (flight && flight.flightNumber && flight.date
    ? `${flight.flightNumber}_${flight.date}`.toUpperCase().replace(/[^A-Z0-9_-]/g, '')
    : '');

// Mirrors isAdminUser() in firestore.rules: the designated admin with a
// Google-verified address, or a user an admin flagged as admin.
const callerIsAdmin = async (db, auth) => {
  if (!auth || !auth.uid) return false;
  const token = auth.token || {};
  if (token.email === PRIMARY_ADMIN_EMAIL && token.email_verified === true) return true;
  const snap = await db.doc(`users/${auth.uid}`).get();
  return snap.exists && snap.data().isAdmin === true;
};

const deleteInBatches = async (db, refs) => {
  for (let i = 0; i < refs.length; i += 400) {
    const batch = db.batch();
    refs.slice(i, i + 400).forEach(ref => batch.delete(ref));
    await batch.commit();
  }
};

/**
 * Deletes a user completely: logbook, leaderboard entry, passenger-finder
 * entries, private chats and the sign-in account.
 * Callable by admins only. Input: { uid }.
 */
exports.deleteUserAccount = onCall({ region: 'us-central1', maxInstances: 2 }, async (request) => {
  const db = getFirestore();
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  if (!(await callerIsAdmin(db, request.auth))) throw new HttpsError('permission-denied', 'Only an admin can delete users.');

  const uid = request.data && request.data.uid;
  if (typeof uid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) throw new HttpsError('invalid-argument', 'A user id is required.');
  if (uid === request.auth.uid) throw new HttpsError('failed-precondition', 'You cannot delete your own account here.');

  let authUser = null;
  try { authUser = await getAuth().getUser(uid); } catch (e) {
    if (e.code !== 'auth/user-not-found') throw new HttpsError('internal', 'Could not look up the account.');
  }
  if (authUser && authUser.email === PRIMARY_ADMIN_EMAIL && authUser.emailVerified) {
    throw new HttpsError('failed-precondition', 'The primary admin account cannot be deleted.');
  }

  const userRef = db.doc(`users/${uid}`);
  const userSnap = await userRef.get();
  const flights = userSnap.exists && Array.isArray(userSnap.data().flights) ? userSnap.data().flights : [];

  // Passenger-finder entries: one per flight, stored under the user's own id.
  const keys = [...new Set(flights.map(registryKey).filter(Boolean))];
  const registryRefs = keys.map(key => db.doc(`flightRegistry/${key}/passengers/${uid}`));

  // Private chats this user took part in (their messages go with them).
  const chats = await db.collection('chats').where('participants', 'array-contains', uid).get();

  await deleteInBatches(db, [...registryRefs, ...chats.docs.map(d => d.ref), db.doc(`publicStats/${uid}`), userRef]);

  let accountDeleted = false;
  if (authUser) {
    await getAuth().deleteUser(uid);
    accountDeleted = true;
  }

  return {
    accountDeleted,
    logbookDeleted: userSnap.exists,
    registryEntries: registryRefs.length,
    chats: chats.size,
  };
});
