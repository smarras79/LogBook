// Security-rule tests for firestore.rules. Run inside the Firestore emulator:
//   npm i --no-save firebase-tools@13 @firebase/rules-unit-testing
//   npx firebase emulators:exec --only firestore --project demo-logbook "node scripts/firestore-rules.test.mjs"
// (needs Java 21+; with newer firebase-tools, Java 25)
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, getDocs, collection, arrayUnion, runTransaction } from 'firebase/firestore';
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
const newUser = { flights: [], email:'x', createdAt:'now', contestOptIn:false, flightMatchingOptIn:false, nickname:'', isAdmin:false, blocked:false };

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
await t('legacy doc owner update', assertSucceeds(updateDoc(doc(carol,'users/carol'), { flights:[{id:'9'}], email:'c' })));
await t('legacy doc self-admin denied', assertFails(updateDoc(doc(carol,'users/carol'), { isAdmin:true })));

// publicStats
await t('stats write', assertSucceeds(setDoc(doc(alice,'publicStats/alice'), { displayName:'Al', totalMiles:1 })));
await t('stats with email denied', assertFails(setDoc(doc(alice,'publicStats/alice'), { displayName:'Al', email:'a@b' })));
await t('stats other write denied', assertFails(setDoc(doc(bob,'publicStats/alice'), { displayName:'x' })));
await t('stats list', assertSucceeds(getDocs(collection(bob,'publicStats'))));
await t('stats anon denied', assertFails(getDocs(collection(anon,'publicStats'))));
await t('stats opt-out', assertSucceeds(setDoc(doc(alice,'publicStats/alice'), { optedOut:true, updatedAt:'n' })));
await t('admin deletes stats', assertSucceeds(deleteDoc(doc(admin,'publicStats/alice'))));

// registry (same transaction shape as the app)
const join = (db, uid) => runTransaction(db, async tx => { const ref = doc(db,'flightRegistry/LH325_2026-12-27'); const s = await tx.get(ref);
  if (!s.exists()) tx.set(ref, { flightNumber:'LH325', date:'2026-12-27', passengers:[{uid}] }); else tx.update(ref, { passengers:[...s.data().passengers, {uid}] }); });
await t('registry join create', assertSucceeds(join(alice,'alice')));
await t('registry join update', assertSucceeds(join(bob,'bob')));
await t('registry get', assertSucceeds(getDoc(doc(bob,'flightRegistry/LH325_2026-12-27'))));
await t('registry list denied', assertFails(getDocs(collection(bob,'flightRegistry'))));
await t('registry delete denied', assertFails(deleteDoc(doc(bob,'flightRegistry/LH325_2026-12-27'))));
await t('registry anon denied', assertFails(getDoc(doc(anon,'flightRegistry/LH325_2026-12-27'))));
await t('registry other fields denied', assertFails(updateDoc(doc(bob,'flightRegistry/LH325_2026-12-27'), { flightNumber:'X' })));

// chats
await t('chat existence check by participant', assertSucceeds(getDoc(doc(alice,'chats/alice_bob'))));
await t('chat existence check by outsider denied', assertFails(getDoc(doc(carol,'chats/alice_bob'))));
await t('chat create', assertSucceeds(setDoc(doc(bob,'chats/alice_bob'), { participants:['bob','alice'], messages:[] })));
await t('chat create for others denied', assertFails(setDoc(doc(carol,'chats/alice_x'), { participants:['alice','x'], messages:[] })));
await t('chat create wrong id denied', assertFails(setDoc(doc(carol,'chats/alice_zed'), { participants:['carol','zed'], messages:[] })));
await t('chat send', assertSucceeds(updateDoc(doc(alice,'chats/alice_bob'), { messages: arrayUnion({from:'alice', text:'hi'}) })));
await t('chat read by participant', assertSucceeds(getDoc(doc(bob,'chats/alice_bob'))));
await t('chat read by outsider denied', assertFails(getDoc(doc(carol,'chats/alice_bob'))));
await t('chat read by admin denied', assertFails(getDoc(doc(admin,'chats/alice_bob'))));
await t('chat write by outsider denied', assertFails(updateDoc(doc(carol,'chats/alice_bob'), { messages: [] })));
await t('chat hijack participants denied', assertFails(updateDoc(doc(alice,'chats/alice_bob'), { participants:['alice','carol'] })));
await t('chat list denied', assertFails(getDocs(collection(alice,'chats'))));
console.log(`rules: ${pass} passed, ${fail} failed`);
await env.cleanup(); process.exit(fail?1:0);
