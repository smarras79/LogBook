// Outlook / Hotmail / Microsoft 365 scan for flight emails (Microsoft Graph).
//
// Same privacy model as the Gmail scan (see gmailImportService.js):
//  • runs only in the user's browser with a short-lived, read-only token;
//  • step 1 searches for flight-related mail and receives only id, sender,
//    subject, date and folder of each hit;
//  • anything that does not look like a flight email is discarded unopened;
//  • step 2 reads the body of the remaining emails, extracts the flight fields
//    and drops the email. Attachments are never requested.
//  • nothing here logs email content.

import { SENDER_DOMAINS } from '../data/airlineCodes';
import { GmailScanError as ScanError, looksLikeFlightEmail } from './gmailImportService';
import { extractFlightInfo, mergeFlightSuggestions, groupRoundTrips, isAlreadyLogged } from './gmailParsingService';

const GRAPH = 'https://graph.microsoft.com/v1.0/me';
const PAGE_SIZE = 100;
const MAX_PAGES_PER_QUERY = 5;
const MAX_MESSAGES = 2500;
const CONCURRENCY = 4;
const MAX_RETRIES = 4;

const SUBJECT_TERMS = [
  'itinerary', '"flight confirmation"', '"e-ticket"', 'eticket', '"boarding pass"', '"your flight"',
  '"flight receipt"', '"flight booking"', '"flight reservation"', '"booking confirmation"',
];
const SUBJECT_TERMS_OTHER = [
  'vuelo', 'volo', 'voo', 'flug', '"tarjeta de embarque"', 'bordkarte', 'itinerario',
  '"billete electrónico"', '"biglietto elettronico"', '"bilhete eletrónico"', '"billet électronique"',
];

// Search queries in KQL. The date range is part of the query and is checked
// again on each result, so the outcome does not depend on how the server
// interprets it.
export const buildOutlookQueries = (fromIso, toIso) => {
  const range = `received>=${fromIso} AND received<=${toIso}`;
  const subjects = (terms) => `(${terms.map(t => `subject:${t}`).join(' OR ')}) AND ${range}`;
  const queries = [
    { label: 'Flight confirmations', q: subjects(SUBJECT_TERMS) },
    { label: 'Confirmations in other languages', q: subjects(SUBJECT_TERMS_OTHER) },
  ];
  const domains = Object.keys(SENDER_DOMAINS);
  const perQuery = 20;
  const groups = Math.ceil(domains.length / perQuery);
  for (let i = 0; i < groups; i++) {
    const chunk = domains.slice(i * perQuery, (i + 1) * perQuery);
    queries.push({
      label: `Airlines and travel sites (${i + 1}/${groups})`,
      q: `(${chunk.map(d => `from:${d}`).join(' OR ')}) AND ${range}`,
    });
  }
  return queries;
};

const sleep = (ms, signal) => new Promise((resolve, reject) => {
  const t = setTimeout(resolve, ms);
  if (signal) signal.addEventListener('abort', () => { clearTimeout(t); reject(new ScanError('aborted', 'Scan cancelled')); }, { once: true });
});

// Only ever talks to graph.microsoft.com: "next page" links from the server
// are followed only if they point there.
const isGraphUrl = (url) => { try { return new URL(url).origin === 'https://graph.microsoft.com'; } catch (e) { return false; } };

const makeClient = ({ accessToken, fetchImpl, signal, retryDelayMs }) => async (url) => {
  if (!isGraphUrl(url)) throw new ScanError('api', 'Unexpected address in the Outlook response.');
  for (let attempt = 0; ; attempt++) {
    if (signal && signal.aborted) throw new ScanError('aborted', 'Scan cancelled');
    let res;
    try {
      res = await fetchImpl(url, { headers: { Authorization: `Bearer ${accessToken}` }, signal });
    } catch (e) {
      if ((signal && signal.aborted) || (e && e.name === 'AbortError')) throw new ScanError('aborted', 'Scan cancelled');
      if (attempt >= MAX_RETRIES) throw new ScanError('network', 'Could not reach Outlook. Check your connection.');
      await sleep(retryDelayMs * 2 ** attempt, signal);
      continue;
    }
    if (res.ok) return res.json();
    if (res.status === 401) throw new ScanError('auth', 'Your Microsoft sign-in expired. Please try again.');
    if (res.status === 403) throw new ScanError('scope', 'LogBook was not given permission to read your Outlook mail. Please allow access when Microsoft asks.');
    if ((res.status === 429 || res.status >= 500) && attempt < MAX_RETRIES) {
      const retryAfter = Number(res.headers && res.headers.get && res.headers.get('retry-after'));
      const wait = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter, 30) * 1000 : retryDelayMs * 2 ** attempt;
      await sleep(wait + Math.floor(Math.random() * retryDelayMs), signal);
      continue;
    }
    throw new ScanError('api', `Outlook returned an error (${res.status}).`);
  }
};

const runPool = async (items, limit, worker) => {
  let next = 0;
  const run = async () => { while (next < items.length) { const i = next++; await worker(items[i], i); } };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
};

const isFatal = (e) => e instanceof ScanError && ['auth', 'scope', 'aborted'].includes(e.code);

