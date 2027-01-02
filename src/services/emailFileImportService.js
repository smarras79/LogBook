// Import flights from an email the traveller pastes in or drops as a file —
// for every mail provider that cannot be linked like Gmail (Outlook, Yahoo,
// iCloud, Proton, a work mailbox…).
//
// Privacy: the text never leaves the browser. It is parsed in memory by the
// same parser the Gmail import uses, only the flight fields come out, and the
// pasted text / dropped file is discarded afterwards. No network request is
// made anywhere in this file.

import { extractFlightInfo, mergeFlightSuggestions, groupRoundTrips, isAlreadyLogged } from './gmailParsingService';

export const MAX_EMAIL_FILES = 50;
export const MAX_EMAIL_BYTES = 5 * 1024 * 1024;
const MAX_MIME_DEPTH = 10;

// ─── bytes <-> text helpers ──────────────────────────────────────────────────
// A "binary string" holds one byte per character (code 0–255), which lets the
// MIME structure be split with ordinary string functions without corrupting
// bodies in other character sets.

const bytesToBinary = (bytes) => {
  let out = '';
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return out;
};

const utf8ToBinary = (text) => bytesToBinary(new TextEncoder().encode(text));

const binaryToText = (binary, charset = 'utf-8') => {
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i) & 0xff;
  try { return new TextDecoder(charset || 'utf-8').decode(bytes); } catch (e) { return new TextDecoder('utf-8').decode(bytes); }
};

const decodeQuotedPrintable = (s) => s
  .replace(/=\r?\n/g, '')
  .replace(/=([0-9A-Fa-f]{2})/g, (m, hex) => String.fromCharCode(parseInt(hex, 16)));

const cleanBase64 = (s) => s.replace(/[^A-Za-z0-9+/]/g, '');

// "=?UTF-8?B?…?=" / "=?iso-8859-1?Q?…?=" in Subject and From headers.
const decodeEncodedWords = (value) => value
  .replace(/(\?=)\s+(=\?)/g, '$1$2')
  .replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (m, charset, enc, data) => {
    try {
      const binary = enc.toUpperCase() === 'B'
        ? atob(cleanBase64(data))
        : decodeQuotedPrintable(data.replace(/_/g, ' '));
      return binaryToText(binary, charset);
    } catch (e) { return m; }
  });

// ─── MIME ────────────────────────────────────────────────────────────────────

const splitHeadersAndBody = (raw) => {
  const m = /\r?\n\r?\n/.exec(raw);
  if (!m) return { head: raw, body: '' };
  return { head: raw.slice(0, m.index), body: raw.slice(m.index + m[0].length) };
};

const parseHeaders = (head) => {
  const headers = [];
  for (const line of head.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) {
    const m = /^([!-9;-~]+):\s?(.*)$/.exec(line);
    if (m) headers.push({ name: m[1], value: m[2] });
  }
  return headers;
};

const headerOf = (headers, name) => {
  const h = headers.find(x => x.name.toLowerCase() === name);
  return h ? h.value : '';
};

const param = (value, name) => {
  const m = new RegExp(`${name}\\s*=\\s*(?:"([^"]*)"|([^;\\s]*))`, 'i').exec(value);
  return m ? (m[1] !== undefined ? m[1] : m[2]) : '';
};

// Turns one MIME entity into the shape of a Gmail API message part:
// { mimeType, headers, filename, body: { data: <base64 of the raw bytes> }, parts }
const parseEntity = (raw, depth) => {
  const { head, body } = splitHeadersAndBody(raw);
  const headers = parseHeaders(head);
  const contentType = headerOf(headers, 'content-type') || 'text/plain';
  const mimeType = (contentType.split(';')[0] || 'text/plain').trim().toLowerCase();
  const disposition = headerOf(headers, 'content-disposition');
  const part = {
    mimeType,
    headers,
    filename: param(disposition, 'filename'),
    body: {},
    parts: [],
  };
  if (depth > MAX_MIME_DEPTH) return part;

  if (mimeType.startsWith('multipart/')) {
    const boundary = param(contentType, 'boundary');
    if (!boundary) return part;
    const pieces = body.split(`--${boundary}`);
    // pieces[0] is the preamble; the piece starting with "--" closes the list
    for (let i = 1; i < pieces.length; i++) {
      if (pieces[i].startsWith('--')) break;
      part.parts.push(parseEntity(pieces[i].replace(/^[ \t]*\r?\n/, ''), depth + 1));
    }
    return part;
  }

  if (mimeType === 'message/rfc822') {
    // an email forwarded "as attachment": read the email inside it
    const inner = parseEntity(body, depth + 1);
    part.parts.push(inner);
    part.filename = '';
    part.headers = headers.filter(h => h.name.toLowerCase() !== 'content-disposition');
    return part;
  }

  if (mimeType === 'text/plain' || mimeType === 'text/html') {
    const encoding = headerOf(headers, 'content-transfer-encoding').trim().toLowerCase();
    try {
      if (encoding === 'base64') part.body.data = cleanBase64(body);
      else if (encoding === 'quoted-printable') part.body.data = btoa(decodeQuotedPrintable(body));
      else part.body.data = btoa(body);
    } catch (e) { /* undecodable part: leave it empty */ }
  }
  return part;
};

