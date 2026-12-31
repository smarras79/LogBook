// Gmail scan for flight emails.
//
// PRIVACY MODEL
//  • Runs only in the user's browser, talking directly to Gmail with a
//    short-lived, read-only access token. There is no LogBook server in the
//    path, and the token is never stored or sent anywhere else.
//  • Step 1 lists message ids for flight-related searches only.
//  • Step 2 reads just the From/Subject headers of each hit and discards
//    anything that does not look like a flight email (so bank statements,
//    personal mail etc. are never opened).
//  • Step 3 reads the remaining emails, extracts the flight fields and drops
//    the email. Only those fields are returned — never email text.
//  • Nothing here logs email content.

import { SENDER_DOMAINS, lookupSender } from '../data/airlineCodes';
import {
  extractFlightInfo, mergeFlightSuggestions, groupRoundTrips, isAlreadyLogged,
} from './gmailParsingService';

const API_ROOT = 'https://gmail.googleapis.com/gmail/v1/users/me';
const PAGE_SIZE = 100;
const MAX_PAGES_PER_QUERY = 5;
const MAX_MESSAGES = 2500;
const CONCURRENCY = 6;
const MAX_RETRIES = 4;

export class GmailScanError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'GmailScanError';
    this.code = code; // 'auth' | 'scope' | 'aborted' | 'network' | 'api'
  }
}

const SUBJECT_FLIGHT_RE = /(?:^|[^\p{L}])(flights?|vuelos?|vol[oi]|voos?|vols?|fl[uü]g\p{L}*|itinerar\p{L}*|e-?tickets?|boarding|embarque|imbarco|embarquement|embarcament|bordkarte|airlines?|airways|aerol[ií]neas?|billetes?|bigliett[oi]|bilhetes?|billets?|bitllets?)(?![\p{L}])/iu;

