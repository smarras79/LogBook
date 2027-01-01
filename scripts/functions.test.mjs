// Tests the admin-only "delete user" Cloud Function against the emulators.
//
//   npx firebase emulators:exec --only auth,firestore,functions --project demo-logbook "node scripts/functions.test.mjs"
//
// For the confirmation-email checks the emulator needs a mail account that points
// at the fake mail server started below:
//   functions/.secret.local:  SMTP_USER=sender@example.com  and  SMTP_PASS=test-password
//   functions/.env.local:     SMTP_HOST=127.0.0.1  and  SMTP_PORT=2525
//
// (functions/ needs its dependencies first: cd functions && npm install)
import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import net from 'net';
import { getFirestore, connectFirestoreEmulator, doc, getDoc, setDoc, updateDoc, arrayUnion, writeBatch } from 'firebase/firestore';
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

// joining a flight: the entry plus one unit of the daily allowance (see firestore.rules)
let joined = {};
const join = async (uid, key, nickname) => {
  joined[uid] = (joined[uid] || 0) + 1;
  const batch = writeBatch(db);
  batch.set(doc(db, 'registryQuota', uid), { day: Math.floor(Date.now() / 86400000), count: joined[uid], lastKey: key });
  batch.set(doc(db, 'flightRegistry', key, 'passengers', uid), { uid, nickname, addedAt: 'now' });
  await batch.commit();
};

const FLIGHT = { id: '1', flightNumber: 'LH 325', date: '2026-12-27', origin: 'VCE', destination: 'FRA' };
const KEY = 'LH325_2026-12-27';

const admin = await register('simone.marras@gmail.com');
const bob = await register('bob@example.com', { flightMatchingOptIn: true });
const mallory = await register('mallory@example.com');
const alice = await register('alice@example.com', { flights: [FLIGHT, { id: '2', origin: 'FRA', destination: 'YUL', date: '2026-12-28' }], flightMatchingOptIn: true });

// alice is still signed in: leaderboard entry, passenger-finder entry, a chat with bob
await setDoc(doc(db, 'publicStats', alice), { displayName: 'Alice', totalMiles: 10, totalFlights: 2, uniqueCountries: 2, uniqueAirports: 3, totalCO2: 5, updatedAt: 'now' });
await join(alice, KEY, 'Alice');
// …and an entry for a flight she has since removed from her logbook
await join(alice, 'AZ610_2025-05-05', 'Alice');
await login('bob@example.com');
await join(bob, KEY, 'Bob');
await login('alice@example.com');
const chatId = [alice, bob].sort().join('_');
await setDoc(doc(db, 'chats', chatId), { participants: [alice, bob], messages: [], flightKey: KEY });
await updateDoc(doc(db, 'chats', chatId), { messages: arrayUnion({ from: alice, nickname: 'Alice', text: 'hello', ts: 'now' }) });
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
ok('reports what it removed', result.accountDeleted === true && result.logbookDeleted === true && result.registryEntries === 2 && result.chats === 1 && !(await exists(`registryQuota/${alice}`)), JSON.stringify(result));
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

// ── confirmation email with a button ────────────────────────────────────────
// a minimal mail server that accepts everything and keeps the messages
const mails = [];
const notices = [];
const smtp = net.createServer((socket) => {
  let buffer = '', inData = false, mail = { to: '', auth: '', raw: '' };
  socket.write('220 test\r\n');
  socket.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    for (;;) {
      if (inData) {
        const end = buffer.indexOf('\r\n.\r\n');
        if (end < 0) return;
        mail.raw = buffer.slice(0, end); buffer = buffer.slice(end + 5); inData = false;
        // notices to the owner are kept apart: they arrive in the background, also for the accounts above
        (/RCPT TO:<simone\.marras@gmail\.com>/i.test(mail.to) && /Subject: New LogBook user/.test(mail.raw) ? notices : mails).push(mail); mail = { to: '', auth: mail.auth, raw: '' };
        socket.write('250 ok\r\n');
        continue;
      }
      const nl = buffer.indexOf('\r\n');
      if (nl < 0) return;
      const line = buffer.slice(0, nl); buffer = buffer.slice(nl + 2);
      const verb = line.slice(0, 4).toUpperCase();
      if (verb === 'EHLO') socket.write('250-test\r\n250 AUTH PLAIN\r\n');
      else if (verb === 'AUTH') { mail.auth = Buffer.from(line.split(' ')[2] || '', 'base64').toString('utf8'); socket.write('235 ok\r\n'); }
      else if (verb === 'RCPT') { mail.to = line; socket.write('250 ok\r\n'); }
      else if (verb === 'DATA') { inData = true; socket.write('354 go\r\n'); }
      else if (verb === 'QUIT') { socket.write('221 bye\r\n'); socket.end(); }
      else socket.write('250 ok\r\n');
    }
  });
  socket.on('error', () => {});
});
await new Promise((resolve) => smtp.listen(2525, '127.0.0.1', resolve));
const decodeQP = (raw) => raw.replace(/=\r\n/g, '').replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
const sendMail = httpsCallable(functions, 'sendVerificationEmail');
const SITE = 'http://localhost:4173/LogBook/';

