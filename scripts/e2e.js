// End-to-end check of the whole Gmail import path in a real browser, with a
// fake Google sign-in and a fake Gmail mailbox (no real account is touched).
//
//   VITE_BASE=/LogBook/ VITE_USE_EMULATORS=1 npx vite build --outDir /tmp/logbook-e2e/LogBook
//   npx firebase emulators:exec --only auth,firestore,functions --project flightlog-82a3c \
//       "node scripts/e2e.js /tmp/logbook-e2e"
//
// It verifies that: only flight-looking emails are ever opened, the airline's
// "(VCE)"-style codes resolve, flights can be added, and nothing but flight
// fields is stored.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');

const root = path.resolve(process.argv[2] || 'e2e-site');
const shots = process.env.E2E_SHOTS || root;
const b64url = (t) => Buffer.from(t, 'utf-8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// ── the fake mailbox ────────────────────────────────────────────────────────
const lufthansaHtml = `<html><body><script type="application/ld+json">${JSON.stringify([{
  '@context': 'http://schema.org', '@type': 'FlightReservation', reservationNumber: '2DZWLX',
  reservationStatus: 'http://schema.org/ReservationConfirmed',
  reservationFor: { '@type': 'Flight', flightNumber: '325', airline: { '@type': 'Airline', name: 'Lufthansa', iataCode: 'LH' },
    departureAirport: { '@type': 'Airport', name: 'Venice', iataCode: '(VCE)' },
    arrivalAirport: { '@type': 'Airport', name: 'Frankfurt', iataCode: '(FRA)' },
    departureTime: '2026-12-27T06:45:00+01:00', arrivalTime: '2026-12-27T08:10:00+01:00' },
}])}</script><p>Dear traveller, card ending 4242 was charged EUR 512.30.</p></body></html>`;
const airCanadaText = `Booking confirmation\nBooking reference: ABC123\n\nFlight AC845\nFrankfurt (FRA) to Montreal (YUL)\nSun 27 Dec 2026  Departs 10:35\nAircraft: Boeing 787-9\nCabin: Economy\n`;
const MAILBOX = [
  { id: 'lh1', from: 'Lufthansa <booking@lufthansa.com>', subject: 'Your booking confirmation', html: lufthansaHtml, labelIds: ['INBOX'] },
  { id: 'ac1', from: 'Air Canada <confirmation@aircanada.ca>', subject: 'Air Canada - Booking Confirmation ABC123', plain: airCanadaText, labelIds: ['INBOX'] },
  { id: 'bank1', from: 'My Bank <statements@mybank.example>', subject: 'Your statement is ready', plain: 'IBAN IT60 X054 2811 1010 0000 0123 456. Balance 10,000.', labelIds: ['INBOX'] },
  { id: 'pers1', from: 'Mum <mum@example.org>', subject: 'Flight home for Christmas?', plain: 'Are you taking the flight VCE to FRA? Call me. Private stuff.', labelIds: ['INBOX'] },
  { id: 'promo1', from: 'Lufthansa <newsletter@lufthansa.com>', subject: 'Fly to New York from 399', plain: 'JFK deals. FRA to JFK from 399.', labelIds: ['INBOX', 'CATEGORY_PROMOTIONS'] },
];
const headersOf = (m) => [{ name: 'From', value: m.from }, { name: 'Subject', value: m.subject }, { name: 'Date', value: 'Tue, 01 Dec 2026 09:00:00 +0000' }];
const fullOf = (m) => ({ id: m.id, labelIds: m.labelIds, internalDate: String(Date.UTC(2026, 11, 1, 9)),
  payload: { mimeType: 'multipart/alternative', headers: headersOf(m), parts: [
    ...(m.plain ? [{ mimeType: 'text/plain', headers: [], body: { data: b64url(m.plain) } }] : []),
    ...(m.html ? [{ mimeType: 'text/html', headers: [], body: { data: b64url(m.html) } }] : []) ] } });

const FAKE_GSI = `window.google = window.google || {}; window.google.accounts = { oauth2: {
  initTokenClient: (cfg) => ({ requestAccessToken: () => setTimeout(() => cfg.callback({ access_token: 'fake-token', scope: cfg.scope }), 50) }),
  hasGrantedAllScopes: () => true,
  revoke: (t, cb) => { window.__revoked = t; if (cb) cb(); } } };`;

const types = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, r) => {
  let p = path.join(root, decodeURIComponent(q.url.split('?')[0]));
  if (p.endsWith('/')) p += 'index.html';
  fs.readFile(p, (e, b) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); r.end(b); } });
}).listen(4173);

