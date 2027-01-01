// Security-rule tests for firestore.rules. Run inside the Firestore emulator:
//   npm i --no-save firebase-tools@13 @firebase/rules-unit-testing
//   npx firebase emulators:exec --only firestore --project demo-logbook "node scripts/firestore-rules.test.mjs"
// (needs Java 21+; with newer firebase-tools, Java 25)
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, getDocs, collection, arrayUnion, writeBatch } from 'firebase/firestore';
import fs from 'fs';
const env = await initializeTestEnvironment({ projectId: 'demo-logbook', firestore: { rules: fs.readFileSync(new URL('../firestore.rules', import.meta.url),'utf8'), host:'127.0.0.1', port:8085 } });
let pass=0, fail=0;
const t = async (name, p) => { try { await p; pass++; } catch(e) { fail++; console.log('FAIL', name, String(e.message).slice(0,120)); } };
const alice = env.authenticatedContext('alice', { email:'alice@example.com', email_verified:true }).firestore();
const bob = env.authenticatedContext('bob', { email:'bob@example.com', email_verified:true }).firestore();
const carol = env.authenticatedContext('carol', { email:'carol@example.com' }).firestore();
const fakeAdmin = env.authenticatedContext('mallory', { email:'simone.marras@gmail.com', email_verified:false }).firestore();
const admin = env.authenticatedContext('adminuid', { email:'simone.marras@gmail.com', email_verified:true }).firestore();
const anon = env.unauthenticatedContext().firestore();
const newUser = { flights: [], email:'', createdAt:'now', contestOptIn:false, flightMatchingOptIn:false, nickname:'', isAdmin:false, blocked:false };

// users
await t('owner get missing doc', assertSucceeds(getDoc(doc(alice,'users/alice'))));
await t('owner create', assertSucceeds(setDoc(doc(alice,'users/alice'), newUser)));
await t('owner create as admin denied', assertFails(setDoc(doc(bob,'users/bob'), {...newUser, isAdmin:true})));
await t('bob create', assertSucceeds(setDoc(doc(bob,'users/bob'), newUser)));
await t('owner update flights', assertSucceeds(updateDoc(doc(alice,'users/alice'), { flights:[{id:'1'}], nickname:'Al', contestOptIn:true })));
await t('owner self-admin denied', assertFails(updateDoc(doc(alice,'users/alice'), { isAdmin:true })));
await t('owner overwrite w/ admin denied', assertFails(setDoc(doc(alice,'users/alice'), {...newUser, isAdmin:true})));
await t('other read denied', assertFails(getDoc(doc(bob,'users/alice'))));
await t('other write denied', assertFails(updateDoc(doc(bob,'users/alice'), { nickname:'x' })));
await t('list users denied', assertFails(getDocs(collection(bob,'users'))));
await t('anon read denied', assertFails(getDoc(doc(anon,'users/alice'))));
await t('owner delete denied', assertFails(deleteDoc(doc(alice,'users/alice'))));
await t('unverified admin email is not admin', assertFails(getDocs(collection(fakeAdmin,'users'))));
await t('unverified admin email cannot self-flag', assertFails(setDoc(doc(fakeAdmin,'users/mallory'), {...newUser, isAdmin:true})));
// primary admin
await t('admin first sign-in create (isAdmin true)', assertSucceeds(setDoc(doc(admin,'users/adminuid'), {...newUser, isAdmin:true})));
await t('admin list users', assertSucceeds(getDocs(collection(admin,'users'))));
await t('admin block bob', assertSucceeds(updateDoc(doc(admin,'users/bob'), { blocked:true, blockedAt:'now', blockedBy:'adminuid' })));
await t('blocked bob cannot unblock', assertFails(updateDoc(doc(bob,'users/bob'), { blocked:false })));
await t('blocked bob cannot write', assertFails(updateDoc(doc(bob,'users/bob'), { flights:[] })));
await t('blocked bob can read own (to see block)', assertSucceeds(getDoc(doc(bob,'users/bob'))));
await t('admin unblock bob', assertSucceeds(updateDoc(doc(admin,'users/bob'), { blocked:false, blockedAt:null, blockedBy:null })));
await t('admin grants admin to alice', assertSucceeds(updateDoc(doc(admin,'users/alice'), { isAdmin:true })));
await t('flag-admin alice can list', assertSucceeds(getDocs(collection(alice,'users'))));
await t('admin revokes', assertSucceeds(updateDoc(doc(admin,'users/alice'), { isAdmin:false })));
await t('alice no longer lists', assertFails(getDocs(collection(alice,'users'))));
// legacy doc without isAdmin/blocked fields
await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(),'users/carol'), { flights: [] }));
await t('legacy doc owner update', assertSucceeds(updateDoc(doc(carol,'users/carol'), { flights:[{id:'9'}], email:'carol@example.com' })));
await t('legacy doc self-admin denied', assertFails(updateDoc(doc(carol,'users/carol'), { isAdmin:true })));

