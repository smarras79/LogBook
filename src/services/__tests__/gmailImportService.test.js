import {
  scanGmailForFlights, buildSearchQueries, looksLikeFlightEmail, toSavableFlight, GmailScanError,
} from '../gmailImportService';
import { makeMessage } from '../../testUtils/gmailFixtures';

const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

// A tiny fake Gmail: `messages` is the mailbox; `listFor(q)` decides which ids a query returns.
const fakeGmail = ({ messages, listFor = () => Object.keys(messages), fail = {} }) => {
  const calls = { list: [], metadata: [], full: [] };
  const fetchImpl = jest.fn(async (url, opts) => {
    expect(opts.headers.Authorization).toBe('Bearer TOKEN');
    const u = new URL(url);
    expect(u.origin + u.pathname.split('/messages')[0]).toBe('https://gmail.googleapis.com/gmail/v1/users/me');
    const idMatch = /\/messages\/([^/?]+)$/.exec(u.pathname);
    if (!idMatch) {
      const q = u.searchParams.get('q');
      calls.list.push(q);
      if (fail.list) return fail.list(q, calls.list.length);
      const all = listFor(q);
      const start = Number(u.searchParams.get('pageToken') || 0);
      const page = all.slice(start, start + 100);
      return json(200, { messages: page.map(id => ({ id })), nextPageToken: start + 100 < all.length ? String(start + 100) : undefined });
    }
    const id = decodeURIComponent(idMatch[1]);
    const format = u.searchParams.get('format');
    const msg = messages[id];
    if (format === 'metadata') {
      calls.metadata.push(id);
      if (fail.metadata) { const r = fail.metadata(id, calls.metadata.length); if (r) return r; }
      return json(200, { id, labelIds: msg.labelIds, payload: { headers: msg.payload.headers } });
    }
    calls.full.push(id);
    return json(200, msg);
  });
  return { fetchImpl, calls };
};

const flightMail = (id, extra = {}) => makeMessage({
  id, from: 'Lufthansa <booking@lufthansa.com>', subject: 'Booking details', date: '2025-08-01',
  plain: 'Booking reference: RT5YU8 Flight LH400 12 Oct 2025 Frankfurt (FRA) New York (JFK)', ...extra,
});
const bankMail = (id) => makeMessage({
  id, from: 'My Bank <alerts@mybank.com>', subject: 'Your statement is ready',
  plain: 'Card 1234 5678 9012 3456. Payment to LUFTHANSA LH400 Frankfurt (FRA) New York (JFK) 12 Oct 2025 booking reference RT5YU8',
});

const scan = (gmail, extra = {}) => scanGmailForFlights({
  accessToken: 'TOKEN', from: '2025-01-01', to: '2025-12-31', fetchImpl: gmail.fetchImpl, retryDelayMs: 1, ...extra,
});

