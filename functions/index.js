// LogBook server-side functions.
//
// The website runs entirely in the browser, and a browser can only delete the
// account of the person who is signed in. Removing someone else's sign-in
// account needs Firebase's admin access, which must never be shipped to a
// public site — so that one operation lives here, behind an admin check.

const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { defineSecret } = require('firebase-functions/params');
const nodemailer = require('nodemailer');
const crypto = require('crypto');
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');

initializeApp();

// When App Check is set up for the site (README: "App Check"), put
// ENFORCE_APP_CHECK=true in functions/.env: the functions then refuse calls
// that do not come from the website itself.
const ENFORCE_APP_CHECK = process.env.ENFORCE_APP_CHECK === 'true';

const PRIMARY_ADMIN_EMAIL = 'simone.marras@gmail.com';

// Same key the website uses for the passenger finder (src/utils/flights.js).
const registryKey = (flight) =>
  (flight && flight.flightNumber && flight.date
    ? `${flight.flightNumber}_${flight.date}`.toUpperCase().replace(/[^A-Z0-9_-]/g, '')
    : '');

// Mirrors firestore.rules: the site owner is the designated address confirmed
// by Google; other admins are users the owner flagged, unless they are blocked.
const isPrimary = (auth) => {
  const token = (auth && auth.token) || {};
  return token.email === PRIMARY_ADMIN_EMAIL && token.email_verified === true;
};