// email handling in the user document
await t('owner cannot store someone else\'s email', assertFails(updateDoc(doc(alice,'users/alice'), { email:'victim@example.com' })));
await t('owner can store own email', assertSucceeds(updateDoc(doc(alice,'users/alice'), { email:'alice@example.com' })));
await t('nickname length is capped', assertFails(updateDoc(doc(alice,'users/alice'), { nickname:'x'.repeat(101) })));
await t('owner can save frequent-flyer cards', assertSucceeds(updateDoc(doc(alice,'users/alice'), { loyaltyPrograms:[{ program:'united', memberNumber:'AB123456', status:'Member', balance:100, updatedAt:'2027-01-01', activity:[] }] })));
await t('frequent-flyer cards are capped at twenty', assertFails(updateDoc(doc(alice,'users/alice'), { loyaltyPrograms:Array.from({ length: 21 }, () => ({ program:'united' })) })));
await t('owner can save card reward programmes', assertSucceeds(updateDoc(doc(alice,'users/alice'), { cardPrograms:[{ program:'chase', cardName:'Sapphire Preferred', balance:1000, updatedAt:'2027-01-01' }] })));
await t('card reward programmes are capped at twenty', assertFails(updateDoc(doc(alice,'users/alice'), { cardPrograms:Array.from({ length: 21 }, () => ({ program:'chase' })) })));
await t('frequent-flyer cards must be a list', assertFails(updateDoc(doc(alice,'users/alice'), { loyaltyPrograms:'united' })));
await t('flights must be a list', assertFails(updateDoc(doc(alice,'users/alice'), { flights:'lots' })));
await t('create with a foreign email denied', assertFails(setDoc(doc(env.authenticatedContext('eve', { email:'eve@example.com', email_verified:true }).firestore(),'users/eve'), {...newUser, email:'victim@example.com'})));

// an account whose email was never confirmed (password sign-up, link not clicked)
const dave = env.authenticatedContext('dave', { email:'dave@example.com', email_verified:false }).firestore();
await t('unverified: private logbook works', assertSucceeds(setDoc(doc(dave,'users/dave'), {...newUser, email:'dave@example.com'})));
await t('unverified: logbook update works', assertSucceeds(updateDoc(doc(dave,'users/dave'), { flights:[{id:'1'}] })));
await t('unverified: leaderboard entry denied', assertFails(setDoc(doc(dave,'publicStats/dave'), { displayName:'D', totalMiles:1 })));
await t('unverified: registry entry denied', assertFails(setDoc(doc(dave,'flightRegistry/LH325_2026-12-27/passengers/dave'), { uid:'dave', nickname:'D', addedAt:'now' })));

// publicStats
const stats = { displayName:'Al', totalMiles:1, totalFlights:2, uniqueCountries:1, uniqueAirports:2, totalCO2:3, updatedAt:'now' };
await t('stats write', assertSucceeds(setDoc(doc(alice,'publicStats/alice'), stats)));
await t('stats with email denied', assertFails(setDoc(doc(alice,'publicStats/alice'), {...stats, email:'a@b' })));
await t('stats with text for a number denied', assertFails(setDoc(doc(alice,'publicStats/alice'), {...stats, totalMiles:'a lot' })));
await t('stats with an oversized name denied', assertFails(setDoc(doc(alice,'publicStats/alice'), {...stats, displayName:'x'.repeat(61) })));
await t('stats with extra junk fields denied', assertFails(setDoc(doc(alice,'publicStats/alice'), {...stats, a:1,b:1,c:1,d:1,e:1,f:1 })));
await t('stats other write denied', assertFails(setDoc(doc(bob,'publicStats/alice'), stats)));
await t('stats list', assertSucceeds(getDocs(collection(bob,'publicStats'))));
await t('stats anon denied', assertFails(getDocs(collection(anon,'publicStats'))));
await t('stats opt-out', assertSucceeds(setDoc(doc(alice,'publicStats/alice'), { optedOut:true, updatedAt:'n' })));
await t('admin deletes stats', assertSucceeds(deleteDoc(doc(admin,'publicStats/alice'))));

