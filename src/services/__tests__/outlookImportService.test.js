import { scanOutlookForFlights, buildOutlookQueries, graphToMessage } from '../outlookImportService';
import { GmailScanError, toSavableFlight } from '../gmailImportService';
import { brief } from '../../testUtils/gmailFixtures';

const lufthansaHtml = `<html><body><script type="application/ld+json">${JSON.stringify({
  '@context': 'http://schema.org', '@type': 'FlightReservation', reservationNumber: '2DZWLX',
  reservationFor: { '@type': 'Flight', flightNumber: '325', airline: { '@type': 'Airline', name: 'Lufthansa', iataCode: 'LH' },
    departureAirport: { '@type': 'Airport', iataCode: 'VCE' }, arrivalAirport: { '@type': 'Airport', iataCode: 'FRA' },
    departureTime: '2026-12-27T06:45:00+01:00' },
})}</script><p>Card ending 4242 charged EUR 512.30</p></body></html>`;

const addr = (name, address) => ({ emailAddress: { name, address } });
const MAILBOX = [
  { id: 'lh1', from: addr('Lufthansa', 'booking@lufthansa.com'), subject: 'Your booking confirmation', receivedDateTime: '2026-12-01T09:00:00Z', parentFolderId: 'inbox', body: { contentType: 'html', content: lufthansaHtml } },
  { id: 'ac1', from: addr('Air Canada', 'confirmation@aircanada.ca'), subject: 'Booking Confirmation ABC123', receivedDateTime: '2026-12-02T09:00:00Z', parentFolderId: 'inbox', body: { contentType: 'text', content: 'Flight AC845 Frankfurt (FRA) to Montréal (YUL) Sun 27 Dec 2026 Departs 10:35' } },
  { id: 'bank1', from: addr('My Bank', 'statements@mybank.example'), subject: 'Your statement is ready', receivedDateTime: '2026-12-03T09:00:00Z', parentFolderId: 'inbox', body: { contentType: 'text', content: 'IBAN IT60 X054' } },
  { id: 'pers1', from: addr('Mum', 'mum@outlook.com'), subject: 'Flight home for Christmas?', receivedDateTime: '2026-12-04T09:00:00Z', parentFolderId: 'inbox', body: { contentType: 'text', content: 'private' } },
  { id: 'junk1', from: addr('Lufthansa', 'booking@lufthansa.com'), subject: 'Your booking confirmation', receivedDateTime: '2026-12-05T09:00:00Z', parentFolderId: 'junk-id', body: { contentType: 'text', content: 'Flight LH 999 Rome (FCO) to Paris (CDG) 1 Jan 2027' } },
  { id: 'promo1', from: addr('Lufthansa', 'newsletter@lufthansa.com'), subject: 'Fly to New York from 399', receivedDateTime: '2026-12-06T09:00:00Z', parentFolderId: 'inbox', body: { contentType: 'text', content: 'FRA to JFK from 399' } },
  { id: 'old1', from: addr('Iberia', 'reservas@iberia.com'), subject: 'Confirmación de reserva: itinerario', receivedDateTime: '2019-01-01T09:00:00Z', parentFolderId: 'inbox', body: { contentType: 'text', content: 'Vuelo IB 3170 Madrid (MAD) a Barcelona (BCN) 12 enero 2019' } },
];

const makeFetch = ({ fail = {}, pages = false } = {}) => {
  const log = { urls: [], opened: [], auth: new Set() };
  const json = (o, status = 200) => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => o });
  const fetchImpl = async (url, opts) => {
    log.urls.push(url);
    log.auth.add(opts.headers.Authorization);
    const u = new URL(url);
    if (u.origin !== 'https://graph.microsoft.com') throw new Error('unexpected host ' + u.origin);
    if (fail.status) return json({}, fail.status);
    if (u.pathname.endsWith('/mailFolders/junkemail')) return json({ id: 'junk-id' });
    if (u.pathname.endsWith('/mailFolders/deleteditems')) return json({ id: 'trash-id' });
    const one = /\/messages\/([^/]+)$/.exec(u.pathname);
    if (one) {
      const m = MAILBOX.find(x => x.id === decodeURIComponent(one[1]));
      log.opened.push(m.id);
      expect(u.searchParams.get('$select')).toBe('id,subject,from,receivedDateTime,body');
      return json(m);
    }
    if (u.pathname.endsWith('/messages')) {
      expect(u.searchParams.get('$select')).toBe('id,subject,from,receivedDateTime,parentFolderId');
      const metas = MAILBOX.map(({ body, ...meta }) => meta);
      if (pages && !u.searchParams.get('page2')) return json({ value: metas.slice(0, 3), '@odata.nextLink': `${url}&page2=1` });
      if (pages) return json({ value: metas.slice(3) });
      return json({ value: metas });
    }
    return json({}, 404);
  };
  return { fetchImpl, log };
};