const callerIsAdmin = async (db, auth) => {
  if (!auth || !auth.uid) return false;
  if (isPrimary(auth)) return true;
  const snap = await db.doc(`users/${auth.uid}`).get();
  return snap.exists && snap.data().isAdmin === true && snap.data().blocked !== true;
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
exports.deleteUserAccount = onCall({ region: 'us-central1', maxInstances: 2, enforceAppCheck: ENFORCE_APP_CHECK }, async (request) => {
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
  const userData = userSnap.exists ? userSnap.data() : {};
  // Only the site owner can remove another admin.
  if (userData.isAdmin === true && !isPrimary(request.auth)) {
    throw new HttpsError('permission-denied', 'Only the site owner can delete an admin.');
  }

  // The sign-in account goes first, and its sessions are ended, so that a tab
  // the person still has open cannot write the data back while it is removed.
  let accountDeleted = false;
  if (authUser) {
    await getAuth().revokeRefreshTokens(uid);
    await getAuth().deleteUser(uid);
    accountDeleted = true;
  }

  // Passenger-finder entries: one per flight, stored under the user's own id.
  // Preferably found by a query (which also catches entries of flights since
  // removed from the logbook); if its index is not deployed, from the logbook.
  let registryRefs;
  try {
    const found = await db.collectionGroup('passengers').where('uid', '==', uid).get();
    registryRefs = found.docs.map(d => d.ref).filter(ref => ref.id === uid && ref.path.startsWith('flightRegistry/'));
  } catch {
    const flights = Array.isArray(userData.flights) ? userData.flights : [];
    const keys = [...new Set(flights.map(registryKey).filter(Boolean))];
    registryRefs = keys.map(key => db.doc(`flightRegistry/${key}/passengers/${uid}`));
  }

  // Private chats this user took part in (their messages go with them).
  const chats = await db.collection('chats').where('participants', 'array-contains', uid).get();

  await deleteInBatches(db, [...registryRefs, ...chats.docs.map(d => d.ref), db.doc(`publicStats/${uid}`), db.doc(`mailLimits/${uid}`), db.doc(`emailConfirmations/${uid}`), db.doc(`registryQuota/${uid}`), userRef]);

  return {
    accountDeleted,
    logbookDeleted: userSnap.exists,
    registryEntries: registryRefs.length,
    chats: chats.size,
  };
});


// ─── Confirmation email with a button ───────────────────────────────────────
//
// Firebase's built-in confirmation email is plain and its text cannot be
// changed. This function sends the same one-time link in a formatted email,
// through the mail account configured in two secrets:
//
//   npx firebase functions:secrets:set SMTP_USER   (the sending address / login)
//   npx firebase functions:secrets:set SMTP_PASS   (its app password or SMTP key)
//
// Gmail is assumed (smtp.gmail.com:465); another provider is set with
// SMTP_HOST / SMTP_PORT / SMTP_FROM in functions/.env. The link leads straight
// to the site, which confirms the address and opens the logbook.

const SMTP_USER = defineSecret('SMTP_USER');
const SMTP_PASS = defineSecret('SMTP_PASS');

// The first address is the one used when a request names none of them. The
// GitHub address stays accepted: it forwards to the domain.
const SITE_URLS = ['https://www.youlog.fly/', 'https://youlog.fly/', 'https://smarras79.github.io/LogBook/', 'http://localhost:3000/LogBook/', 'http://localhost:5173/'];
// To move again, put SITE_URL=https://your.domain/ in functions/.env.
if (/^https:\/\/[a-z0-9.-]+\/([\w-]+\/)*$/i.test(process.env.SITE_URL || '')) SITE_URLS.unshift(process.env.SITE_URL);
if (process.env.FUNCTIONS_EMULATOR === 'true') SITE_URLS.push('http://localhost:4173/LogBook/');

const CONFIRM_VALID_MS = 24 * 60 * 60 * 1000;   // a confirmation link works for one day
const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');

const RESEND_WAIT_MS = 15000;   // same wait the website shows on its button
const MAX_EMAILS_PER_DAY = 8;

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

const confirmationEmail = (link) => {
  const href = escapeHtml(link);
  const text = [
    'Welcome to LogBook!',
    '',
    'Confirm your email address by opening this link:',
    link,
    '',
    'The link opens LogBook directly. If you did not create a LogBook account, you can ignore this email.',
  ].join('\n');
  const html = `<!doctype html>
<html><body style="margin:0;padding:0;background:#f1f5f9;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:32px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:14px;font-family:Arial,Helvetica,sans-serif;color:#1e293b;">
<tr><td style="padding:32px 32px 8px 32px;font-size:22px;font-weight:bold;">Welcome to LogBook ✈</td></tr>
<tr><td style="padding:8px 32px 24px 32px;font-size:15px;line-height:22px;">Please confirm that this is your email address. One click, and your logbook opens.</td></tr>
<tr><td align="center" style="padding:0 32px 28px 32px;">
<a href="${href}" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;font-size:16px;font-weight:bold;padding:14px 32px;border-radius:10px;">Confirm my email</a>
</td></tr>
<tr><td style="padding:0 32px 32px 32px;font-size:12px;line-height:18px;color:#64748b;">If the button does not work, copy this address into your browser:<br><a href="${href}" style="color:#4f46e5;word-break:break-all;">${href}</a><br><br>If you did not create a LogBook account, you can ignore this email.</td></tr>
</table>
</td></tr>
</table>
</body></html>`;
  return { subject: 'Confirm your email for LogBook', text, html };
};

exports.sendVerificationEmail = onCall({ region: 'us-central1', maxInstances: 3, secrets: [SMTP_USER, SMTP_PASS], enforceAppCheck: ENFORCE_APP_CHECK }, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  const user = await getAuth().getUser(request.auth.uid);
  if (!user.email) throw new HttpsError('failed-precondition', 'This account has no email address.');
  if (user.emailVerified) throw new HttpsError('failed-precondition', 'This address is already confirmed.');

  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = Number(process.env.SMTP_PORT) || 465;
  // Forgiving about how the two secrets were typed: stray spaces or line
  // breaks, an app password with the spaces Google displays it with, a Gmail
  // login without "@gmail.com".
  let smtpUser = String(SMTP_USER.value() || '').trim();
  let smtpPass = String(SMTP_PASS.value() || '').trim();
  if (host === 'smtp.gmail.com') {
    smtpPass = smtpPass.replace(/\s+/g, '');
    if (smtpUser && smtpUser.toLowerCase() !== 'none' && !smtpUser.includes('@')) smtpUser += '@gmail.com';
  }
  // "none" is the placeholder to use while no mail account is set up yet.
  const unset = (value) => !value || value.trim().toLowerCase() === 'none';
  if (unset(smtpUser) || unset(smtpPass)) throw new HttpsError('unavailable', 'Email sending is not set up.');

  // Limit how often one account can make the site send email.
  const db = getFirestore();
  const limitRef = db.doc(`mailLimits/${user.uid}`);
  const now = Date.now();
  const today = new Date(now).toISOString().slice(0, 10);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(limitRef);
    const data = snap.exists ? snap.data() : {};
    const count = data.day === today ? (data.count || 0) : 0;
    if (data.lastSentAt && now - data.lastSentAt < RESEND_WAIT_MS) throw new HttpsError('resource-exhausted', 'Please wait a few seconds before asking for another email.');
    if (count >= MAX_EMAILS_PER_DAY) throw new HttpsError('resource-exhausted', 'Too many confirmation emails today. Please try again tomorrow.');
    tx.set(limitRef, { lastSentAt: now, day: today, count: count + 1 });
  });

  const local = host === '127.0.0.1' || host === 'localhost';
  const transport = nodemailer.createTransport({
    host, port,
    secure: port === 465,
    requireTLS: port !== 465 && !local,   // never send the password or the link unencrypted
    auth: { user: smtpUser, pass: smtpPass },
    connectionTimeout: 10000, socketTimeout: 15000,
  });
  const from = (process.env.SMTP_FROM || smtpUser).trim();
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(from) && !local) {
    console.error('confirmation email not sent: the sending address (SMTP_USER or SMTP_FROM) is not an email address');
    throw new HttpsError('unavailable', 'Email sending is not set up correctly.');
  }

  // Check the mail account before asking Firebase for a link: Firebase allows
  // few links per address, and one used up here would also stop the plain
  // email that the site falls back to when this function cannot send.
  try {
    await transport.verify();
  } catch (e) {
    console.error('confirmation email not sent: the mail account was refused:', (e && e.code) || 'error', 'reply code', (e && e.responseCode) || '?');
    throw new HttpsError('unavailable', 'The mail account could not be used.');
  }

  // The link goes to one of the site's own addresses, never to a caller-chosen one.
  const asked = request.data && request.data.site;
  const site = SITE_URLS.includes(asked) ? asked : SITE_URLS[0];

  // A one-time code of our own (Firebase's link service allows only a few
  // links in a short time and refuses the rest). Only its hash is stored; the
  // code itself exists only in the email. confirmEmail below checks it.
  const token = crypto.randomBytes(32).toString('base64url');
  await db.doc(`emailConfirmations/${user.uid}`).set({
    hash: sha256(token),
    email: user.email,
    expiresAt: now + CONFIRM_VALID_MS,
    wrongTries: 0,
  });
  const link = `${site}?confirm=${user.uid}.${token}`;

  try {
    await transport.sendMail({ from: { name: 'LogBook', address: from }, to: user.email, ...confirmationEmail(link) });
  } catch (e) {
    // (codes only: the server's reply text can contain email addresses)
    console.error('confirmation email not sent:', (e && e.code) || 'error', 'during', (e && e.command) || '?', 'reply code', (e && e.responseCode) || '?');
    throw new HttpsError('unavailable', 'The confirmation email could not be sent.');
  }
  return { sent: true };
});