// registry: one entry per passenger, owned by that passenger
const FL = 'flightRegistry/LH325_2026-12-27';
const entry = (uid) => ({ uid, nickname: uid, addedAt: 'now' });
// joining = the entry plus one unit of the daily allowance, in one request
const TODAY = Math.floor(Date.now() / 86400000);
const join = async (db, uid, key, { count, day = TODAY, lastKey = key, data = entry(uid) } = {}) => {
  const quota = await getDoc(doc(db, 'registryQuota', uid));
  const used = quota.exists() && quota.data().day === TODAY ? quota.data().count : 0;
  const batch = writeBatch(db);
  batch.set(doc(db, 'registryQuota', uid), { day, count: count ?? used + 1, lastKey });
  batch.set(doc(db, 'flightRegistry', key, 'passengers', uid), data);
  return batch.commit();
};
const KEY = 'LH325_2026-12-27';
await t('registry: joining without the allowance is refused', assertFails(setDoc(doc(alice, FL + '/passengers/alice'), entry('alice'))));
await t('registry: join', assertSucceeds(join(alice, 'alice', KEY)));
await t('registry: join (bob)', assertSucceeds(join(bob, 'bob', KEY)));
await t('registry: own entry can be updated (nickname) at no cost', assertSucceeds(setDoc(doc(alice, FL + '/passengers/alice'), { ...entry('alice'), nickname: 'Al' })));
await t('registry: second flight', assertSucceeds(join(alice, 'alice', 'AZ1_2026-01-01')));
await t('registry: the allowance cannot be skipped', assertFails(join(alice, 'alice', 'AZ2_2026-01-01', { count: 2 })));
await t('registry: the allowance cannot be reset', assertFails(join(alice, 'alice', 'AZ2_2026-01-01', { count: 1 })));
await t('registry: the allowance cannot be dated tomorrow', assertFails(join(alice, 'alice', 'AZ2_2026-01-01', { count: 1, day: TODAY + 1 })));
await t('registry: one unit pays for one flight only', assertFails((() => {
  const batch = writeBatch(alice);
  batch.set(doc(alice, 'registryQuota/alice'), { day: TODAY, count: 3, lastKey: 'AZ2_2026-01-01' });
  batch.set(doc(alice, 'flightRegistry/AZ2_2026-01-01/passengers/alice'), entry('alice'));
  batch.set(doc(alice, 'flightRegistry/AZ3_2026-01-01/passengers/alice'), entry('alice'));
  return batch.commit();
})()));
await t('registry: raising the counter alone does not join', assertFails(setDoc(doc(alice, 'flightRegistry/AZ4_2026-01-01/passengers/alice'), entry('alice'))));
await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'registryQuota/alice'), { day: TODAY, count: 300, lastKey: 'x' }));
await t('registry: refused once the daily allowance is used up', assertFails(join(alice, 'alice', 'AZ5_2026-01-01')));
await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'registryQuota/alice'), { day: TODAY - 1, count: 300, lastKey: 'x' }));
await t('registry: the allowance starts again the next day', assertSucceeds(join(alice, 'alice', 'AZ5_2026-01-01')));
await t('registry: the allowance of someone else cannot be read', assertFails(getDoc(doc(bob, 'registryQuota/alice'))));
await t('registry: the allowance of someone else cannot be written', assertFails(setDoc(doc(bob, 'registryQuota/alice'), { day: TODAY, count: 1, lastKey: 'x' })));
await t('registry: the allowance cannot be deleted', assertFails(deleteDoc(doc(alice, 'registryQuota/alice'))));
await t('registry: cannot add someone else', assertFails(setDoc(doc(bob, FL + '/passengers/carol'), entry('carol'))));
await t('registry: cannot write under own id with another uid', assertFails(setDoc(doc(bob, FL + '/passengers/bob'), entry('alice'))));
await t('registry: cannot overwrite another passenger', assertFails(setDoc(doc(bob, FL + '/passengers/alice'), entry('alice'))));
await t('registry: cannot remove another passenger', assertFails(deleteDoc(doc(bob, FL + '/passengers/alice'))));
await t('registry: extra fields denied', assertFails(setDoc(doc(bob, FL + '/passengers/bob'), {...entry('bob'), email:'b@x' })));
await t('registry: passengers see each other', assertSucceeds(getDocs(collection(alice, FL + '/passengers'))));
const carolV = env.authenticatedContext('carol', { email:'carol@example.com', email_verified:true }).firestore();
await t('registry: outsiders cannot see the passengers', assertFails(getDocs(collection(carolV, FL + '/passengers'))));
await t('registry: outsiders cannot read one passenger', assertFails(getDoc(doc(carolV, FL + '/passengers/alice'))));
await t('registry: own (missing) entry is readable', assertSucceeds(getDoc(doc(carolV, FL + '/passengers/carol'))));
await t('registry: anon denied', assertFails(getDocs(collection(anon, FL + '/passengers'))));
await t('registry: flights cannot be listed', assertFails(getDocs(collection(alice, 'flightRegistry'))));
await t('registry: old shared documents are closed (read)', assertFails(getDoc(doc(alice, FL))));
await t('registry: old shared documents are closed (write)', assertFails(setDoc(doc(alice, FL), { flightNumber:'LH325', date:'2026-12-27', passengers:[] })));
await t('registry: leave', assertSucceeds(deleteDoc(doc(bob, FL + '/passengers/bob'))));
await t('registry: after leaving, the list is hidden again', assertFails(getDocs(collection(bob, FL + '/passengers'))));