const toBase64 = (text) => {
  const bytes = new TextEncoder().encode(text || '');
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(binary);
};

const senderOf = (m) => {
  const a = (m && m.from && m.from.emailAddress) || {};
  return a.address ? `${a.name || ''} <${a.address}>`.trim() : (a.name || '');
};

/** A Graph message → the Gmail-API message shape the parser understands. */
export const graphToMessage = (m) => {
  const received = Date.parse(m.receivedDateTime || '');
  const isHtml = String(m.body && m.body.contentType).toLowerCase() === 'html';
  return {
    id: `ol-${m.id}`,
    internalDate: Number.isFinite(received) ? String(received) : undefined,
    labelIds: [],
    payload: {
      mimeType: isHtml ? 'text/html' : 'text/plain',
      headers: [
        { name: 'From', value: senderOf(m) },
        { name: 'Subject', value: m.subject || '' },
        { name: 'Content-Type', value: `${isHtml ? 'text/html' : 'text/plain'}; charset=utf-8` },
      ],
      body: { data: toBase64((m.body && m.body.content) || '') },
      parts: [],
    },
  };
};

const searchUrl = (kql) => `${GRAPH}/messages?${[
  ['$search', `"${kql.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`],
  ['$select', 'id,subject,from,receivedDateTime,parentFolderId'],
  ['$top', PAGE_SIZE],
].map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`;

// Scan the mailbox between two ISO dates (inclusive). Resolves to
// { suggestions, stats } where suggestions contain only flight fields.
export const scanOutlookForFlights = async ({
  accessToken, from, to, existingFlights = [], onProgress = () => {}, signal,
  fetchImpl = (...args) => fetch(...args), retryDelayMs = 500,
}) => {
  const graph = makeClient({ accessToken, fetchImpl, signal, retryDelayMs });
  const queries = buildOutlookQueries(from, to);
  const stats = { emailsMatched: 0, emailsOpened: 0, emailsSkipped: 0, failedSearches: 0, failedEmails: 0, truncated: false };

  // Junk and deleted mail are never opened.
  const excluded = {};
  for (const [name, label] of [['junkemail', 'SPAM'], ['deleteditems', 'TRASH']]) {
    try { excluded[(await graph(`${GRAPH}/mailFolders/${name}?$select=id`)).id] = label; } catch (e) { if (isFatal(e)) throw e; }
  }

  // ── 1. Search (id, sender, subject, date, folder) ───────────────────────
  const fromMs = new Date(`${from}T00:00:00`).getTime();
  const toMs = new Date(`${to}T23:59:59.999`).getTime();
  const hits = new Map();
  for (let i = 0; i < queries.length; i++) {
    onProgress({ phase: 'searching', currentQuery: i + 1, totalQueries: queries.length, currentQueryText: queries[i].label });
    try {
      let url = searchUrl(queries[i].q);
      for (let page = 0; url && page < MAX_PAGES_PER_QUERY; page++) {
        const result = await graph(url);
        for (const m of result.value || []) {
          if (!m || !m.id || hits.has(m.id)) continue;
          const received = Date.parse(m.receivedDateTime || '');
          if (Number.isFinite(received) && (received < fromMs || received > toMs)) continue;
          hits.set(m.id, m);
        }
        url = result['@odata.nextLink'] || '';
        if (url && page === MAX_PAGES_PER_QUERY - 1) stats.truncated = true;
      }
    } catch (e) {
      if (isFatal(e)) throw e;
      stats.failedSearches += 1;
    }
    if (hits.size >= MAX_MESSAGES) { stats.truncated = true; break; }
  }
  const toCheck = [...hits.values()].slice(0, MAX_MESSAGES);
  stats.emailsMatched = toCheck.length;
  if (stats.failedSearches === queries.length) throw new ScanError('api', 'Outlook search failed. Please try again in a moment.');

  // ── 2. Read and parse the emails that look like flight bookings ─────────
  const found = [];
  let done = 0;
  const progress = () => onProgress({
    phase: 'processing', currentEmail: done, totalEmails: toCheck.length,
    foundFlights: found.length, currentQueryText: 'Reading flight emails…',
  });
  progress();
  await runPool(toCheck, CONCURRENCY, async (meta) => {
    try {
      const folderLabel = excluded[meta.parentFolderId];
      const worthReading = looksLikeFlightEmail({ from: senderOf(meta), subject: meta.subject || '', labelIds: folderLabel ? [folderLabel] : [], uncategorised: true });
      if (!worthReading) {
        stats.emailsSkipped += 1;
      } else {
        const full = await graph(`${GRAPH}/messages/${encodeURIComponent(meta.id)}?$select=id,subject,from,receivedDateTime,body`);
        stats.emailsOpened += 1;
        let flights = null;
        try { flights = extractFlightInfo(graphToMessage(full)); } catch (e) { stats.failedEmails += 1; }
        if (flights) found.push(...flights);
      }
    } catch (e) {
      if (isFatal(e)) throw e;
      stats.failedEmails += 1;
    }
    done += 1;
    progress();
  });

  const suggestions = groupRoundTrips(mergeFlightSuggestions(found))
    .map(f => ({ ...f, alreadyLogged: isAlreadyLogged(f, existingFlights) }))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));

  return { suggestions, stats };
};