// Confirms an email address from the code in the emailed button. Needs no
// sign-in: the email is often opened on another device. The code is 256 random
// bits, valid for a day, usable once, and dropped after a few wrong attempts.
exports.confirmEmail = onCall({ region: 'us-central1', maxInstances: 3, enforceAppCheck: ENFORCE_APP_CHECK }, async (request) => {
  const invalid = () => new HttpsError('not-found', 'This confirmation link has expired or was already used.');
  const code = request.data && request.data.code;
  if (typeof code !== 'string' || code.length > 200) throw invalid();
  const dot = code.indexOf('.');
  const uid = code.slice(0, dot);
  const token = code.slice(dot + 1);
  if (dot < 1 || !/^[A-Za-z0-9]{1,128}$/.test(uid) || !/^[A-Za-z0-9_-]{20,100}$/.test(token)) throw invalid();

  const db = getFirestore();
  const ref = db.doc(`emailConfirmations/${uid}`);
  const snap = await ref.get();
  if (!snap.exists) throw invalid();
  const data = snap.data();
  if (!(data.expiresAt > Date.now())) { await ref.delete(); throw invalid(); }

  const given = Buffer.from(sha256(token), 'hex');
  const stored = Buffer.from(String(data.hash || ''), 'hex');
  if (given.length !== stored.length || !crypto.timingSafeEqual(given, stored)) {
    if ((data.wrongTries || 0) >= 9) await ref.delete();
    else await ref.update({ wrongTries: (data.wrongTries || 0) + 1 });
    throw invalid();
  }

  // The code confirms the address it was sent to, nothing else.
  let user;
  try { user = await getAuth().getUser(uid); } catch { await ref.delete(); throw invalid(); }
  if (!user.email || user.email !== data.email) { await ref.delete(); throw invalid(); }
  await getAuth().updateUser(uid, { emailVerified: true });
  await ref.delete();
  return { confirmed: true };
});