// chats
await env.withSecurityRulesDisabled(async c => {
  await updateDoc(doc(c.firestore(),'users/alice'), { flightMatchingOptIn:true });
  await updateDoc(doc(c.firestore(),'users/bob'), { flightMatchingOptIn:true });
});
await join(bob, 'bob', KEY).catch(() => {});
const msg = (from, text='hi') => ({ from, nickname: from, text, ts: 'now' + Math.random() });
await t('chat existence check by participant', assertSucceeds(getDoc(doc(alice,'chats/alice_bob'))));
await t('chat existence check by outsider denied', assertFails(getDoc(doc(carolV,'chats/alice_bob'))));
await t('chat without a shared flight denied', assertFails(setDoc(doc(bob,'chats/alice_bob'), { participants:['bob','alice'], messages:[] })));
await t('chat naming a flight the other is not on denied', assertFails(setDoc(doc(alice,'chats/alice_bob'), { participants:['alice','bob'], messages:[], flightKey:'AZ1_2026-01-01' })));
await t('chat naming a flight nobody is on denied', assertFails(setDoc(doc(bob,'chats/alice_bob'), { participants:['bob','alice'], messages:[], flightKey:'ZZ9_2026-01-01' })));
await t('chat create', assertSucceeds(setDoc(doc(bob,'chats/alice_bob'), { participants:['bob','alice'], messages:[], flightKey: KEY })));
await t('chat with someone who did not opt in denied', assertFails(setDoc(doc(alice,'chats/alice_carol'), { participants:['alice','carol'], messages:[], flightKey: KEY })));
await t('chat create for others denied', assertFails(setDoc(doc(carolV,'chats/alice_bob2'), { participants:['alice','bob2'], messages:[], flightKey: KEY })));
await t('chat create wrong id denied', assertFails(setDoc(doc(carolV,'chats/alice_zed'), { participants:['carol','alice'], messages:[], flightKey: KEY })));
await t('chat by unverified account denied', assertFails(setDoc(doc(dave,'chats/alice_dave'), { participants:['alice','dave'], messages:[], flightKey: KEY })));
const m1 = msg('alice');
await t('chat send', assertSucceeds(updateDoc(doc(alice,'chats/alice_bob'), { messages: arrayUnion(m1) })));
await t('chat reply', assertSucceeds(updateDoc(doc(bob,'chats/alice_bob'), { messages: arrayUnion(msg('bob')) })));
await t('chat third message', assertSucceeds(updateDoc(doc(alice,'chats/alice_bob'), { messages: arrayUnion(msg('alice','third')) })));
await t('chat: cannot send as the other person', assertFails(updateDoc(doc(bob,'chats/alice_bob'), { messages: arrayUnion(msg('alice','I owe you money')) })));
await t('chat: cannot erase the history', assertFails(updateDoc(doc(bob,'chats/alice_bob'), { messages: [] })));
{
  const current = (await getDoc(doc(bob,'chats/alice_bob'))).data().messages;
  await t('chat: cannot rewrite an earlier message', assertFails(updateDoc(doc(bob,'chats/alice_bob'), { messages: [{...current[0], text:'changed'}, ...current.slice(1), msg('bob')] })));
  await t('chat: cannot drop an earlier message', assertFails(updateDoc(doc(bob,'chats/alice_bob'), { messages: [...current.slice(1), msg('bob'), msg('bob')] })));
  await t('chat: identical history plus one own message is accepted', assertSucceeds(updateDoc(doc(bob,'chats/alice_bob'), { messages: [...current, msg('bob','fourth')] })));
}
await t('chat: cannot send two at once', assertFails(updateDoc(doc(bob,'chats/alice_bob'), { messages: arrayUnion(msg('bob'), msg('bob')) })));
await t('chat: oversized message denied', assertFails(updateDoc(doc(bob,'chats/alice_bob'), { messages: arrayUnion(msg('bob','x'.repeat(2001))) })));
await t('chat: empty message denied', assertFails(updateDoc(doc(bob,'chats/alice_bob'), { messages: arrayUnion(msg('bob','')) })));
await t('chat read by participant', assertSucceeds(getDoc(doc(bob,'chats/alice_bob'))));
await t('chat read by outsider denied', assertFails(getDoc(doc(carolV,'chats/alice_bob'))));
await t('chat read by admin denied', assertFails(getDoc(doc(admin,'chats/alice_bob'))));
await t('chat write by outsider denied', assertFails(updateDoc(doc(carolV,'chats/alice_bob'), { messages: arrayUnion(msg('carol')) })));
await t('chat hijack participants denied', assertFails(updateDoc(doc(alice,'chats/alice_bob'), { participants:['alice','carol'] })));
await t('chat delete denied', assertFails(deleteDoc(doc(alice,'chats/alice_bob'))));
await t('chat list denied', assertFails(getDocs(collection(alice,'chats'))));