await signOut(auth);
await refused('email: signed-out callers are refused', sendMail({ site: SITE }), 'unauthenticated');
await login('dora@example.com');
await refused('email: nothing is sent to an already confirmed address', sendMail({ site: SITE }), 'failed-precondition');

const newbie = (await createUserWithEmailAndPassword(auth, 'newbie@example.com', PW)).user;
const sent = (await sendMail({ site: SITE })).data;
const mail = mails[0] || { raw: '', to: '', auth: '' };
const body = decodeQP(mail.raw);
ok('email: the function reports it was sent', sent.sent === true);
ok('email: exactly one message, to the new user only', mails.length === 1 && /<newbie@example\.com>/.test(mail.to), mail.to);
ok('email: it logs in to the mail account with the configured secrets', mail.auth.includes('sender@example.com') && mail.auth.includes('test-password'));
ok('email: sender name and subject', /From: "?LogBook"? <sender@example\.com>/.test(mail.raw) && /Subject: Confirm your email for LogBook/.test(mail.raw), mail.raw.slice(0, 300));
ok('email: has a plain-text and an HTML part', /Content-Type: text\/plain/.test(mail.raw) && /Content-Type: text\/html/.test(mail.raw));
const button = body.match(/<a href="([^"]+)"[^>]*background:#4f46e5[^>]*>Confirm my email<\/a>/);
ok('email: contains a button', Boolean(button), body.slice(0, 200));
const href = button ? button[1].replace(/&amp;/g, '&') : '';
ok('email: the button opens the site directly', href.startsWith(`${SITE}?confirm=${newbie.uid}.`), href);
await refused('email: a second one right away is refused', sendMail({ site: SITE }), 'resource-exhausted');
ok('email: …and not sent', mails.length === 1);
const confirm = httpsCallable(functions, 'confirmEmail');
const theCode = new URL(href || 'http://x/?confirm=none').searchParams.get('confirm');
ok('email: only a hash of the code is stored, out of reach of browsers', await getDoc(doc(db, 'emailConfirmations', newbie.uid)).then(() => false, () => true));
await refused('confirm: a wrong code is refused', confirm({ code: `${newbie.uid}.${'A'.repeat(43)}` }), 'not-found');
await refused('confirm: a malformed code is refused', confirm({ code: '../x.y' }), 'not-found');
await refused('confirm: a code for nobody is refused', confirm({ code: `nobody.${'A'.repeat(43)}` }), 'not-found');
await newbie.reload();
ok('confirm: wrong codes confirm nothing', newbie.emailVerified === false);
await signOut(auth); // the email is often opened on another device, not signed in
ok('confirm: the real code is accepted without being signed in', (await confirm({ code: theCode })).data.confirmed === true);
await refused('confirm: the code works only once', confirm({ code: theCode }), 'not-found');
await login('newbie@example.com');
await newbie.reload();
ok('email: the code in the button confirms the address', newbie.emailVerified === true);

// the link can only lead to the site itself
await createUserWithEmailAndPassword(auth, 'newbie2@example.com', PW);
await sendMail({ site: 'https://evil.example/LogBook/' });
const body2 = decodeQP((mails[1] || { raw: '' }).raw);
ok('email: a foreign site address is ignored', body2.includes('href="https://smarras79.github.io/LogBook/?confirm=') && !body2.includes('evil.example'), body2.slice(0, 200));
ok('email: the limit record cannot be read from a browser', await getDoc(doc(db, 'mailLimits', auth.currentUser.uid)).then(() => false, () => true));

// ── the owner is told when somebody registers ───────────────────────────────
const waitFor = async (test, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { if (test()) return true; await new Promise(r => setTimeout(r, 250)); } return test(); };
const isNotice = (m) => /<simone\.marras@gmail\.com>/.test(m.to) && /Subject: New LogBook user: fresh\+user@example\.com/.test(m.raw);
const fresh = (await createUserWithEmailAndPassword(auth, 'fresh+user@example.com', PW)).user;
await setDoc(doc(db, 'users', fresh.uid), { flights: [], email: 'fresh+user@example.com', nickname: '', contestOptIn: false, flightMatchingOptIn: false, isAdmin: false, blocked: false });
ok('notice: the owner gets an email when a user registers', await waitFor(() => notices.some(isNotice)), notices.length);
const notice = decodeQP((notices.find(isNotice) || { raw: '' }).raw);
ok('notice: it names the sign-in address and method, and nothing else about the user', /Email: fresh\+user@example\.com/.test(notice) && /Signed up with: email and password/.test(notice) && !/flights|nickname|contest/i.test(notice), notice.slice(0, 300));
await updateDoc(doc(db, 'users', fresh.uid), { flights: [] }).catch(() => {});
await new Promise(r => setTimeout(r, 2500));
ok('notice: exactly one, and later changes to the record send nothing', notices.filter(isNotice).length === 1);
ok('notice: one that is refused at first is tried again', await waitFor(() => notices.some(m => /Subject: New LogBook user: (carl|dora)@example\.com/.test(m.raw))), String(notices.length));
ok('notice: the marker cannot be read from a browser', await getDoc(doc(db, 'mailLimits', `newUser_${fresh.uid}`)).then(() => false, () => true));
smtp.close();

await signOut(auth);
console.log(`functions: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