const RAW_EMAIL_RE = /^(?:(?:From|To|Subject|Date|Received|Return-Path|Delivered-To|MIME-Version|Message-ID|Content-Type|X-[\w-]+):[^\n]*\r?\n(?:[ \t][^\n]*\r?\n)*)+/i;
const HTML_RE = /<(?:html|body|table|div|td|p|br|span)\b[^>]*>/i;

const looksLikeRawEmail = (binary) => {
  const m = RAW_EMAIL_RE.exec(binary.slice(0, 20000).replace(/^\s+/, ''));
  if (!m) return false;
  // at least two header lines, one of them a real mail header
  return m[0].split(/\r?\n(?![ \t])/).filter(Boolean).length >= 2;
};

/**
 * Builds a Gmail-API-shaped message from whatever the traveller provided.
 * @param {string} binary  the content as a binary string (one byte per char)
 * @param {string} id      a label for the source, used only for suggestion ids
 */
export const rawEmailToMessage = (binary, id = 'pasted') => {
  const trimmed = binary.replace(/^\s+/, '');
  if (looksLikeRawEmail(trimmed)) {
    const payload = parseEntity(trimmed, 0);
    payload.headers = payload.headers.map(h =>
      (/^(subject|from)$/i.test(h.name) ? { ...h, value: decodeEncodedWords(h.value) } : h));
    return { id, payload };
  }
  // Text copied out of a mail program or web page: no headers, just the body.
  const mimeType = HTML_RE.test(trimmed.slice(0, 50000)) ? 'text/html' : 'text/plain';
  return {
    id,
    payload: {
      mimeType,
      headers: [{ name: 'Content-Type', value: `${mimeType}; charset=utf-8` }],
      body: { data: btoa(trimmed) },
      parts: [],
    },
  };
};

/** Pasted text (a normal JavaScript string) → message. */
export const pastedTextToMessage = (text, id = 'pasted') => rawEmailToMessage(utf8ToBinary(String(text || '')), id);

/** A dropped/selected file's bytes → message. */
export const emailFileToMessage = (bytes, id = 'file') => {
  // Files saved by some programs are UTF-16; everything else is treated as raw bytes.
  if (bytes.length >= 2 && ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff))) {
    const text = new TextDecoder(bytes[0] === 0xff ? 'utf-16le' : 'utf-16be').decode(bytes);
    return pastedTextToMessage(text, id);
  }
  return rawEmailToMessage(bytesToBinary(bytes), id);
};

const ACCEPTED_FILE_RE = /\.(eml|txt|html?|mht|mhtml)$/i;

/** Why a file cannot be read, or '' if it can. */
export const rejectReason = (file) => {
  const name = file.name || '';
  if (/\.msg$/i.test(name)) return 'Outlook .msg files cannot be read here — copy the email text and paste it instead';
  if (/\.pdf$/i.test(name)) return 'PDF files cannot be read here — copy the text and paste it instead';
  if (!ACCEPTED_FILE_RE.test(name) && !/^(message\/rfc822|text\/)/.test(file.type || '')) return 'not an email file (.eml)';
  if (file.size > MAX_EMAIL_BYTES) return 'larger than 5 MB';
  return '';
};

/**
 * Parses pasted text and/or email files into flight suggestions, in memory.
 * @param {object}   input
 * @param {string}   [input.text]            pasted email text
 * @param {Array}    [input.files]           [{ name, bytes: Uint8Array }]
 * @param {Array}    [input.existingFlights] the logbook, to flag duplicates
 */
export const importFlightsFromEmails = ({ text = '', files = [], existingFlights = [] } = {}) => {
  const stats = { source: 'paste', emailsMatched: 0, emailsOpened: 0, emailsSkipped: 0, failedSearches: 0, failedEmails: 0, truncated: false };
  const messages = [];
  if (text && text.trim()) messages.push(() => pastedTextToMessage(text.slice(0, MAX_EMAIL_BYTES), `pasted-${Date.now()}`));
  files.slice(0, MAX_EMAIL_FILES).forEach((f, i) => messages.push(() => emailFileToMessage(f.bytes, `file-${Date.now()}-${i}`)));
  stats.truncated = files.length > MAX_EMAIL_FILES;
  stats.emailsMatched = messages.length;

  const found = [];
  for (const build of messages) {
    try {
      const flights = extractFlightInfo(build());
      stats.emailsOpened += 1;
      if (flights) found.push(...flights);
    } catch (e) {
      stats.failedEmails += 1;
    }
  }

  const suggestions = groupRoundTrips(mergeFlightSuggestions(found))
    .map(f => ({ ...f, alreadyLogged: isAlreadyLogged(f, existingFlights) }))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));

  return { suggestions, stats };
};