// ── appointed admins have fewer powers than the site owner ──────────────────
const ctx = (uid) => env.authenticatedContext(uid, { email:`${uid}@example.com`, email_verified:true }).firestore();
const dave2 = ctx('dave2'), erin2 = ctx('erin2'), frank2 = ctx('frank2'), gina2 = ctx('gina2');
await env.withSecurityRulesDisabled(async c => {
  const d = c.firestore();
  await setDoc(doc(d,'users/dave2'), { ...newUser, email:'dave2@example.com', isAdmin:true });
  await setDoc(doc(d,'users/gina2'), { ...newUser, email:'gina2@example.com', isAdmin:true });
  await setDoc(doc(d,'users/erin2'), { ...newUser, email:'erin2@example.com', flightMatchingOptIn:true });
  await setDoc(doc(d,'users/frank2'), { ...newUser, email:'frank2@example.com', flightMatchingOptIn:true });
  await setDoc(doc(d,'users/adminuid'), { ...newUser, email:'simone.marras@gmail.com', isAdmin:true });
  for (const u of ['erin2','frank2']) await setDoc(doc(d,`flightRegistry/XX1_2026-01-01/passengers/${u}`), { uid:u, nickname:u, addedAt:'now' });
});
await t('appointed admin lists users', assertSucceeds(getDocs(collection(dave2,'users'))));
await t('appointed admin blocks an ordinary user', assertSucceeds(updateDoc(doc(dave2,'users/frank2'), { blocked:true, blockedAt:'now', blockedBy:'dave2' })));
await t('appointed admin cannot appoint admins', assertFails(updateDoc(doc(dave2,'users/erin2'), { isAdmin:true })));
await t('appointed admin cannot edit a logbook', assertFails(updateDoc(doc(dave2,'users/erin2'), { flights:[{id:'x'}] })));
await t('appointed admin cannot change an email', assertFails(updateDoc(doc(dave2,'users/erin2'), { email:'x@example.com' })));
await t('appointed admin cannot delete a logbook', assertFails(deleteDoc(doc(dave2,'users/erin2'))));
await t('appointed admin cannot create a user document', assertFails(setDoc(doc(dave2,'users/newone'), newUser)));
await t('appointed admin cannot block another admin', assertFails(updateDoc(doc(dave2,'users/gina2'), { blocked:true })));
await t('appointed admin cannot block the owner', assertFails(updateDoc(doc(dave2,'users/adminuid'), { blocked:true })));
await t('appointed admin cannot demote the owner', assertFails(updateDoc(doc(dave2,'users/adminuid'), { isAdmin:false })));
await t('appointed admin cannot delete the owner', assertFails(deleteDoc(doc(dave2,'users/adminuid'))));
await t('appointed admin cannot write someone\'s leaderboard entry', assertFails(setDoc(doc(dave2,'publicStats/erin2'), { displayName:'x', totalFlights:1 })));
await t('owner blocks an admin', assertSucceeds(updateDoc(doc(admin,'users/gina2'), { blocked:true })));
await t('blocked admin is no longer admin', assertFails(getDocs(collection(gina2,'users'))));
await t('blocked admin cannot unblock themselves', assertFails(updateDoc(doc(gina2,'users/gina2'), { blocked:false })));
await t('blocked admin cannot block others', assertFails(updateDoc(doc(gina2,'users/erin2'), { blocked:true })));
await t('owner removes an admin', assertSucceeds(updateDoc(doc(admin,'users/gina2'), { isAdmin:false, blocked:false })));
await t('owner deletes a logbook', assertSucceeds(deleteDoc(doc(admin,'users/gina2'))));