// Words that mark a booking document rather than a conversation.
const SUBJECT_DOCUMENT_RE = /(?:^|[^\p{L}])(itinerar\p{L}*|e-?tickets?|boarding ?pass\p{L}*|check-?in|confirm\p{L}*|conferma\p{L}*|best[aä]tigung\p{L}*|booking\p{L}*|buchung\p{L}*|reserv\p{L}*|r[eé]serv\p{L}*|prenotazion\p{L}*|receipt|recibo|ricevuta|re[cç]u|tarjeta de embarque|carta d'imbarco|cart[aã]o de embarque|carte d'embarquement|targeta d'embarcament|bordkarte|billete electr[oó]nico|biglietto elettronico|bilhete eletr[oó]nico|billet [eé]lectronique|pnr)(?![\p{L}])/iu;
const REPLY_RE = /^\s*(re|aw|sv|antw|r|rif)\s*:/i;
const FREE_MAIL_RE = /@(gmail|googlemail|yahoo|ymail|outlook|hotmail|live|msn|icloud|me|mac|aol|proton|protonmail|pm|gmx|web|libero|tiscali|virgilio|alice|orange|wanadoo|free|laposte|mail|yandex|qq|163|zoho|fastmail|hey)\.[a-z.]{2,8}>?\s*$/i;
const FORWARD_RE = /^\s*(fwd?|i|tr|wg|rv|enc|vs)\s*:/i;

// Decide from the headers alone (sender and subject) whether an email may be
// opened at all. Deliberately strict: when in doubt the email stays closed.
//  - known airline / travel-agency senders: yes (unless spam, trash, or a
//    promotion whose subject is not about a flight);
//  - anyone else: only if the subject reads like a booking document
//    ("Flight confirmation", "E-ticket receipt", "Itinerario de vuelo"), never a
//    reply in a conversation or a message written from a personal mailbox —
//    except a forwarded email whose subject is about a flight. "Flight home for Christmas?" from a relative stays closed.
//  - mailboxes without Gmail's categories (Outlook) pass uncategorised: true,
//    and then even a known sender needs a booking-like subject, which keeps
//    airline newsletters closed.
export const looksLikeFlightEmail = ({ from = '', subject = '', labelIds = [], uncategorised = false } = {}) => {
  if (labelIds.includes('SPAM') || labelIds.includes('TRASH')) return false;
  const flightSubject = SUBJECT_FLIGHT_RE.test(subject);
  if (lookupSender(from).known) {
    if (uncategorised) return flightSubject || SUBJECT_DOCUMENT_RE.test(subject);
    return labelIds.includes('CATEGORY_PROMOTIONS') ? flightSubject : true;
  }
  if (labelIds.includes('CATEGORY_PROMOTIONS') || labelIds.includes('CATEGORY_SOCIAL')) return false;
  if (REPLY_RE.test(subject)) return false;
  if (!flightSubject) return false;
  if (FORWARD_RE.test(subject)) return true; // a booking someone forwarded
  return SUBJECT_DOCUMENT_RE.test(subject) && !FREE_MAIL_RE.test(from.trim());
};

const localMidnight = (isoDate, addDays = 0) => {
  const [y, m, d] = isoDate.split('-').map(Number);
  return Math.floor(new Date(y, m - 1, d + addDays).getTime() / 1000);
};

// Search queries. Dates are sent as epoch seconds so that the range follows the
// user's own time zone, and the end date is inclusive.
export const buildSearchQueries = (fromIso, toIso) => {
  const range = `after:${localMidnight(fromIso)} before:${localMidnight(toIso, 1)}`;
  const queries = [
    { label: 'Gmail travel reservations', q: `category:reservations ${range}` },
    {
      label: 'Flight confirmations',
      q: `subject:(itinerary OR "flight confirmation" OR "e-ticket" OR eticket OR "boarding pass" OR "your flight" OR "flight receipt" OR "flight booking" OR "flight reservation") ${range}`,
    },
    {
      label: 'Confirmations in other languages',
      q: `subject:(vuelo OR volo OR voo OR flug OR "tarjeta de embarque" OR "carta d'imbarco" OR "cartão de embarque" OR "carte d'embarquement" OR bordkarte OR itinerario OR "billete electrónico" OR "biglietto elettronico" OR "bilhete eletrónico" OR "billet électronique") ${range}`,
    },
  ];
  const domains = Object.keys(SENDER_DOMAINS);
  const perQuery = 25;
  const groups = Math.ceil(domains.length / perQuery);
  for (let i = 0; i < groups; i++) {
    const chunk = domains.slice(i * perQuery, (i + 1) * perQuery);
    queries.push({
      label: `Airlines and travel sites (${i + 1}/${groups})`,
      // Marketing newsletters would otherwise crowd out real bookings.
      q: `from:(${chunk.join(' OR ')}) -category:promotions ${range}`,
    });
  }
  return queries;
};

const sleep = (ms, signal) => new Promise((resolve, reject) => {
  const t = setTimeout(resolve, ms);
  if (signal) {
    signal.addEventListener('abort', () => { clearTimeout(t); reject(new GmailScanError('aborted', 'Scan cancelled')); }, { once: true });
  }
});

const makeClient = ({ accessToken, fetchImpl, signal, retryDelayMs }) => async (path, params = []) => {
  const qs = params.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  const url = `${API_ROOT}/${path}${qs ? `?${qs}` : ''}`;
  for (let attempt = 0; ; attempt++) {
    if (signal && signal.aborted) throw new GmailScanError('aborted', 'Scan cancelled');
    let res;
    try {
      res = await fetchImpl(url, { headers: { Authorization: `Bearer ${accessToken}` }, signal });
    } catch (e) {
      if ((signal && signal.aborted) || (e && e.name === 'AbortError')) throw new GmailScanError('aborted', 'Scan cancelled');
      if (attempt >= MAX_RETRIES) throw new GmailScanError('network', 'Could not reach Gmail. Check your connection.');
      await sleep(retryDelayMs * 2 ** attempt, signal);
      continue;
    }
    if (res.ok) return res.json();

    let reason = '';
    try {
      const body = await res.json();
      reason = String(body?.error?.errors?.[0]?.reason || body?.error?.status || '');
    } catch (e) { /* no JSON body */ }

    if (res.status === 401) throw new GmailScanError('auth', 'Your Google sign-in expired. Please try again.');
    const rateLimited = res.status === 429 || (res.status === 403 && /rateLimit|quota/i.test(reason));
    if (res.status === 403 && !rateLimited) {
      throw new GmailScanError('scope', 'LogBook was not given permission to read Gmail. Please allow access when Google asks.');
    }
    if ((rateLimited || res.status >= 500) && attempt < MAX_RETRIES) {
      await sleep(retryDelayMs * 2 ** attempt + Math.floor(Math.random() * retryDelayMs), signal);
      continue;
    }
    throw new GmailScanError('api', `Gmail returned an error (${res.status}).`);
  }
};

const runPool = async (items, limit, worker) => {
  let next = 0;
  const run = async () => {
    while (next < items.length) {
      const i = next++;
      await worker(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
};

const isFatal = (e) => e instanceof GmailScanError && ['auth', 'scope', 'aborted'].includes(e.code);

const headerOf = (message, name) => {
  const h = (message?.payload?.headers || []).find(x => (x.name || '').toLowerCase() === name);
  return h ? h.value || '' : '';
};

// Scan Gmail between two ISO dates (inclusive). Resolves to
// { suggestions, stats } where suggestions contain only flight fields.
export const scanGmailForFlights = async ({
  accessToken, from, to, existingFlights = [], onProgress = () => {}, signal,
  fetchImpl = (...args) => fetch(...args), retryDelayMs = 500,
}) => {
  const gmail = makeClient({ accessToken, fetchImpl, signal, retryDelayMs });
  const queries = buildSearchQueries(from, to);
  const stats = {
    emailsMatched: 0, emailsOpened: 0, emailsSkipped: 0,
    failedSearches: 0, failedEmails: 0, truncated: false,
  };

  // ── 1. Search (ids only) ────────────────────────────────────────────────
  const ids = [];
  const seen = new Set();
  for (let i = 0; i < queries.length; i++) {
    onProgress({ phase: 'searching', currentQuery: i + 1, totalQueries: queries.length, currentQueryText: queries[i].label });
    try {
      let pageToken = '';
      for (let page = 0; page < MAX_PAGES_PER_QUERY; page++) {
        const params = [['q', queries[i].q], ['maxResults', PAGE_SIZE]];
        if (pageToken) params.push(['pageToken', pageToken]);
        const result = await gmail('messages', params);
        for (const m of result.messages || []) {
          if (m && m.id && !seen.has(m.id)) { seen.add(m.id); ids.push(m.id); }
        }
        pageToken = result.nextPageToken || '';
        if (!pageToken) break;
        if (page === MAX_PAGES_PER_QUERY - 1) stats.truncated = true;
      }
    } catch (e) {
      if (isFatal(e)) throw e;
      stats.failedSearches += 1;
    }
    if (ids.length >= MAX_MESSAGES) { stats.truncated = true; break; }
  }
  const toCheck = ids.slice(0, MAX_MESSAGES);
  stats.emailsMatched = toCheck.length;
  if (stats.failedSearches === queries.length) {
    throw new GmailScanError('api', 'Gmail search failed. Please try again in a moment.');
  }

  // ── 2 + 3. Check headers, then read and parse flight emails ─────────────
  const found = [];
  let done = 0;
  const progress = () => onProgress({
    phase: 'processing', currentEmail: done, totalEmails: toCheck.length,
    foundFlights: found.length, currentQueryText: 'Reading flight emails…',
  });
  progress();
  await runPool(toCheck, CONCURRENCY, async (id) => {
    try {
      const meta = await gmail(`messages/${encodeURIComponent(id)}`, [
        ['format', 'metadata'], ['metadataHeaders', 'From'], ['metadataHeaders', 'Subject'],
      ]);
      const worthReading = looksLikeFlightEmail({
        from: headerOf(meta, 'from'), subject: headerOf(meta, 'subject'), labelIds: meta.labelIds || [],
      });
      if (!worthReading) {
        stats.emailsSkipped += 1;
      } else {
        const full = await gmail(`messages/${encodeURIComponent(id)}`, [['format', 'full']]);
        stats.emailsOpened += 1;
        let flights = null;
        try { flights = extractFlightInfo(full); } catch (e) { stats.failedEmails += 1; }
        if (flights) found.push(...flights);
      }
    } catch (e) {
      if (isFatal(e)) throw e;
      stats.failedEmails += 1;
    }
    done += 1;
    progress();
  });

  // ── 4. Collapse duplicates, pair round trips, flag what is already logged ─
  const suggestions = groupRoundTrips(mergeFlightSuggestions(found))
    .map(f => ({ ...f, alreadyLogged: isAlreadyLogged(f, existingFlights) }))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));

  return { suggestions, stats };
};

// The fields of an imported suggestion that may be saved to the logbook.
// Booking references, message ids and parser metadata are deliberately left out.
export const toSavableFlight = (suggestion) => ({
  origin: suggestion.origin,
  destination: suggestion.destination,
  date: suggestion.date || '',
  flightNumber: suggestion.flightNumber || '',
  airline: suggestion.airline || '',
  aircraftType: suggestion.aircraftType && suggestion.aircraftType !== 'Unknown' ? suggestion.aircraftType : '',
  serviceClass: suggestion.serviceClass || 'Economy',
});