describe('buildSearchQueries', () => {
  test('uses an inclusive, local-time date range and skips promotions for sender searches', () => {
    const queries = buildSearchQueries('2025-01-01', '2025-01-31');
    const after = Math.floor(new Date(2025, 0, 1).getTime() / 1000);
    const before = Math.floor(new Date(2025, 1, 1).getTime() / 1000);
    queries.forEach(({ q }) => expect(q).toContain(`after:${after} before:${before}`));
    expect(queries.filter(x => x.q.startsWith('from:(')).every(x => x.q.includes('-category:promotions'))).toBe(true);
    expect(queries.some(x => x.q.includes('lufthansa.com'))).toBe(true);
    // every search is about flights/travel senders — there is no catch-all query
    queries.forEach(({ q }) => expect(q).toMatch(/^(category:reservations|subject:\(|from:\()/));
  });
});

describe('looksLikeFlightEmail', () => {
  test('accepts airlines, travel sites and flight subjects', () => {
    expect(looksLikeFlightEmail({ from: 'United <receipts@united.com>', subject: 'Receipt' })).toBe(true);
    expect(looksLikeFlightEmail({ from: 'x@news.email.aa.com', subject: 'Hi' })).toBe(true);
    expect(looksLikeFlightEmail({ from: 'friend@example.com', subject: 'Fwd: Your flight to Rome' })).toBe(true);
    expect(looksLikeFlightEmail({ from: 'agenzia@example.it', subject: 'Biglietto elettronico' })).toBe(true);
    expect(looksLikeFlightEmail({ from: 'a@viajes.example.com', subject: 'Confirmación de tu vuelo a Madrid' })).toBe(true);
    expect(looksLikeFlightEmail({ from: 'Travel Desk <desk@corp.example>', subject: 'E-ticket receipt' })).toBe(true);
  });
  test('personal conversations stay closed even when they mention a flight', () => {
    expect(looksLikeFlightEmail({ from: 'Mum <mum@example.org>', subject: 'Flight home for Christmas?' })).toBe(false);
    expect(looksLikeFlightEmail({ from: 'Ana <ana@gmail.com>', subject: 'Flight confirmation?? did you book' })).toBe(false);
    expect(looksLikeFlightEmail({ from: 'boss@corp.example', subject: 'Re: flight booking for the conference' })).toBe(false);
    expect(looksLikeFlightEmail({ from: 'x@example.com', subject: 'Your flight confirmation', labelIds: ['SPAM'] })).toBe(false);
    expect(looksLikeFlightEmail({ from: 'x@example.com', subject: 'Cheap flights booking deals', labelIds: ['CATEGORY_PROMOTIONS'] })).toBe(false);
  });
  test('rejects everything else', () => {
    expect(looksLikeFlightEmail({ from: 'My Bank <alerts@mybank.com>', subject: 'Your statement is ready' })).toBe(false);
    expect(looksLikeFlightEmail({ from: 'mum@example.com', subject: 'Dinner on Sunday?' })).toBe(false);
    expect(looksLikeFlightEmail({ from: 'Hotel <res@hotel.com>', subject: 'Reservation confirmed' })).toBe(false);
    expect(looksLikeFlightEmail({ from: 'x@notunited.com', subject: 'Volume discount' })).toBe(false);
    expect(looksLikeFlightEmail({ from: 'deals@united.com', subject: 'Sale!', labelIds: ['CATEGORY_PROMOTIONS'] })).toBe(false);
  });
});

describe('scanGmailForFlights', () => {
  test('opens only flight emails; personal/bank emails are never read in full', async () => {
    const gmail = fakeGmail({ messages: { a: flightMail('a'), bank: bankMail('bank') } });
    const { suggestions, stats } = await scan(gmail);
    expect(gmail.calls.full).toEqual(['a']);
    expect(gmail.calls.metadata.sort()).toEqual(['a', 'bank']);
    expect(suggestions.map(s => `${s.origin}-${s.destination} ${s.date} ${s.flightNumber}`)).toEqual(['FRA-JFK 2025-10-12 LH400']);
    expect(stats).toMatchObject({ emailsMatched: 2, emailsOpened: 1, emailsSkipped: 1, failedEmails: 0 });
    // every request went to Gmail and nowhere else
    gmail.fetchImpl.mock.calls.forEach(([url]) => expect(url.startsWith('https://gmail.googleapis.com/')).toBe(true));
  });

  test('follows pagination and de-duplicates ids across searches', async () => {
    const messages = {};
    for (let i = 0; i < 230; i++) messages[`m${i}`] = flightMail(`m${i}`);
    const gmail = fakeGmail({ messages });
    const { suggestions, stats } = await scan(gmail);
    expect(stats.emailsMatched).toBe(230);
    expect(gmail.calls.full).toHaveLength(230);
    expect(suggestions).toHaveLength(1); // 230 copies of one booking collapse into one flight
  });

  test('retries rate limits and server errors', async () => {
    const gmail = fakeGmail({
      messages: { a: flightMail('a') },
      fail: { metadata: (id, n) => (n === 1 ? json(429, { error: { errors: [{ reason: 'rateLimitExceeded' }] } }) : n === 2 ? json(503, {}) : null) },
    });
    const { suggestions, stats } = await scan(gmail);
    expect(suggestions).toHaveLength(1);
    expect(stats.failedEmails).toBe(0);
  });

  test('one broken email or search does not abort the scan', async () => {
    const gmail = fakeGmail({
      messages: { a: flightMail('a'), b: flightMail('b', { plain: 'Booking reference: QQ1WW2 Flight LH401 20 Oct 2025 New York (JFK) Frankfurt (FRA)' }) },
      fail: {
        list: (q, n) => (n === 2 ? json(400, { error: { status: 'INVALID_ARGUMENT' } }) : json(200, { messages: [{ id: 'a' }, { id: 'b' }] })),
        metadata: (id) => (id === 'a' ? json(404, {}) : null),
      },
    });
    const { suggestions, stats } = await scan(gmail);
    expect(suggestions.map(s => s.flightNumber)).toEqual(['LH401']);
    expect(stats).toMatchObject({ failedSearches: 1, failedEmails: 1 });
  });

  test('expired sign-in and missing permission stop with a clear error', async () => {
    const expired = fakeGmail({ messages: {}, fail: { list: () => json(401, {}) } });
    await expect(scan(expired)).rejects.toMatchObject({ code: 'auth' });
    const denied = fakeGmail({ messages: {}, fail: { list: () => json(403, { error: { errors: [{ reason: 'insufficientPermissions' }] } }) } });
    await expect(scan(denied)).rejects.toMatchObject({ code: 'scope' });
    expect(new GmailScanError('auth', 'x')).toBeInstanceOf(Error);
  });

  test('can be cancelled', async () => {
    const controller = new AbortController();
    const gmail = fakeGmail({ messages: { a: flightMail('a') } });
    const p = scan(gmail, { signal: controller.signal, onProgress: (x) => { if (x.phase === 'processing') controller.abort(); } });
    await expect(p).rejects.toMatchObject({ code: 'aborted' });
    expect(gmail.calls.full).toEqual([]);
  });

  test('pairs round trips, flags flights already in the logbook, newest first', async () => {
    const gmail = fakeGmail({ messages: {
      rt: makeMessage({ id: 'rt', from: 'Vueling <noreply@vueling.com>', subject: 'Your booking confirmation', date: '2025-04-01',
        plain: 'Booking reference: X7K2LM OUTBOUND Barcelona (BCN) -> Rome (FCO) Flight VY6100 | Tue 03 Jun 2025 RETURN Rome (FCO) -> Barcelona (BCN) Flight VY6105 | Sun 08 Jun 2025' }),
      a: flightMail('a'),
    } });
    const { suggestions } = await scan(gmail, { existingFlights: [{ origin: 'FRA', destination: 'JFK', date: '2025-10-12' }] });
    expect(suggestions.map(s => [s.origin, s.destination, s.date, !!s.isRoundTrip, s.alreadyLogged])).toEqual([
      ['FRA', 'JFK', '2025-10-12', false, true],
      ['BCN', 'FCO', '2025-06-03', true, false],
    ]);
  });

  test('progress is reported for both phases', async () => {
    const gmail = fakeGmail({ messages: { a: flightMail('a') } });
    const events = [];
    await scan(gmail, { onProgress: (e) => events.push(e) });
    expect(events[0]).toMatchObject({ phase: 'searching', currentQuery: 1 });
    expect(events[events.length - 1]).toMatchObject({ phase: 'processing', currentEmail: 1, totalEmails: 1, foundFlights: 1 });
  });
});

describe('toSavableFlight', () => {
  test('keeps only logbook fields', () => {
    const saved = toSavableFlight({
      id: '18c2f-seg0', origin: 'FRA', destination: 'JFK', date: '2025-10-12', flightNumber: 'LH400', airline: 'Lufthansa',
      aircraftType: 'Unknown', serviceClass: 'Business', confirmationNumber: 'RT5YU8', source: 'text', confidence: 'medium',
      dateSource: 'text', alreadyLogged: false, snippet: 'Dear Jane', outboundFlight: {}, returnFlight: {},
    });
    expect(saved).toEqual({ origin: 'FRA', destination: 'JFK', date: '2025-10-12', flightNumber: 'LH400', airline: 'Lufthansa', aircraftType: '', serviceClass: 'Business' });
  });
});