// ── a blocked account is blocked in the database, not only on the website ───
await t('blocked: no leaderboard entry', assertFails(setDoc(doc(frank2,'publicStats/frank2'), { displayName:'F', totalFlights:1 })));
await t('blocked: cannot join the passenger finder', assertFails(join(frank2, 'frank2', 'XX2_2026-01-01')));
await t('blocked: cannot see fellow passengers', assertFails(getDocs(collection(frank2,'flightRegistry/XX1_2026-01-01/passengers'))));
await t('blocked: cannot open a chat', assertFails(setDoc(doc(frank2,'chats/erin2_frank2'), { participants:['erin2','frank2'], messages:[], flightKey:'XX1_2026-01-01' })));
await t('blocked: can still read the own document', assertSucceeds(getDoc(doc(frank2,'users/frank2'))));
await t('appointed admin unblocks', assertSucceeds(updateDoc(doc(dave2,'users/frank2'), { blocked:false, blockedAt:null, blockedBy:null })));
await t('unblocked: can open a chat again', assertSucceeds(setDoc(doc(frank2,'chats/erin2_frank2'), { participants:['erin2','frank2'], messages:[], flightKey:'XX1_2026-01-01' })));

// ── switching the passenger finder off stops incoming messages ──────────────
await t('message while both opted in', assertSucceeds(updateDoc(doc(frank2,'chats/erin2_frank2'), { messages: arrayUnion(msg('frank2','hello')) })));
await t('erin opts out', assertSucceeds(updateDoc(doc(erin2,'users/erin2'), { flightMatchingOptIn:false })));
await t('no more messages to someone who opted out', assertFails(updateDoc(doc(frank2,'chats/erin2_frank2'), { messages: arrayUnion(msg('frank2','still there?')) })));
await t('the chat stays readable', assertSucceeds(getDoc(doc(erin2,'chats/erin2_frank2'))));
await t('erin can still answer (frank is opted in)', assertSucceeds(updateDoc(doc(erin2,'chats/erin2_frank2'), { messages: arrayUnion(msg('erin2','bye')) })));