// ── Tell the owner when somebody registers ──────────────────────────────────
// Runs in the background when a user's record is first created (that is what
// registering does, with a password or with Google). It sends one short email
// to the owner through the same mail account as the confirmation email: the
// new user's address, how they signed in and when. Nothing about their
// flights or mailbox is included. The address is read from the sign-in
// account, not from the record the browser wrote, and a marker that browsers
// cannot reach makes sure a repeated delivery of the event sends nothing twice.
exports.notifyOwnerOfNewUser = onDocumentCreated(
  { document: 'users/{uid}', region: 'us-central1', maxInstances: 2, timeoutSeconds: 300, secrets: [SMTP_USER, SMTP_PASS] },
  async (event) => {
    const uid = event.params.uid;
    let user;
    try { user = await getAuth().getUser(uid); } catch { return; }   // a record without a sign-in account: nothing to report
    if (!user.email || user.email === PRIMARY_ADMIN_EMAIL) return;

    const host = process.env.SMTP_HOST || 'smtp.gmail.com';
    const port = Number(process.env.SMTP_PORT) || 465;
    let smtpUser = String(SMTP_USER.value() || '').trim();
    let smtpPass = String(SMTP_PASS.value() || '').trim();
    if (host === 'smtp.gmail.com') {
      smtpPass = smtpPass.replace(/\s+/g, '');
      if (smtpUser && smtpUser.toLowerCase() !== 'none' && !smtpUser.includes('@')) smtpUser += '@gmail.com';
    }
    const unset = (value) => !value || value.trim().toLowerCase() === 'none';
    if (unset(smtpUser) || unset(smtpPass)) { console.warn('new-user notice not sent: email sending is not set up'); return; }

    // One notice per account, even if the event is delivered again.
    const marker = getFirestore().doc(`mailLimits/newUser_${uid}`);
    try { await marker.create({ notifiedAt: Date.now() }); } catch { return; }

    const local = host === '127.0.0.1' || host === 'localhost';
    const transport = nodemailer.createTransport({
      host, port,
      secure: port === 465,
      requireTLS: port !== 465 && !local,
      auth: { user: smtpUser, pass: smtpPass },
      connectionTimeout: 10000, socketTimeout: 15000,
    });
    const from = (process.env.SMTP_FROM || smtpUser).trim();
    // Only characters an address can have, so nothing typed at sign-up can add mail headers.
    const address = user.email.replace(/[^\w.+@-]/g, '').slice(0, 254);
    const method = (user.providerData || []).some((p) => p.providerId === 'google.com') ? 'Google' : 'email and password';
    const when = new Date(user.metadata.creationTime || Date.now()).toUTCString();
    const lines = [
      'A new user registered on LogBook.',
      '',
      `Email: ${address}`,
      `Signed up with: ${method}`,
      `When: ${when}`,
      '',
      `Open the admin dashboard to see all users: ${SITE_URLS[0]}`,
    ];
    const send = () => transport.sendMail({
        from: { name: 'LogBook', address: from },
        to: PRIMARY_ADMIN_EMAIL,
        subject: `New LogBook user: ${address}`,
        text: lines.join('\n'),
        html: `<p>A new user registered on LogBook.</p><table cellpadding="4" style="font-family:Arial,Helvetica,sans-serif;font-size:14px;">`
          + `<tr><td><b>Email</b></td><td>${escapeHtml(address)}</td></tr>`
          + `<tr><td><b>Signed up with</b></td><td>${escapeHtml(method)}</td></tr>`
          + `<tr><td><b>When</b></td><td>${escapeHtml(when)}</td></tr></table>`
          + `<p><a href="${SITE_URLS[0]}">Open LogBook</a> and the admin dashboard to see all users.</p>`,
      });
    // The confirmation email signs in to the same mail account at the same
    // moment, and a mail server may turn away the second sign-in. So a refusal
    // is tried again, unless the password is wrong (535). The notice is in no
    // hurry, so it also starts a minute after the sign-up, once the new user's
    // own confirmation email is out of the way.
    const emulator = !!process.env.FUNCTIONS_EMULATOR;
    const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const waits = emulator ? [200, 400] : [30000, 60000];
    await pause(emulator ? 300 : 60000);
    for (let attempt = 0; ; attempt++) {
      try {
        await send();
        return;
      } catch (error) {
        const reply = (error && error.responseCode) || '?';
        const last = attempt >= waits.length || reply === 535;
        console.error(`new-user notice ${last ? 'not sent' : 'will be tried again'}:`, (error && error.code) || 'error', 'reply code', reply);
        if (last) return;
        await pause(waits[attempt]);
      }
    }
  },
);