const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 }, deviceScaleFactor: Number(process.env.E2E_SCALE) || 1 });
  const errors = [], dialogs = [], opened = { metadata: [], full: [] }, external = [];
  page.on('pageerror', e => errors.push(e.message));
  // (requests this test blocks itself, such as the map script, show up as ERR_FAILED)
  page.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) errors.push(m.text().slice(0, 200)); });
  page.on('dialog', d => { dialogs.push(d.message()); d.accept(); });

  const requestLog = [];
  const msAuth = {}, outlookOpened = [];
  // the Microsoft sign-in window (a pop-up): pretend the person signed in and send it back
  await page.context().route(/login\.microsoftonline\.com\/.*\/authorize/, (route) => {
    const q = new URL(route.request().url()).searchParams;
    msAuth.authorize = { client: q.get('client_id'), scope: q.get('scope'), challenge: q.get('code_challenge'), method: q.get('code_challenge_method'), type: q.get('response_type'), redirect: q.get('redirect_uri') };
    return route.fulfill({ status: 302, headers: { location: `${q.get('redirect_uri')}#code=fake-code&state=${encodeURIComponent(q.get('state'))}` } });
  });
  page.on('request', r => requestLog.push(r.url()));
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (['localhost', '127.0.0.1'].includes(url.hostname)) return route.continue();
    if (url.hostname === 'accounts.google.com') return route.fulfill({ contentType: 'application/javascript', body: FAKE_GSI });
    if (url.hostname === 'login.microsoftonline.com') { // token request of the Outlook sign-in
      const form = new URLSearchParams(route.request().postData() || '');
      msAuth.tokenRequest = { code: form.get('code'), verifier: form.get('code_verifier'), grant: form.get('grant_type'), secret: form.get('client_secret') };
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ access_token: 'ms-token', token_type: 'Bearer', expires_in: 3600 }) });
    }
    if (url.hostname === 'graph.microsoft.com') {
      const json = (o) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(o) });
      if (route.request().headers().authorization !== 'Bearer ms-token') return route.fulfill({ status: 401, body: '{}' });
      const toGraph = (x, withBody) => ({ id: x.id, subject: x.subject, receivedDateTime: '2026-12-01T09:00:00Z', parentFolderId: 'inbox',
        from: { emailAddress: { name: x.from.replace(/\s*<.*$/, ''), address: /<([^>]+)>/.exec(x.from)[1] } },
        ...(withBody ? { body: x.html ? { contentType: 'html', content: x.html } : { contentType: 'text', content: x.plain } } : {}) });
      if (/\/mailFolders\//.test(url.pathname)) return json({ id: url.pathname.split('/').pop() + '-id' });
      const one = /\/messages\/([^/?]+)$/.exec(url.pathname);
      if (one) { outlookOpened.push(one[1]); return json(toGraph(MAILBOX.find(x => x.id === one[1]), true)); }
      return json({ value: MAILBOX.map(x => toGraph(x, false)) });
    }
    if (url.hostname === 'gmail.googleapis.com') {
      const json = (o) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(o) });
      if (route.request().headers().authorization !== 'Bearer fake-token') return route.fulfill({ status: 401, body: '{}' });
      const m = /\/messages\/([^/?]+)/.exec(url.pathname);
      if (!m) return json({ messages: MAILBOX.map(x => ({ id: x.id })), resultSizeEstimate: MAILBOX.length });
      const msg = MAILBOX.find(x => x.id === m[1]);
      if (url.searchParams.get('format') === 'metadata') {
        opened.metadata.push(msg.id);
        return json({ id: msg.id, labelIds: msg.labelIds, payload: { headers: headersOf(msg).slice(0, 2) } });
      }
      opened.full.push(msg.id);
      return json(fullOf(msg));
    }
    external.push(url.hostname);
    return route.abort();
  });

  const shot = (n) => page.screenshot({ path: path.join(shots, `e2e-${n}.png`) });
  const step = process.env.E2E_VERBOSE ? async (n) => { console.log(`[${n}]`, (await page.innerText('body')).replace(/\s+/g, ' ').slice(0, 700)); } : async () => {};

  await page.goto('http://localhost:4173/LogBook/');
  await page.locator('button', { hasText: 'Continue without account' }).click();
  await page.getByRole('button', { name: 'Sign Up', exact: true }).click();
  await page.fill('input[type="email"]', `traveller${Date.now()}@example.com`);
  await page.fill('input[placeholder="Password"]', 'correct-horse-9');
  await page.locator('button[type="submit"]', { hasText: 'Create Account' }).click();
  await page.locator('button', { hasText: /Log ?out|Sign ?out/i }).first().waitFor({ timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1500);
  await step('signed-up'); await shot('1-signed-in');
  check('sign-up works and the logbook opens', !(await page.innerText('body')).includes('Sign in to start your logbook'));

  // ── Security hardening ─────────────────────────────────────────────────
  const csp = await page.evaluate(() => document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content || '');
  check('the page carries a content-security policy', /default-src 'self'/.test(csp) && /object-src 'none'/.test(csp) && !/script-src[^;]*'unsafe-(inline|eval)'/.test(csp));
  const inlineRan = await page.evaluate(() => new Promise((resolve) => {
    window.__injected = false;
    const s = document.createElement('script'); s.textContent = 'window.__injected = true'; document.body.appendChild(s);
    const x = document.createElement('script'); x.src = 'https://evil.example/x.js';
    x.onerror = () => resolve({ inline: window.__injected, remote: 'blocked' }); x.onload = () => resolve({ inline: window.__injected, remote: 'loaded' });
    document.body.appendChild(x);
  }));
  check('an injected inline script does not run', inlineRan.inline === false);
  check('a script from another server is refused before any request is made', inlineRan.remote === 'blocked' && !external.includes('evil.example'), external.join(','));
  check('Google Maps is not loaded on a normal visit', !external.includes('maps.googleapis.com'), external.join(','));
  errors.length = 0; // the two refusals above are logged by the browser on purpose

  check('a new password account is asked to confirm its email, with a spam-folder reminder', (await page.locator('[data-verify-banner]').count()) === 1 && /spam folder/.test(await page.locator('[data-verify-banner]').innerText()));
  const oob = await (await fetch('http://127.0.0.1:9099/emulator/v1/projects/flightlog-82a3c/oobCodes')).json();
  const verifyLink = (oob.oobCodes || []).filter(c => c.requestType === 'VERIFY_EMAIL').pop();
  check('a confirmation email is sent at sign-up', !!verifyLink);
  check('there is no "I\'ve confirmed" button', (await page.locator('[data-verify-banner] button').count()) === 1);
  const resend = page.locator('[data-resend-email]');
  check('"Resend email" waits 15 seconds after the sign-up email', (await resend.isDisabled()) && /Resend email \(\d+s\)/.test(await resend.innerText()), await resend.innerText());
  await page.waitForTimeout(14000);
  check('"Resend email" becomes available again', (await resend.isEnabled()) && (await resend.innerText()).trim() === 'Resend email', await resend.innerText());
  check('the bar stays while the address is unconfirmed', (await page.locator('[data-verify-banner]').count()) === 1);
  if (verifyLink) await fetch(verifyLink.oobLink);
  await page.waitForTimeout(6000);
  check('after opening the emailed link the bar goes away by itself', (await page.locator('[data-verify-banner]').count()) === 0);
  await page.waitForTimeout(4500);

  // the link in the email, pointed at the site itself: a visitor who is not signed in
  // (e.g. opens the email on another device) lands on the sign-in form, already confirmed
  {
    const IDT = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
    const post = async (path, body, headers = {}) => (await fetch(`${IDT}/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })).json();
    const email2 = `second${Date.now()}@example.com`;
    const created = await post('accounts:signUp?key=fake', { email: email2, password: 'correct-horse-9', returnSecureToken: true });
    await post('accounts:sendOobCode?key=fake', { requestType: 'VERIFY_EMAIL', idToken: created.idToken });
    const codes = await (await fetch('http://127.0.0.1:9099/emulator/v1/projects/flightlog-82a3c/oobCodes')).json();
    const mine = (codes.oobCodes || []).filter(c => c.email === email2).pop();
    const linkPage = await (await browser.newContext()).newPage();
    await linkPage.route('**/*', (route) => (['localhost', '127.0.0.1'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
    await linkPage.goto(`http://localhost:4173/LogBook/?mode=verifyEmail&oobCode=${encodeURIComponent(mine ? mine.oobCode : 'none')}`);
    await linkPage.locator('[data-app-toast]').first().waitFor({ timeout: 10000 }).catch(() => {});
    const linkText = (await linkPage.innerText('body')).replace(/\s+/g, ' ');
    const looked = await post('accounts:lookup', { localId: [created.localId] }, { Authorization: 'Bearer owner' });
    check('opening the emailed link on the site confirms the address', looked.users && looked.users[0].emailVerified === true);
    check('…and leads straight to the sign-in form', /Email confirmed/.test(linkText) && (await linkPage.locator('input[type="email"]').count()) === 1 && (await linkPage.locator('input[placeholder="Password"]').count()) === 1, linkText.slice(0, 200));
    check('the one-time code is removed from the address bar', !/oobCode|mode=/.test(linkPage.url()), linkPage.url());
    await linkPage.goto('http://localhost:4173/LogBook/?mode=verifyEmail&oobCode=used-or-invalid');
    await linkPage.locator('[data-app-dialog]').waitFor({ timeout: 10000 }).catch(() => {});
    check('a used or invalid link is explained', /expired or was already used/.test(await linkPage.locator('[data-app-dialog]').innerText().catch(() => '')));
    // the site's own button email uses "?confirm=<code>", checked by the server function
    await linkPage.goto('http://localhost:4173/LogBook/?confirm=someone.' + 'A'.repeat(43));
    await linkPage.locator('[data-app-dialog]').waitFor({ timeout: 15000 }).catch(() => {});
    check('a wrong code from a button email is refused and explained', /expired or was already used/.test(await linkPage.locator('[data-app-dialog]').innerText().catch(() => '')));
    check('…and removed from the address bar', !/confirm=/.test(linkPage.url()), linkPage.url());
    await linkPage.context().close();
  }

  // ── Admin dashboard: Delete removes the sign-in account too, and says so ──
  {
    const IDT = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
    const OWNER = { Authorization: 'Bearer owner', 'content-type': 'application/json' };
    const post = async (url, body, headers = { 'content-type': 'application/json' }) => (await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) })).json();
    const newAccount = async (email) => {
      const a = await post(`${IDT}/accounts:signUp?key=fake`, { email, password: 'correct-horse-9', returnSecureToken: true });
      await post(`${IDT}/projects/flightlog-82a3c/accounts:update`, { localId: a.localId, emailVerified: true }, OWNER);
      return a.localId;
    };
    const accountExists = async (uid) => ((await post(`${IDT}/projects/flightlog-82a3c/accounts:lookup`, { localId: [uid] }, OWNER)).users || []).length === 1;
    const DOCS2 = 'http://127.0.0.1:8085/v1/projects/flightlog-82a3c/databases/(default)/documents';
    const docExists = async (p) => (await fetch(`${DOCS2}/${p}`, { headers: OWNER })).status === 200;
    const victimEmail = `leaving${Date.now()}@example.com`;
    const ownerUid = await newAccount('simone.marras@gmail.com');
    const victim = await newAccount(victimEmail);
    await fetch(`${DOCS2}/users?documentId=${victim}`, { method: 'POST', headers: OWNER, body: JSON.stringify({ fields: {
      email: { stringValue: victimEmail }, nickname: { stringValue: 'Leaving' }, isAdmin: { booleanValue: false }, blocked: { booleanValue: false },
      // a deliberately malformed logbook: it must not break the admin's list
      flights: { arrayValue: { values: [{ nullValue: null }, { mapValue: { fields: { id: { stringValue: '1' }, legs: { arrayValue: { values: [{ nullValue: null }] } } } } }] } } } }) });

    const adminPage = await (await browser.newContext()).newPage();
    // E2E_THEME=light takes the admin screenshots in the day style
    if (process.env.E2E_THEME) await adminPage.addInitScript((t) => { try { localStorage.setItem('theme', t); } catch { /* ignore */ } }, process.env.E2E_THEME);
    await adminPage.route('**/*', (route) => (['localhost', '127.0.0.1'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
    await adminPage.goto('http://localhost:4173/LogBook/');
    await adminPage.locator('button', { hasText: 'Continue without account' }).click();
    await adminPage.getByRole('button', { name: 'Log In', exact: true }).click();
    await adminPage.fill('input[type="email"]', 'simone.marras@gmail.com');
    await adminPage.fill('input[placeholder="Password"]', 'correct-horse-9');
    await adminPage.locator('button[type="submit"]').click();
    await adminPage.locator('button[title="Admin Dashboard"]').waitFor({ timeout: 15000 }).catch(() => {});
    check('the site owner sees the admin button', (await adminPage.locator('button[title="Admin Dashboard"]').count()) === 1);
    {
      const ownerDoc = await (await fetch(`${DOCS2}/users/${ownerUid}`, { headers: OWNER })).json();
      const f = ownerDoc.fields || {};
      check('a confirmed account is secured at its first sign-in (older sessions are shut out)', Number(f.validSince && f.validSince.integerValue) > 1600000000 && f.createdVerified && f.createdVerified.booleanValue === true, JSON.stringify(Object.keys(f)));
    }
    await adminPage.locator('button[title="Admin Dashboard"]').click();
    await adminPage.locator('button[title="Delete user"]').first().waitFor({ timeout: 10000 }).catch(() => {});
    await adminPage.screenshot({ path: path.join(shots, 'e2e-admin-list.png') });
    await adminPage.fill('input[placeholder^="Search by email"]', victimEmail);
    await adminPage.locator('button[title="Delete user"]').first().waitFor({ timeout: 10000 }).catch(() => {});
    check('the user list loads even with a malformed logbook in it', (await adminPage.locator('button[title="Delete user"]').count()) === 1, (await adminPage.innerText('body')).replace(/\s+/g, ' ').slice(0, 300));
    await adminPage.locator('button[title="Delete user"]').click();
    await adminPage.getByRole('button', { name: 'Confirm', exact: true }).click();
    await adminPage.locator('[data-admin-toast]').waitFor({ timeout: 20000 }).catch(() => {});
    const adminToast = await adminPage.locator('[data-admin-toast]').innerText().catch(() => '');
    await adminPage.screenshot({ path: path.join(shots, 'e2e-admin-delete.png') });
    check('Delete reports that the sign-in account was removed', /including the sign-in account/.test(adminToast), adminToast);
    check('…the sign-in account is really gone', !(await accountExists(victim)));
    check('…and so is the logbook', !(await docExists(`users/${victim}`)));
    check('…and the user disappears from the list', (await adminPage.locator('button[title="Delete user"]').count()) === 0);
    await adminPage.context().close();
  }

  const framePage = await browser.newPage();
  await framePage.route('**/*', (route) => (['localhost', '127.0.0.1'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  await framePage.goto('http://127.0.0.1:4173/LogBook/privacy.html');
  await framePage.setContent('<iframe id="f" src="http://localhost:4173/LogBook/" width="900" height="600"></iframe>');
  const framed = framePage.frameLocator('#f');
  await framed.locator('[data-framed]').waitFor({ timeout: 8000 }).catch(() => {});
  check('the site refuses to run inside another page', (await framed.locator('[data-framed]').count()) === 1 && (await framed.locator('button').count()) === 0);
  await framePage.close();

  // ── Paste / drop import for other mail providers ─────────────────────────
  const requestsBefore = requestLog.length;
  await page.locator('button', { hasText: 'Other email' }).click();
  const pasteDialog = page.locator('[data-paste-import]');
  await pasteDialog.waitFor({ timeout: 5000 });
  await shot('1b-paste-dialog');
  await pasteDialog.locator('textarea').fill('Hi Jane, lunch on Friday? Card ending 4242.');
  await pasteDialog.locator('button', { hasText: 'Find flights' }).click();
  await page.locator('[data-app-dialog]').waitFor({ timeout: 5000 }).catch(() => {});
  check('pasting something that is not a booking says so', /No flight found/.test(await page.locator('[data-app-dialog]').innerText().catch(() => '')));
  await page.locator('[data-app-dialog] button').last().click();
  await pasteDialog.locator('textarea').fill('Your booking is confirmed\nBooking reference: K7PQ2M  Passenger: Jane Doe\nBritish Airways flight BA 117\nLondon (LHR) to New York (JFK)\nWednesday, 4 March 2026  Departs 08:25\nTotal paid: GBP 512.30  Visa ending 4242');
  await pasteDialog.locator('[data-paste-import-files]').setInputFiles([
    { name: 'iberia.eml', mimeType: 'message/rfc822', buffer: Buffer.from('From: Iberia <reservas@iberia.com>\r\nSubject: =?UTF-8?Q?Confirmaci=C3=B3n_de_reserva?=\r\nDate: Mon, 3 Nov 2025 10:00:00 +0100\r\nContent-Type: text/plain; charset=iso-8859-1\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\nVuelo IB 3170 Madrid (MAD) a Barcelona (BCN) el 12 de enero, salida 07:30. Tarjeta 4242.\r\n', 'latin1') },
    { name: 'ticket.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') },
  ]);
  await page.waitForTimeout(500);
  check('a file that is not an email is refused with an explanation', /ticket\.pdf: PDF files cannot be read/.test(await pasteDialog.innerText()));
  await pasteDialog.locator('button', { hasText: 'Find flights' }).click();
  await page.locator('#import-title').waitFor({ timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(500);
  const pasteBody = await page.innerText('body');
  await shot('1c-paste-results');
  check('pasted text and a dropped .eml file both yield their flight', /LHR\s*→\s*JFK/.test(pasteBody) && /MAD\s*→\s*BCN/.test(pasteBody) && /BA\s?117/.test(pasteBody) && /IB\s?3170/.test(pasteBody));
  check('the year of the .eml flight comes from the email date', /2026-01-12|Jan(uary)? 12,? 2026|12 Jan(uary)? 2026/.test(pasteBody), pasteBody.match(/\d{4}-\d\d-\d\d|\w{3,9} \d{1,2},? \d{4}/g)?.join(' | '));
  check('no name, price, card or booking reference is shown', !/4242|512\.30|K7PQ2M|Jane/.test(pasteBody));
  const duringPaste = requestLog.slice(requestsBefore).filter(u => !/^http:\/\/localhost:4173\//.test(u));
  check('reading a pasted email sends nothing anywhere', duringPaste.length === 0, duringPaste.join(', '));
  await page.locator('[aria-label="Close"], #import-title ~ button').first().click();
  await page.waitForTimeout(300);
  check('the results can be closed without adding anything', (await page.locator('#import-title').count()) === 0);

  // ── Outlook mailbox link ─────────────────────────────────────────────────
  check('the header offers the Outlook search next to Gmail', (await page.locator('[data-outlook-header]').count()) === 1);
  await page.locator('button', { hasText: 'Other email' }).click();
  await page.locator('[data-outlook-option] button').click();
  await page.locator('#gmail-range-title').waitFor({ timeout: 5000 });
  check('the Outlook option opens the date-range dialog', /Find flights in Outlook/.test(await page.innerText('#gmail-range-title')));
  await page.locator('button[type="submit"]', { hasText: 'Search' }).click();
  await page.locator('#import-title').waitFor({ timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(500);
  const outlookBody = await page.innerText('body');
  await shot('1d-outlook-results');
  check('Outlook sign-in asks for read-only mail access with PKCE and no secret',
    msAuth.authorize && msAuth.authorize.client === 'fake-ms-client' && msAuth.authorize.scope === 'https://graph.microsoft.com/Mail.Read' &&
    msAuth.authorize.method === 'S256' && !!msAuth.authorize.challenge && msAuth.authorize.type === 'code' && /\/LogBook\/ms-auth\.html$/.test(msAuth.authorize.redirect) &&
    msAuth.tokenRequest && msAuth.tokenRequest.code === 'fake-code' && !!msAuth.tokenRequest.verifier && msAuth.tokenRequest.secret === null, JSON.stringify(msAuth));
  check('the Outlook scan finds both flights', /VCE\s*→\s*FRA/.test(outlookBody) && /FRA\s*→\s*YUL/.test(outlookBody));
  check('Outlook: only airline emails were opened', JSON.stringify([...new Set(outlookOpened)].sort()) === JSON.stringify(['ac1', 'lh1']), outlookOpened.join(', '));
  check('Outlook: no card or booking data is shown', !/4242|512\.30|2DZWLX|ABC123/.test(outlookBody));
  const tokenLeft = await page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage), document.cookie]).includes('ms-token'));
  check('the Microsoft token is not stored anywhere', tokenLeft === false);
  await page.locator('[aria-label="Close"], #import-title ~ button').first().click();
  await page.waitForTimeout(300);

  // ── Gmail import ──────────────────────────────────────────────────────────
  await page.locator('button', { hasText: 'Add from Gmail' }).click();
  await page.waitForTimeout(500);
  await step('range'); await shot('2-date-range');
  const dates = page.locator('input[type="date"]');
  await dates.nth(0).fill('2026-01-01'); await dates.nth(1).fill('2026-12-28');
  await page.locator('button', { hasText: /Search|Find/ }).last().click();
  await page.locator('text=/FRA/').first().waitFor({ timeout: 20000 });
  await page.waitForTimeout(500);
  await step('suggestions'); await shot('3-suggestions');
  const body = await page.innerText('body');
  check('finds the Lufthansa flight with clean codes', /VCE\s*→\s*FRA/.test(body) && !body.includes('(VCE)'), '');
  check('finds the Air Canada flight', /FRA\s*→\s*YUL/.test(body));
  const fullSet = [...new Set(opened.full)].sort();
  check('only airline emails were opened', JSON.stringify(fullSet) === JSON.stringify(['ac1', 'lh1']), `opened: ${fullSet.join(', ')}`);
  check('bank, personal and promo emails were never opened', !['bank1', 'pers1', 'promo1'].some(id => opened.full.includes(id)));
  check('the Google token is revoked after the scan', (await page.evaluate(() => window.__revoked)) === 'fake-token');
  check('no card or booking data is shown', !/4242|512\.30|2DZWLX|ABC123/.test(body));

  // add the first suggestion by itself, then the rest with "Add all"
  const firstAdd = page.getByRole('button', { name: 'Add', exact: true }).first();
  if (await firstAdd.count()) { await firstAdd.click(); await page.waitForTimeout(2500); }
  const addAll = page.locator('[data-add-all]');
  const addAllLabel = (await addAll.count()) ? await addAll.innerText() : '';
  const leftBefore = await page.getByRole('button', { name: 'Add', exact: true }).count();
  if (await addAll.count()) await addAll.click();
  await page.locator('[data-add-all-status]', { hasText: 'added to your logbook' }).waitFor({ timeout: 30000 }).catch(() => {});
  const addAllStatus = await page.locator('[data-add-all-status]').innerText().catch(() => '');
  check('"Add all" adds every remaining found flight in one click', leftBefore > 0 && addAllLabel === `Add all (${leftBefore})` && new RegExp(`^${leftBefore} of ${leftBefore} added`).test(addAllStatus)
    && (await page.getByRole('button', { name: 'Add', exact: true }).count()) === 0, `${addAllLabel} / ${addAllStatus}`);
  check('each imported flight is confirmed', (await page.locator('[data-app-toast]').count()) >= 1, (await page.locator('[data-app-toast]').allInnerTexts()).join(' | ').replace(/\n/g, ' '));
  await step('added'); await shot('4-added');
  check('no airport warning while adding the found flights', (await page.locator('[data-app-dialog]').count()) === 0 && dialogs.length === 0, dialogs.join(' | '));
  const close = page.locator('button[aria-label="Close"]').first();
  if (await close.count()) await close.click();
  await page.waitForTimeout(2500);
  await step('list'); await shot('5-logbook');

  // ── what was stored ───────────────────────────────────────────────────────
  const stored = await page.evaluate(async () => {
    const dbs = await indexedDB.databases();
    const name = dbs.map(d => d.name).find(n => n && n.startsWith('firebaseLocalStorageDb'));
    const user = await new Promise((res) => { const rq = indexedDB.open(name); rq.onsuccess = () => {
      const g = rq.result.transaction('firebaseLocalStorage').objectStore('firebaseLocalStorage').getAll(); g.onsuccess = () => res(g.result[0].value); }; });
    const r = await fetch(`http://127.0.0.1:8085/v1/projects/flightlog-82a3c/databases/(default)/documents/users/${user.uid}`,
      { headers: { Authorization: `Bearer ${user.stsTokenManager.accessToken}` } });
    return r.text();
  });
  const flightsStored = (stored.match(/"flightNumber"/g) || []).length;
  check('both flights are saved to the account', flightsStored >= 2 && stored.includes('LH325') && stored.includes('AC845'), `${flightsStored} flight(s)`);
  check('nothing from the emails is stored except flight fields', !/4242|512\.30|2DZWLX|ABC123|snippet|confirmationNumber|Dear traveller|subject/i.test(stored));
  if (process.env.E2E_VERBOSE) console.log('[stored keys]', [...new Set(stored.match(/"[A-Za-z]+": \{/g) || [])].join(' '));
  check('airports resolved (coordinates and countries stored)', /"Italy"/.test(stored) && /"Canada"/.test(stored) && /"distance"/.test(stored));

  // ── the privacy policy is linked from the site and says what Google requires ──
  {
    const policyLink = page.locator('[data-site-footer] a', { hasText: 'Privacy Policy' });
    const href = (await policyLink.count()) ? await policyLink.first().getAttribute('href') : '';
    const policy = href ? await (await page.request.get(new URL(href, page.url()).toString())).text() : '';
    check('the site links to the privacy policy', /privacy\.html$/.test(href || ''), href);
    check('the policy carries the Google Limited Use statement', /Google API Services User Data Policy<\/a>, including the Limited Use requirements/.test(policy) && /gmail\.readonly/.test(policy));
    const termsLink = await page.locator('[data-site-footer] a', { hasText: 'Terms of Service' }).count();
    check('the site links to the terms of service', termsLink === 1);
    const terms = await (await page.request.get(new URL('terms.html', page.url()).toString())).text();
    check('the terms disclaim warranties and limit liability', /PROVIDED "AS IS" AND "AS AVAILABLE"/.test(terms) && /Limitation of Liability/.test(terms) && /indemnify and hold harmless/.test(terms));
  }

  // ── frequent-flyer card: by hand, then from a pasted statement ──
  {
    await page.locator('[data-loyalty-add]').hover();
    await page.waitForTimeout(300);
    const tip = page.locator('[data-loyalty-tip]');
    check('hovering "Add programme" explains why accounts are not fetched automatically', (await tip.isVisible()) && /do not allow other websites/.test(await tip.innerText()));
    await page.screenshot({ path: path.join(shots, 'e2e-loyalty-tip.png') });
    await page.locator('[data-loyalty-add]').click();
    await page.selectOption('#loyalty-program', 'united');
    await page.fill('#loyalty-number', 'AB123456');
    await page.fill('#loyalty-balance', '1000');
    await page.locator('[data-loyalty-dialog] button[type="submit"]').click();
    const card = page.locator('[data-loyalty-card="united"]');
    await card.waitFor({ timeout: 10000 }).catch(() => {});
    const first = (await card.innerText().catch(() => ''));
    check('a frequent-flyer card is saved with its logo and balance, the member number masked', /MileagePlus/.test(first) && /1,000/.test(first) && !/AB123456/.test(first) && (await card.locator('[data-loyalty-logo] svg path').count()) === 1, first.replace(/\s+/g, ' ').slice(0, 120));

    await card.locator('[data-loyalty-update]').click();
    await page.fill('#loyalty-statement', [
      'MileagePlus account summary', 'Premier Gold', 'Miles balance: 84,312',
      '11/02/2026  UA1549 EWR-SFO  2,565 miles',
      '10/20/2026  Chase Explorer Card purchases  1,204 miles',
    ].join('\n'));
    await page.locator('[data-loyalty-read]').click();
    const note = await page.locator('[data-loyalty-read-note]').innerText().catch(() => '');
    check('a pasted statement is read and non-flight lines are ignored', /84,312/.test(note) && /Premier Gold/.test(note) && /1 flight line/.test(note) && /Other activity \(1 line\) was ignored/.test(note), note);
    await page.locator('[data-loyalty-dialog] button[type="submit"]').click();
    await page.locator('[data-loyalty-dialog]').waitFor({ state: 'detached', timeout: 10000 }).catch(() => {});
    const second = await card.innerText().catch(() => '');
    check('the card shows the statement balance, status and flight', /84,312/.test(second) && /Premier Gold/.test(second) && /UA1549/.test(second) && !/Explorer|1,204/.test(second) && /Star Alliance Gold/.test(second), second.replace(/\s+/g, ' ').slice(0, 160));
    await page.screenshot({ path: path.join(shots, 'e2e-loyalty.png') });
    await page.reload();
    await card.waitFor({ timeout: 15000 }).catch(() => {});
    check('the frequent-flyer card is still there after a reload', /84,312/.test(await card.innerText().catch(() => '')));
  }

  // ── credit-card rewards: a points balance only ──
  {
    await page.locator('[data-card-add]').hover();
    await page.waitForTimeout(300);
    check('hovering the card "Add programme" explains why banks are not connected', (await page.locator('[data-card-tip]').isVisible()) && /never your full card number/.test(await page.locator('[data-card-tip]').innerText()));
    await page.locator('[data-card-add]').click();
    await page.selectOption('#card-product', 'chase|__other');
    await page.locator('#card-name').pressSequentially('Sapphire 4111111111111111 Preferred');
    const typedName = await page.inputValue('#card-name');
    await page.selectOption('#card-product', 'chase|Sapphire Preferred');
    const autoFee = `${await page.inputValue('#card-fee')}|${await page.locator('[data-card-fee-note]').innerText()}`;
    const opened = new Date(); opened.setFullYear(opened.getFullYear() - 2); opened.setDate(opened.getDate() + 20);
    await page.fill('#card-opened', `${opened.getFullYear()}-${String(opened.getMonth() + 1).padStart(2, '0')}-${String(opened.getDate()).padStart(2, '0')}`);
    await page.fill('#card-balance', '120000');
    await page.locator('[data-card-dialog] button[type="submit"]').click();
    const rewards = page.locator('[data-card-rewards-card="chase"]').first();
    await rewards.waitFor({ timeout: 10000 }).catch(() => {});
    const text = await rewards.innerText().catch(() => '');
    check('a card rewards programme is saved with its balance, and digits cannot be typed into the card name', !/\d/.test(typedName) && /Ultimate Rewards/i.test(text) && /Chase Sapphire Preferred/.test(text) && /120,000/.test(text) && !/4111/.test(text), typedName);
    const renewalText = await rewards.locator('[data-card-renewal]').innerText().catch(() => '');
    check('the fee is detected when its field is left blank, and the card counts the days to renewal', /^\|Leave the fee blank to auto-detect it: this card is listed at \$95 a year/.test(autoFee) && /\$95 annual fee renews in 20 days/.test(renewalText) && /ff-renewal-warn/.test(await rewards.locator('[data-card-renewal]').getAttribute('class')), `${autoFee} / ${renewalText}`);
    check('the card shows the airline programmes its points can move to', /MileagePlus/.test(text) && /Aeroplan/.test(text));
    const partners = page.locator('[data-loyalty-card="united"] [data-loyalty-card-partner]');
    const partnerText = await page.locator('[data-loyalty-card="united"] [data-loyalty-cards]').innerText().catch(() => '');
    check('an airline card lists the card programmes that transfer to it, and marks the user\'s own', (await partners.count()) === 2 && /Chase/.test(partnerText) && /Bilt/.test(partnerText)
      && (await page.locator('[data-loyalty-card="united"] [data-loyalty-card-partner="chase"].ff-bank-mine').count()) === 1, partnerText);
    // a second card of the same programme, told apart by its last four digits
    await page.locator('[data-card-add]').click();
    await page.selectOption('#card-product', 'chase|Sapphire Reserve');
    await page.locator('#card-last4').pressSequentially('4111111111111111');
    const typedLast4 = await page.inputValue('#card-last4');
    await page.locator('[data-card-dialog] button[type="submit"]').click();
    await page.locator('[data-card-dialog]').waitFor({ state: 'detached', timeout: 10000 }).catch(() => {});
    const chaseCards = page.locator('[data-card-rewards-card="chase"]');
    const secondText = await chaseCards.nth(1).innerText().catch(() => '');
    check('the same programme can be added twice, and only four digits of a card number are kept', (await chaseCards.count()) === 2 && typedLast4 === '4111' && /Chase Sapphire Reserve\s*····4111/.test(secondText) && /\$795 \/ yr/.test(secondText) && !/41111/.test(secondText), `${typedLast4} / ${secondText.slice(0, 80)}`);
    // every issuer's cards are in the list, and picking one fills in its fee
    await page.locator('[data-card-add]').click();
    const options = await page.locator('#card-product option').allInnerTexts();
    await page.selectOption('#card-product', 'citi|Strata Premier');
    const citiFee = (/listed at \$(\d+) a year/.exec(await page.locator('[data-card-fee-note]').innerText()) || [])[1];
    await page.selectOption('#card-product', 'citi|__other');
    await page.locator('#card-name').fill('Citi Strata Premier');
    await page.locator('[data-card-dialog] button[type="submit"]').click();
    const citi = page.locator('[data-card-rewards-card="citi"]');
    await citi.waitFor({ timeout: 10000 }).catch(() => {});
    const citiText = await citi.innerText().catch(() => '');
    check('Citi Strata Premier is in the list with its fee, and a hand-typed name still finds the fee', options.some(o => /Citi Strata Premier · \$95 a year/.test(o)) && citiFee === '95' && /Citi Strata Premier/.test(citiText) && /\$95 \/ yr/.test(citiText), `${options.length} options, fee ${citiFee}, ${citiText.replace(/\s+/g, ' ').slice(0, 80)}`);
    // a hotel programme and its co-branded card
    await page.locator('[data-loyalty-add]').click();
    const groups = await page.locator('#loyalty-program optgroup').evaluateAll(els => els.map(e => e.label));
    await page.selectOption('#loyalty-program', 'hyatt');
    await page.selectOption('#loyalty-status', 'Globalist');
    await page.fill('#loyalty-balance', '55000');
    await page.locator('[data-loyalty-dialog] button[type="submit"]').click();
    const hyatt = page.locator('[data-loyalty-card="hyatt"]');
    await hyatt.waitFor({ timeout: 10000 }).catch(() => {});
    const hyattText = await hyatt.innerText().catch(() => '');
    await page.locator('[data-card-add]').click();
    await page.selectOption('#card-product', 'cb_hyatt|World of Hyatt Card');
    await page.locator('[data-card-dialog] button[type="submit"]').click();
    const hyattCard = page.locator('[data-card-rewards-card="cb_hyatt"]');
    await hyattCard.waitFor({ timeout: 10000 }).catch(() => {});
    const hyattCardText = await hyattCard.innerText().catch(() => '');
    check('a hotel programme can be added, lists the cards that transfer to it, and its co-branded card shows the fee and balance', groups.join() === 'Airlines,Hotels' && /World of Hyatt/i.test(hyattText) && /55,000/.test(hyattText) && /Globalist status with Hyatt/.test(hyattText) && /Chase/.test(hyattText) && /Bilt/.test(hyattText)
      && /\$95 \/ yr/.test(hyattCardText) && /55,000/.test(hyattCardText), `${groups.join()} / ${hyattText.replace(/\s+/g, ' ').slice(0, 120)}`);
    // logos: drawn marks replace initials where an open icon set has one
    const citiLogo = await page.locator('[data-card-rewards-card="citi"] .ff-logo svg').count();
    const transferLogos = await page.locator('[data-loyalty-card="hyatt"] [data-loyalty-card-partner="bilt"] svg').count();
    check('Citi and Bilt show a logo and no longer initials', citiLogo === 1 && transferLogos === 1 && (await page.locator('[data-card-rewards-card="citi"] .ff-logo-text').count()) === 0);
    // a card that is not in the list, entered by hand
    await page.locator('[data-card-add]').click();
    const lastOption = (await page.locator('#card-product option').allInnerTexts()).pop();
    await page.selectOption('#card-product', 'other|__other');
    await page.locator('#card-name').fill('Credit Union Travel');
    await page.fill('#card-fee', '49');
    await page.locator('[data-card-dialog] button[type="submit"]').click();
    const otherCard = page.locator('[data-card-rewards-card="other"]');
    await otherCard.waitFor({ timeout: 10000 }).catch(() => {});
    const otherText = await otherCard.innerText().catch(() => '');
    check('"Other" at the end of the list adds a card by hand with its own name and fee', /^Other/.test(lastOption) && /Credit Union Travel/.test(otherText) && /\$49 \/ yr/.test(otherText) && !/Go to my account/.test(otherText), `${lastOption} / ${otherText.replace(/\s+/g, ' ').slice(0, 80)}`);
    // an airline co-branded card: no balance field, and the airline's own balance is shown
    await page.locator('[data-card-add]').click();
    await page.selectOption('#card-product', 'cb_united|United Quest Card');
    const noBalanceField = (await page.locator('#card-balance').count()) === 0 && (await page.locator('[data-card-direct-note]').count()) === 1;
    await page.locator('[data-card-dialog] button[type="submit"]').click();
    const cobrand = page.locator('[data-card-rewards-card="cb_united"]');
    await cobrand.waitFor({ timeout: 10000 }).catch(() => {});
    const cobrandText = await cobrand.innerText().catch(() => '');
    check('an airline co-branded card shows its fee and the airline balance it earns into', noBalanceField && /United Quest Card/.test(cobrandText) && /\$350 \/ yr/.test(cobrandText) && /84,312/.test(cobrandText) && /Earns MileagePlus miles directly/.test(cobrandText), cobrandText.replace(/\s+/g, ' ').slice(0, 160));
    await page.screenshot({ path: path.join(shots, 'e2e-card-rewards.png') });
  }

  // ── the flight list changes colour with the way it is organized ──
  {
    const table = page.locator('[data-flight-table]');
    const colours = {};
    for (const key of ['Country', 'Continent', 'Date']) {
      await page.locator('.pill', { hasText: new RegExp(`^${key}$`) }).click();
      await page.waitForTimeout(150);
      colours[key] = await table.evaluate(el => getComputedStyle(el).backgroundColor);
      await table.screenshot({ path: path.join(shots, `e2e-sort-${key.toLowerCase()}.png`), clip: undefined }).catch(() => {});
    }
    check('organizing by date, country or continent gives the flight list a different background', new Set(Object.values(colours)).size === 3 && (await table.getAttribute('data-sort')) === 'date', JSON.stringify(colours));
  }

  // ── estimated miles earned per flight, with its show/hide control ──
  {
    const chips = page.locator('[data-earn-estimate]');
    const shownCount = await chips.count();
    const sample = shownCount ? await chips.first().innerText() : '';
    check('flights on the programme\'s alliance show an estimate of the miles earned', shownCount > 0 && /MileagePlus mi/.test(sample), `${shownCount} shown: ${sample}`);
    await page.locator('[data-earn-toggle]').click();
    check('the estimates can be hidden', (await chips.count()) === 0 && /hidden/.test(await page.locator('[data-earn-toggle]').innerText()));
    await page.locator('[data-earn-toggle]').click();
    check('…and shown again', (await chips.count()) === shownCount);
  }

  // ── night / day switch ──
  {
    const toggle = page.locator('[data-theme-toggle]').first();
    const bgOf = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const night = await bgOf();
    await toggle.click();
    const day = await bgOf();
    const stored = await page.evaluate(() => localStorage.getItem('theme'));
    check('the switch changes the site to the day style and remembers it', day !== night && stored === 'light', `${night} -> ${day}`);
    await toggle.click();
    check('the switch goes back to the night style', (await bgOf()) === night);
  }

  // ── manual add with an ICAO code ──────────────────────────────────────────
  await page.locator('button', { hasText: 'Manual Add' }).click();
  await page.fill('input[placeholder^="From"]', 'LIPZ');
  await page.waitForTimeout(700);
  await page.fill('input[placeholder^="From"]', 'LIPZ');
  await page.waitForTimeout(300);
  await shot('6-icao-picker');
  check('typing an ICAO code (LIPZ) suggests the airport', /Venice/.test(await page.innerText('body')));
  await page.fill('input[placeholder^="To"]', 'EDDM');
  await page.locator('select', { hasText: 'Business' }).first().selectOption('Business');
  await page.locator('input[type="date"]').first().fill('2026-11-02');
  await page.locator('form button[type="submit"]').click();
  await page.locator('[data-app-toast]').first().waitFor({ timeout: 8000 }).catch(() => {});
  await step('manual'); await shot('7-manual-added');
  const toastText = await page.locator('[data-app-toast]').allInnerTexts();
  await shot('7b-added-confirmation');
  check('adding a flight shows a confirmation', toastText.some(t => /Flight added to your logbook/.test(t) && /VCE → MUC/.test(t)), toastText.join(' | '));
  check('a flight entered with ICAO codes is saved as VCE → MUC', /VCE/.test(await page.innerText('body')) && /MUC/.test(await page.innerText('body')), dialogs.join(' | '));

  // ── site-styled dialogs instead of browser pop-ups ─────────────────────────
  const dialog = page.locator('[data-app-dialog]');
  await page.locator('button', { hasText: 'Manual Add' }).click();
  await page.fill('input[placeholder^="From"]', 'QQQ');
  await page.fill('input[placeholder^="To"]', 'FRA');
  await page.locator('input[type="date"]').first().fill('2026-11-03');
  await page.locator('form button[type="submit"]').click();
  await dialog.waitFor({ timeout: 8000 }).catch(() => {});
  await shot('8-styled-warning');
  check('an unknown airport shows the site-styled warning', (await dialog.count()) === 1 && /Airport not found/.test(await dialog.innerText()));
  await dialog.locator('button', { hasText: 'OK' }).click();
  check('the warning closes with OK', (await dialog.count()) === 0);
  await page.keyboard.press('Escape');
  const closeForm = page.locator('form').locator('xpath=ancestor::div[1]').locator('svg').first();
  if (await page.locator('form button[type="submit"]').count()) await closeForm.click().catch(() => {});

  // ── editing a flight ───────────────────────────────────────────────────────
  await page.waitForTimeout(4200); // let earlier confirmations fade
  await page.locator('[aria-label="Edit flight"]').first().click();
  await page.fill('input[placeholder^="Airline"]', 'Air Canada Rouge');
  await page.locator('form button[type="submit"]').click();
  await page.locator('[data-app-toast]').first().waitFor({ timeout: 8000 }).catch(() => {});
  const editedText = (await page.locator('[data-app-toast]').allInnerTexts()).join(' | ').replace(/\n/g, ' ');
  await shot('8b-edited-confirmation');
  check('editing a flight shows a confirmation', /Flight updated/.test(editedText) && !/added/.test(editedText), editedText);
  check('the edit is shown in the logbook', /Air Canada Rouge/.test(await page.innerText('body')));

  // ── copying a flight ───────────────────────────────────────────────────────
  await page.waitForTimeout(4200);
  await page.locator('[aria-label="Copy flight"]').first().click();
  await page.locator('[data-app-toast]').first().waitFor({ timeout: 5000 }).catch(() => {});
  const copiedText = (await page.locator('[data-app-toast]').allInnerTexts()).join(' | ').replace(/\n/g, ' ');
  check('copying a flight shows a confirmation', /Flight copied/.test(copiedText), copiedText);
  await page.locator('input[type="date"]').first().fill('2026-11-20');
  await page.locator('form button[type="submit"]').click();
  await page.locator('[data-app-toast]', { hasText: 'Copy added' }).waitFor({ timeout: 8000 }).catch(() => {});
  const copySaved = (await page.locator('[data-app-toast]').allInnerTexts()).join(' | ').replace(/\n/g, ' ');
  await shot('8c-copy-confirmation');
  check('saving the copy confirms it was added', /Copy added to your logbook/.test(copySaved), copySaved);

  // ── reversing a flight ─────────────────────────────────────────────────────
  await page.waitForTimeout(4200);
  await page.locator('[aria-label="Reverse flight"]').first().click();
  await page.locator('[data-app-toast]').first().waitFor({ timeout: 5000 }).catch(() => {});
  const reversedText = (await page.locator('[data-app-toast]').allInnerTexts()).join(' | ').replace(/\n/g, ' ');
  check('reversing a flight shows a confirmation', /Flight reversed/.test(reversedText) && /YUL → FRA/.test(reversedText), reversedText);
  check('the form holds the reversed route', (await page.inputValue('input[placeholder^="From"]')) === 'YUL' && (await page.inputValue('input[placeholder^="To"]')) === 'FRA');
  await page.locator('input[type="date"]').first().fill('2026-11-25');
  await page.locator('form button[type="submit"]').click();
  await page.locator('[data-app-toast]', { hasText: 'Reversed flight added' }).waitFor({ timeout: 8000 }).catch(() => {});
  const reverseSaved = (await page.locator('[data-app-toast]').allInnerTexts()).join(' | ').replace(/\n/g, ' ');
  await shot('8e-reverse-confirmation');
  check('saving the reversed flight confirms it was added', /Reversed flight added to your logbook YUL → FRA/.test(reverseSaved), reverseSaved);

  // ── miles by class card ────────────────────────────────────────────────────
  const classCard = page.locator('[data-stat="miles-by-class"]');
  const classText = (await classCard.count()) ? (await classCard.innerText()).replace(/\s+/g, ' ') : '';
  const classMiles = (classText.match(/([\d,]+) mi/g) || []).reduce((sum, m) => sum + Number(m.replace(/[^\d]/g, '')), 0);
  const totalMilesShown = Number(((await page.locator('[data-stat="miles"] [data-stat-value]').first().innerText().catch(() => '0')) || '0').replace(/[^\d]/g, ''));
  await classCard.scrollIntoViewIfNeeded().catch(() => {});
  await shot('8d-miles-by-class');
  check('the miles-by-class card adds up to total miles', classMiles > 0 && Math.abs(classMiles - totalMilesShown) <= 2 && /Business/.test(classText) && /Chicken/.test(classText), `${classText} | total ${totalMilesShown}`);

  // ── The landmark refresh runs to the end (it once crashed on an icon import named Map) ──
  {
    await page.locator('[data-app-dialog] button').last().click({ timeout: 500 }).catch(() => {});
    const lmButton = page.locator('button[title="Update landmarks for all flights"]');
    const usable = (await lmButton.count()) === 1 && await lmButton.isEnabled();
    if (usable) await lmButton.click();
    await page.locator('[data-app-dialog]', { hasText: /Landmarks refreshed|Refresh failed/ }).waitFor({ timeout: 90000 }).catch(() => {});
    const lmText = await page.locator('[data-app-dialog]').innerText().catch(() => '');
    check('refreshing landmarks completes', usable && /Landmarks refreshed/.test(lmText), usable ? lmText : 'the landmark button was missing or disabled');
    await page.locator('[data-app-dialog] button').last().click().catch(() => {});
  }

  const countFlights = async () => Number((await page.locator('[data-stat="flights"] [data-stat-value]').first().innerText().catch(() => 'NaN')).replace(/[^\d]/g, ''));
  const before = await countFlights();
  await page.locator('[aria-label="Delete flight"]').first().click();
  await dialog.waitFor({ timeout: 5000 }).catch(() => {});
  await shot('9-styled-delete');
  check('deleting asks in a site-styled dialog', (await dialog.count()) === 1 && /Delete this flight\?/.test(await dialog.innerText()));
  await dialog.locator('button', { hasText: 'Cancel' }).click();
  await page.waitForTimeout(500);
  check('Cancel keeps the flight', (await countFlights()) === before, `${before} flights`);
  await page.locator('[aria-label="Delete flight"]').first().click();
  await dialog.locator('button', { hasText: 'Delete flight' }).click();
  await page.waitForTimeout(1500);
  const deletedText = (await page.locator('[data-app-toast]').allInnerTexts()).join(' | ').replace(/\n/g, ' ');
  await shot('10-deleted-confirmation');
  check('deleting a flight shows a confirmation', /Flight deleted/.test(deletedText), deletedText);
  check('confirming deletes the flight', (await countFlights()) === before - 1, `${before} → ${await countFlights()}`);
  await page.waitForTimeout(4500);
  check('confirmations disappear by themselves', (await page.locator('[data-app-toast]').count()) === 0);
  check('no browser alert/confirm boxes were used', dialogs.length === 0, dialogs.join(' | '));

  // ── leaderboard + passenger finder (what other travellers can see) ───────
  const admin = { headers: { Authorization: 'Bearer owner', 'content-type': 'application/json' } }; // emulator-only bypass
  const DOCS = 'http://127.0.0.1:8085/v1/projects/flightlog-82a3c/databases/(default)/documents';
  const passengerEntries = async () => (await (await fetch(`${DOCS}:runQuery`, { ...admin, method: 'POST',
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'passengers', allDescendants: true }] } }) })).json())
    .filter(r => r.document).map(r => r.document);
  const leaderboardEntries = async () => ((await (await fetch(`${DOCS}/publicStats`, admin)).json()).documents || []);
  const finderSwitch = page.locator('[data-finder-switch]').first();
  const contestSwitch = page.locator('[data-contest-switch]').first();

  await finderSwitch.click();
  await page.waitForTimeout(2500);
  let entries = await passengerEntries();
  const paths = entries.map(d => d.name.split('/documents/')[1]);
  check('switching on the passenger finder registers one entry per flight, under the traveller\'s own id',
    entries.length >= 1 && paths.every(p => /^flightRegistry\/[^/]+\/passengers\/[^/]+$/.test(p)) &&
    entries.every(d => d.fields.uid.stringValue === d.name.split('/').pop()), paths.join(', '));
  check('a registry entry holds only id, nickname and time', entries.every(d => Object.keys(d.fields).sort().join() === 'addedAt,nickname,uid'));
  await finderSwitch.click();
  await page.waitForTimeout(2500);
  check('switching it off removes the entries', (await passengerEntries()).length === 0);

  await contestSwitch.click();
  await page.waitForTimeout(2500);
  let board = await leaderboardEntries();
  check('joining the leaderboard publishes totals without an email address',
    board.length === 1 && !('email' in board[0].fields) && 'totalMiles' in board[0].fields, JSON.stringify(board.map(d => Object.keys(d.fields))));
  await contestSwitch.click();
  await page.waitForTimeout(2500);
  check('leaving the leaderboard removes the entry', (await leaderboardEntries()).length === 0);

  check('no JavaScript errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  console.log('other hosts the page tried to reach (all blocked in this test):', [...new Set(external)].join(', ') || 'none');
  await browser.close(); srv.close();
  const failed = results.filter(r => !r).length;
  console.log(`\n${results.length - failed}/${results.length} checks passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('E2E crashed:', e.message.split('\n').slice(0, 4).join(' ')); process.exit(2); });