// ── someone registered with an address they do not own, before its owner did ─
// (one account, one uid: first the impostor's unconfirmed password session,
// later the real owner's Google sign-in)
const T1 = 1700000000, T2 = 1700009000;
const session = (uid, email, claims) => env.authenticatedContext(uid, { email, ...claims }).firestore();
const V = 'victim@gmail.com';
const impostor = session('vic', V, { email_verified: false, auth_time: T1, firebase: { sign_in_provider: 'password' } });
const impostorLater = session('vic', V, { email_verified: true, auth_time: T1, firebase: { sign_in_provider: 'password' } }); // same old session, token refreshed
const owner = session('vic', V, { email_verified: true, auth_time: T2, firebase: { sign_in_provider: 'google.com' } });
const ownerOtherDevice = session('vic', V, { email_verified: true, auth_time: T2 + 500, firebase: { sign_in_provider: 'google.com' } });
await t('pre-registration: the unconfirmed account can keep a logbook', assertSucceeds(setDoc(doc(impostor,'users/vic'), { ...newUser, email: V, createdVerified: false, flights: [{ id: 'planted' }] })));
await t('pre-registration: it cannot claim to have been confirmed at creation', assertFails(setDoc(doc(session('vic2', 'v2@example.com', { email_verified: false, auth_time: T1 }),'users/vic2'), { ...newUser, createdVerified: true })));
await t('pre-registration: it cannot secure the account itself', assertFails(updateDoc(doc(impostor,'users/vic'), { validSince: T1 })));
await t('pre-registration: it cannot mark the account as Google-secured', assertFails(updateDoc(doc(impostorLater,'users/vic'), { validSince: T1, googleSecured: true })));
await t('pre-registration: the real owner signs in and secures the account', assertSucceeds(updateDoc(doc(owner,'users/vic'), { validSince: T2, googleSecured: true })));
await t('pre-registration: the old session can no longer read the logbook', assertFails(getDoc(doc(impostorLater,'users/vic'))));
await t('pre-registration: …nor write it', assertFails(updateDoc(doc(impostorLater,'users/vic'), { flights: [] })));
await t('pre-registration: …nor move the cut-off back', assertFails(updateDoc(doc(impostorLater,'users/vic'), { validSince: T1 })));
await t('pre-registration: …nor appear on the leaderboard', assertFails(setDoc(doc(impostorLater,'publicStats/vic'), { displayName: 'x', totalFlights: 1 })));
await t('pre-registration: …nor join the passenger finder', assertFails(join(impostorLater, 'vic', 'AZ7_2026-01-01')));
await t('pre-registration: the owner reads the logbook', assertSucceeds(getDoc(doc(owner,'users/vic'))));
await t('pre-registration: the owner writes the logbook', assertSucceeds(updateDoc(doc(owner,'users/vic'), { flights: [] })));
await t('pre-registration: a later sign-in of the owner works too', assertSucceeds(updateDoc(doc(ownerOtherDevice,'users/vic'), { nickname: 'V' })));
await t('pre-registration: the cut-off cannot be set to an arbitrary time', assertFails(updateDoc(doc(owner,'users/vic'), { validSince: 1 })));
await t('pre-registration: "created unconfirmed" cannot be rewritten', assertFails(updateDoc(doc(owner,'users/vic'), { createdVerified: true })));
// an account confirmed by email (no Google): secured at its first confirmed session
const pw = session('pw1', 'pw1@example.com', { email_verified: true, auth_time: T2, firebase: { sign_in_provider: 'password' } });
await t('password account: create with truthful flag', assertSucceeds(setDoc(doc(pw,'users/pw1'), { ...newUser, createdVerified: true })));
await t('password account: secured at the first confirmed session', assertSucceeds(updateDoc(doc(pw,'users/pw1'), { validSince: T2 })));
await t('password account: cannot claim a Google sign-in', assertFails(updateDoc(doc(pw,'users/pw1'), { validSince: T2, googleSecured: true })));
// accounts from before this change (no such fields) keep working
await t('existing accounts are unaffected', assertSucceeds(updateDoc(doc(bob,'users/bob'), { nickname: 'Bobby' })));

console.log(`rules: ${pass} passed, ${fail} failed`);
await env.cleanup(); process.exit(fail?1:0);