const scan = (extra = {}) => scanOutlookForFlights({ accessToken: 'ms-token', from: '2026-01-01', to: '2026-12-31', retryDelayMs: 1, ...extra });

describe('buildOutlookQueries', () => {
  test('every query carries the date range and only searches subjects and senders', () => {
    const queries = buildOutlookQueries('2026-01-01', '2026-12-31');
    expect(queries.length).toBeGreaterThan(3);
    for (const { q } of queries) {
      expect(q).toMatch(/received>=2026-01-01 AND received<=2026-12-31$/);
      expect(q).toMatch(/^\((subject:|from:)/);
      expect(q).not.toMatch(/body:/);
    }
  });
});

describe('scanOutlookForFlights', () => {
  test('finds flights, opens only flight emails, skips junk and out-of-range mail', async () => {
    const { fetchImpl, log } = makeFetch();
    const { suggestions, stats } = await scan({ fetchImpl });
    expect(brief(suggestions).sort()).toEqual(['FRA-YUL 2026-12-27 AC845', 'VCE-FRA 2026-12-27 LH325']);
    expect([...new Set(log.opened)].sort()).toEqual(['ac1', 'lh1']);
    expect(stats).toMatchObject({ emailsMatched: 6, emailsOpened: 2, emailsSkipped: 4, failedEmails: 0 });
    expect([...log.auth]).toEqual(['Bearer ms-token']);
  });

  test('keeps nothing but flight fields', async () => {
    const { fetchImpl } = makeFetch();
    const { suggestions } = await scan({ fetchImpl });
    expect(JSON.stringify(suggestions)).not.toMatch(/4242|512\.30|Card ending/);
    // what is actually saved has no booking reference either
    expect(JSON.stringify(suggestions.map(toSavableFlight))).not.toMatch(/4242|512\.30|2DZWLX|ABC123|Card ending/);
  });

  test('follows result pages, but only on graph.microsoft.com', async () => {
    const { fetchImpl, log } = makeFetch({ pages: true });
    const { suggestions } = await scan({ fetchImpl });
    expect(suggestions).toHaveLength(2);
    expect(log.urls.some(u => u.includes('page2=1'))).toBe(true);

    const evil = async (url) => {
      if (new URL(url).origin !== 'https://graph.microsoft.com') throw new Error('token sent to another host');
      if (url.includes('/mailFolders/')) return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ id: 'x' }) };
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ value: [], '@odata.nextLink': 'https://evil.example/steal' }) };
    };
    await expect(scan({ fetchImpl: evil })).rejects.toMatchObject({ code: 'api' }); // every search fails safely; nothing is sent elsewhere
  });

  test('flags flights that are already in the logbook', async () => {
    const { fetchImpl } = makeFetch();
    const existing = [{ origin: 'VCE', destination: 'FRA', date: '2026-12-27', flightNumber: 'LH325' }];
    const { suggestions } = await scan({ fetchImpl, existingFlights: existing });
    expect(suggestions.find(s => s.flightNumber === 'LH325').alreadyLogged).toBe(true);
  });

  test('expired sign-in and refused permission stop the scan with a clear error', async () => {
    await expect(scan({ fetchImpl: makeFetch({ fail: { status: 401 } }).fetchImpl })).rejects.toMatchObject({ code: 'auth' });
    await expect(scan({ fetchImpl: makeFetch({ fail: { status: 403 } }).fetchImpl })).rejects.toMatchObject({ code: 'scope' });
    await expect(scan({ fetchImpl: makeFetch({ fail: { status: 500 } }).fetchImpl })).rejects.toBeInstanceOf(GmailScanError);
  });

  test('can be cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(scan({ fetchImpl: makeFetch().fetchImpl, signal: controller.signal })).rejects.toMatchObject({ code: 'aborted' });
  });
});

describe('graphToMessage', () => {
  test('keeps non-ASCII text and the received date', () => {
    const msg = graphToMessage(MAILBOX[1]);
    expect(msg.payload.mimeType).toBe('text/plain');
    expect(msg.internalDate).toBe(String(Date.parse('2026-12-02T09:00:00Z')));
    expect(msg.payload.headers.find(h => h.name === 'From').value).toBe('Air Canada <confirmation@aircanada.ca>');
    const bytes = Uint8Array.from(atob(msg.payload.body.data), c => c.charCodeAt(0));
    expect(new TextDecoder().decode(bytes)).toContain('Montréal');
  });
});
