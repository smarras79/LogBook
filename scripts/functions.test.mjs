// Tests the admin-only "delete user" Cloud Function against the emulators.
//
//   npx firebase emulators:exec --only auth,firestore,functions --project demo-logbook "node scripts/functions.test.mjs"
//
// (functions/ needs its dependencies first: cd functions && npm install)
import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, doc, setDoc, updateDoc, arrayUnion } from 'firebase/firestore';
import { getFunctions, connectFunctionsEmulator, httpsCallable } from 'firebase/functions';

const PROJECT = 'demo-logbook';
const app = initializeApp({ apiKey: 'fake', projectId: PROJECT });
const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
const db = getFirestore(app); connectFirestoreEmulator(db, '127.0.0.1', 8085);
const functions = getFunctions(app, 'us-central1'); connectFunctionsEmulator(functions, '127.0.0.1', 5001);
const deleteUser = httpsCallable(functions, 'deleteUserAccount');

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => { if (cond) pass++; else { fail++; console.log('FAIL', name, detail); } };
const refused = async (name, promise, code) => {
  try { await promise; ok(name, false, 'was allowed'); } catch (e) { ok(name, e.code === `functions/${code}`, e.code); }
};

// emulator-only admin access, used to prepare accounts and to look at the result
const OWNER = { Authorization: 'Bearer owner', 'content-type': 'application/json' };
const verifyEmail = (uid) => fetch(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:update`,
  { method: 'POST', headers: OWNER, body: JSON.stringify({ localId: uid, emailVerified: true }) });
const exists = async (path) => (await fetch(`http://127.0.0.1:8085/v1/projects/${PROJECT}/databases/(default)/documents/${path}`, { headers: OWNER })).status === 200;
const accountExists = async (uid) => {
  const r = await (await fetch(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:lookup`,
    { method: 'POST', headers: OWNER, body: JSON.stringify({ localId: [uid] }) })).json();
  return (r.users || []).length === 1;
};

const PW = 'correct-horse-9';
const login = async (email) => (await signInWithEmailAndPassword(auth, email, PW)).user;
const register = async (email, extra = {}) => {
  const { user } = await createUserWithEmailAndPassword(auth, email, PW);
  await verifyEmail(user.uid);
  await login(email); // fresh sign-in so the token says "verified"
  await setDoc(doc(db, 'users', user.uid), { flights: [], email, nickname: '', contestOptIn: false, flightMatchingOptIn: false, isAdmin: false, blocked: false, ...extra });
  return user.uid;
};

const FLIGHT = { id: '1', flightNumber: 'LH 325', date: '2026-12-27', origin: 'VCE', destination: 'FRA' };
const KEY = 'LH325_2026-12-27';

const admin = await register('simone.marras@gmail.com');
const bob = await register('bob@example.com', { flightMatchingOptIn: true });
const mallory = await register('mallory@example.com');
const alice = await register('alice@example.com', { flights: [FLIGHT, { id: '2', origin: 'FRA', destination: 'YUL', date: '2026-12-28' }], flightMatchingOptIn: true });

// alice is still signed in: leaderboard entry, passenger-finder entry, a chat with bob
await setDoc(doc(db, 'publicStats', alice), { displayName: 'Alice', totalMiles: 10, totalFlights: 2, uniqueCountries: 2, uniqueAirports: 3, totalCO2: 5, updatedAt: 'now' });
await setDoc(doc(db, 'flightRegistry', KEY, 'passengers', alice), { uid: alice, nickname: 'Alice', addedAt: 'now' });
// …and an entry for a flight she has since removed from her logbook
await setDoc(doc(db, 'flightRegistry', 'AZ610_2025-05-05', 'passengers', alice), { uid: alice, nickname: 'Alice', addedAt: 'then' });
const chatId = [alice, bob].sort().join('_');
await setDoc(doc(db, 'chats', chatId), { participants: [alice, bob], messages: [] });
await updateDoc(doc(db, 'chats', chatId), { messages: arrayUnion({ from: alice, nickname: 'Alice', text: 'hello', ts: 'now' }) });
await login('bob@example.com');
await setDoc(doc(db, 'flightRegistry', KEY, 'passengers', bob), { uid: bob, nickname: 'Bob', addedAt: 'now' });
ok('test data is in place', (await exists(`users/${alice}`)) && (await exists(`publicStats/${alice}`)) && (await exists(`flightRegistry/${KEY}/passengers/${alice}`)) && (await exists(`chats/${chatId}`)));

// who may call it
await signOut(auth);
await refused('signed-out callers are refused', deleteUser({ uid: alice }), 'unauthenticated');
await login('mallory@example.com');
await refused('ordinary users are refused', deleteUser({ uid: alice }), 'permission-denied');
await refused('ordinary users cannot delete themselves this way either', deleteUser({ uid: mallory }), 'permission-denied');
ok('a refused call deletes nothing', (await exists(`users/${alice}`)) && (await accountExists(alice)));

await login('simone.marras@gmail.com');
await refused('a missing user id is refused', deleteUser({}), 'invalid-argument');
await refused('a malformed user id is refused', deleteUser({ uid: '../users/x' }), 'invalid-argument');
await refused('the admin cannot delete their own account', deleteUser({ uid: admin }), 'failed-precondition');

// the real thing
const result = (await deleteUser({ uid: alice })).data;
ok('reports what it removed', result.accountDeleted === true && result.logbookDeleted === true && result.registryEntries === 2 && result.chats === 1, JSON.stringify(result));
ok('logbook is gone', !(await exists(`users/${alice}`)));
ok('leaderboard entry is gone', !(await exists(`publicStats/${alice}`)));
ok('passenger-finder entry is gone', !(await exists(`flightRegistry/${KEY}/passengers/${alice}`)));
ok('the entry of a flight no longer in the logbook is gone too', !(await exists(`flightRegistry/AZ610_2025-05-05/passengers/${alice}`)));
ok('their chats are gone', !(await exists(`chats/${chatId}`)));
ok('sign-in account is gone', !(await accountExists(alice)));
ok('other users are untouched', (await exists(`users/${bob}`)) && (await exists(`flightRegistry/${KEY}/passengers/${bob}`)) && (await accountExists(bob)) && (await exists(`users/${mallory}`)));
let canStillLogIn = true;
try { await signInWithEmailAndPassword(auth, 'alice@example.com', PW); } catch { canStillLogIn = false; }
ok('the deleted user can no longer sign in', !canStillLogIn);

await login('simone.marras@gmail.com');
const again = (await deleteUser({ uid: alice })).data;
ok('deleting an already-deleted user is harmless', again.accountDeleted === false && again.logbookDeleted === false, JSON.stringify(again));

// an admin appointed by the primary admin can delete; the primary admin is protected
await updateDoc(doc(db, 'users', bob), { isAdmin: true });
await login('bob@example.com');
await refused('an appointed admin cannot delete the primary admin', deleteUser({ uid: admin }), 'failed-precondition');
const byBob = (await deleteUser({ uid: mallory })).data;
ok('an appointed admin can delete a user', byBob.accountDeleted === true && !(await accountExists(mallory)) && !(await exists(`users/${mallory}`)));
ok('the primary admin is still there', (await accountExists(admin)) && (await exists(`users/${admin}`)));

// only the site owner can remove an admin; a blocked admin has no powers
const carl = await register('carl@example.com');
const dora = await register('dora@example.com');
await login('simone.marras@gmail.com');
await updateDoc(doc(db, 'users', carl), { isAdmin: true });
await login('bob@example.com');
await refused('an appointed admin cannot delete another admin', deleteUser({ uid: carl }), 'permission-denied');
ok('…and nothing was removed', (await accountExists(carl)) && (await exists(`users/${carl}`)));
await login('simone.marras@gmail.com');
await updateDoc(doc(db, 'users', bob), { blocked: true });
await login('bob@example.com');
await refused('a blocked admin is refused', deleteUser({ uid: dora }), 'permission-denied');
ok('…and nothing was removed', (await accountExists(dora)) && (await exists(`users/${dora}`)));
await login('simone.marras@gmail.com');
const byOwner = (await deleteUser({ uid: carl })).data;
ok('the site owner can delete an admin', byOwner.accountDeleted === true && !(await accountExists(carl)));

await signOut(auth);
console.log(`functions: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
