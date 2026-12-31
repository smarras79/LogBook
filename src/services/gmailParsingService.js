// Flight extraction from a single Gmail message.
//
// PRIVACY: this module runs entirely in the user's browser. It returns ONLY
// flight fields (route, date, flight number, airline, aircraft, cabin, booking
// reference). It never returns subject lines, snippets, names, prices, payment
// details or any other email text, and it never logs email content.

import { extractRawHtml, extractEmailTexts, decodeHtmlEntities } from '../utils/email';
import AIRPORTS_DATABASE from '../data/airports';
import IATA_CODE_SET from '../data/iataCodes';
import {
  AIRLINE_CODES, AMBIGUOUS_AIRLINE_CODES, lookupSender, airlineCodeForName,
} from '../data/airlineCodes';

// ─── Airport validation ──────────────────────────────────────────────────────

// Well-known airports. Codes in this set are trusted even in looser contexts.
const CURATED_AIRPORTS = new Set([
  ...AIRPORTS_DATABASE.map(a => a.code),
  // North America
  'JFK','LGA','EWR','LAX','SFO','ORD','MDW','ATL','DFW','DEN','SEA','PHX','MIA','FLL','MCO',
  'BOS','IAD','DCA','BWI','PHL','MSP','DTW','CLT','LAS','SAN','SJC','OAK','PDX','IAH','HOU',
  'AUS','SLC','TPA','HNL','ANC','YYZ','YVR','YUL','YYC','MEX','CUN','GDL','MTY',
  // Europe
  'LHR','LGW','STN','LTN','LCY','MAN','BHX','EDI','GLA','BRS','BHD',
  'CDG','ORY','NCE','LYS','MRS','TLS','BOD','NTE',
  'FRA','MUC','BER','DUS','HAM','CGN','STR','NUE','HAJ',
  'AMS','BRU','ZRH','GVA','VIE','PRG','WAW','KRK','BUD','OTP','SOF','SKP',
  'FCO','CIA','MXP','LIN','BGY','VCE','TSF','NAP','BLQ','CTA','PSA','PMO','BRI','GOA','TRN',
  'CAG','OLB','AHO','VRN','FLR',
  'MAD','BCN','PMI','AGP','VLC','SVQ','BIO','IBZ',
  'LIS','OPO','FAO','ATH','HER','SKG','IST','SAW','ESB','ADB',
  'DUB','SNN','CPH','OSL','TRF','ARN','GOT','HEL','TMP','RVN',
  'SVO','DME','LED','KZN','SVX','BEG','ZAG','LJU','DBV',
  // Middle East
  'DXB','DWC','AUH','SHJ','DOH','KWI','BAH','MCT','SLL','ADE',
  'TLV','BEY','AMM','BGW','IKA','THR','MHD','SYZ','RUH','JED','DMM','MED','AHB',
  // Asia
  'SIN','KUL','LGK','PEN','BKK','DMK','HKT','CNX','USM','HKG','MFM',
  'TPE','TSA','NRT','HND','KIX','CTS','OKA','NGO','ICN','GMP','PUS',
  'PEK','PKX','PVG','SHA','CAN','SZX','CTU','KMG','CSX','WUH','XIY',
  'HAN','SGN','DAD','PQC','RGN','MDL','BKI','KCH',
  'DEL','BOM','BLR','MAA','CCU','HYD','COK','AMD','JAI','GOI','PAT','LKO','IXC',
  'CMB','HRI','KTM','DAC','CGP','MNL','CEB','DVO','ILO',
  'CGK','SUB','DPS','UPG','PLM','SOC','BPN','PNH','REP','VTE',
  // Oceania
  'SYD','MEL','BNE','PER','ADL','OOL','CBR','TSV','CNS','AKL','CHC','WLG','ZQN',
  // Latin America & Caribbean
  'GRU','CGH','GIG','SDU','EZE','AEP','SCL','PMC','LIM','CUZ','BOG','MDE','CLO','GYE','UIO',
  'CCS','PTY','SJO','GUA','SAL','MGA','TGU','BZE','HAV','SDQ','SJU','AUA','CUR',
  // Africa
  'JNB','HLA','CPT','PLZ','DUR','NBO','MBA','ADD','ACC','ABV','LOS','KAN','PHC',
  'DKR','ABJ','LFW','OUA','BKO','NIM','CBQ','DAR','ZNZ','EBB','KGL','JRO','HAH','MRU','SEZ',
  'CMN','RAK','FEZ','TNG','ALG','TUN','SFA','TLM','CAI','HRG','SSH','LXR','ASW','KRT',
  'MPM','LAD','DLA','NSI','LBV','BZV','FBM','HRE','BUQ','WVB',
]);

// 3-letter tokens that are (almost) never an airport when they show up in an email.
const NOT_AIRPORTS = new Set([
  'THE','AND','FOR','ARE','BUT','NOT','YOU','ALL','CAN','HAS','WAS','ONE','OUR','OUT',
  'DAY','GET','HIM','HIS','HOW','ITS','MAY','NEW','NOW','OLD','SEE','TWO','WHO','WAY',
  'ANY','FEW','GOT','HER','LET','PUT','SAY','SHE','TOO','USE','AGO','BIG','END','FAR',
  'MAN','OWN','RUN','SET','TOP','TRY','WHY','YES','YET','ADD','AIR','BAD','BAG',
  'BED','BOX','BOY','BUS','BUY','CAR','CUT','DID','DOG','EAT','EYE','FUN','GAS','HAD',
  'HAT','HIT','HOT','ICE','JOB','KEY','KID','LAW','LAY','LED','LOT','LOW','MAP','MEN',
  'MET','MIX','OIL','PAY','PER','PIE','POP','RAN','RAW','RED','SIT','SIX','SKY',
  'SON','SUM','TAX','TEA','TEN','TIP','VAN','WAR','WET','WIN','WON','YEA','VAT','IVA',
  'FRI','SAT','SUN','MON','TUE','WED','THU','JAN','FEB','MAR','APR','JUN','JUL',
  'AUG','SEP','OCT','NOV','DEC',
  'USD','EUR','GBP','CAD','AUD','JPY','CNY','INR','KRW','MXN','BRL','CHF','SEK','NOK',
  'DKK','NZD','SGD','HKD','TWD','THB','MYR','PHP','IDR','VND','PLN','CZK','HUF','RUB',
  'ZAR','AED','SAR','ILS','EGP','QAR','KWD','BHD','OMR','JOD','TRY',
  'LBS','OZS','KGS','GMS','MLS','QTS','PTS','GLS',
  'PDF','APP','WWW','COM','ORG','NET','GOV','EDU','MIL','BIZ','CSS','XML',
  'API','URL','SSL','VPN','DNS','FTP','SQL','JSP','ASP','DOC','XLS','PPT','ZIP',
  'RAR','TAR','GIF','PNG','JPG','SVG','BMP','TXT','CSV','LOG','BAK','TMP','EXE','DLL',
  'SYS','BAT','CMD','REG','INI','CFG','DAT','BIN','ISO','IMG','DMG','APK','IPA',
  'EST','PST','CST','MST','GMT','UTC','EDT','PDT','CDT','MDT','BST','CET','EET','JST',
  'KST','IST','ICT','PKT','HKT','SGT',
  'INC','LLC','LTD','PLC','LLP','CEO','CFO','COO','CTO','CIO','CMO',
  'EVP','SVP','AVP','MGR','DIR','REP','REF','FAQ','TBD','TBA','ETA','ETD','ROI','KPI',
  'SLA','NDA','MOU','LOI','RFP','RFQ','POC','MVP','UAT',
  'FWD','BCC','EOM','EOD','EOY','YTD','FYI','BTW','IMO','TBH','IDK','OMG','LOL','THX',
  'VIP','TSA','CBP','DHS','DOT','FAA','CAA','PNR','SSR','OSI',
  'RES','CNF','CNL','CHG','ADV','ACK','REQ','TKT','EMD','PTA','ITN',
  'NON','OFF','PRO','VIA','MAX','MIN','AVG','TOT','SUB','DEL','UPD',
  'FIX','BUG','SRC','DST','OBJ','ARR','DEP','RET','ALT','OPT','ECO','BIZ','PAX','QTY',
  'LOS','LAS','SAN','BAY','SMS','PIN','ATM','CVV','TEL','FAX','MRS','DNI','NIF','CIF',
]);

// Strong context: the code sits in an explicit route such as "Rome (FCO) → Olbia (OLB)".
// Real airports that double as words or time zones (IST, DEL, MAN, LAS, PER…) are
// accepted here because the curated list vouches for them.
const isStrongCode = (code) =>
  CURATED_AIRPORTS.has(code) || (IATA_CODE_SET.has(code) && !NOT_AIRPORTS.has(code));

// Weak context: a bare 3-letter token with little structure around it.
const isWeakCode = (code) => CURATED_AIRPORTS.has(code) && !NOT_AIRPORTS.has(code);

// ─── Dates ───────────────────────────────────────────────────────────────────

const MONTHS = {
  jan:1, january:1, januar:1, janeiro:1, janvier:1, janv:1, ene:1, enero:1, gen:1, gennaio:1, gener:1,
  feb:2, february:2, februar:2, febrero:2, febbraio:2, fev:2, fevereiro:2, 'fév':2, 'févr':2, 'février':2, febr:2, febrer:2,
  mar:3, march:3, marzo:3, 'março':3, mars:3, 'març':3, 'mär':3, 'märz':3,
  apr:4, april:4, aprile:4, abr:4, abril:4, avr:4, avril:4,
  may:5, mayo:5, mag:5, maggio:5, mai:5, maio:5, maig:5,
  jun:6, june:6, juni:6, junio:6, giu:6, giugno:6, junho:6, juin:6, juny:6,
  jul:7, july:7, juli:7, julio:7, lug:7, luglio:7, julho:7, juil:7, juillet:7, juliol:7,
  aug:8, august:8, ago:8, agosto:8, 'août':8, aout:8, agost:8,
  sep:9, sept:9, september:9, septiembre:9, set:9, settembre:9, setembro:9, septembre:9, setembre:9,
  oct:10, october:10, octubre:10, ott:10, ottobre:10, out:10, outubro:10, octobre:10, okt:10, oktober:10,
  nov:11, november:11, noviembre:11, novembre:11, novembro:11,
  dec:12, december:12, dezember:12, dic:12, diciembre:12, dicembre:12, dez:12, dezembro:12, 'déc':12, 'décembre':12, des:12, desembre:12,
};
const ENGLISH_MONTHS = [
  'january','february','march','april','may','june','july','august','september','october',
  'november','december','jan','feb','mar','apr','jun','jul','aug','sep','sept','oct','nov','dec',
];
const alternation = (words) => [...words].sort((a, b) => b.length - a.length).join('|');
const MON = `(${alternation(Object.keys(MONTHS))})`;
const MON_EN = `(${alternation(ENGLISH_MONTHS)})`;
const NB = '(^|[^\\p{L}\\p{N}])';   // "not preceded by a letter or digit"

const DATE_PATTERNS = {
  // 27 Feb 2025 · 27FEB25 · 27-Feb-25 · 27 de febrero de 2025 · 27. Februar 2025 · Thu 27 Feb
  dmy: new RegExp(
    `${NB}(\\d{1,2})(?:st|nd|rd|th|º|°|\\.)?(?:[\\s\\-/.]{0,3}(?:de\\s+|d['’])?)${MON}\\.?` +
    `(?:(?:,?\\s{1,2}|[\\-/.]|\\s+de\\s+|\\s+del\\s+)((?:19|20)\\d{2})|[\\-/]?(\\d{2}))?(?![\\p{L}\\p{N}:])`, 'giu'),
  // Feb 27, 2025 · February 27
  mdy: new RegExp(
    `${NB}${MON_EN}\\.?\\s{1,2}(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s{1,2}((?:19|20)\\d{2}))?(?![\\p{L}\\p{N}:])`, 'giu'),
  // 2025-02-27
  iso: /(^|[^\d-])((?:19|20)\d{2})-(\d{2})-(\d{2})(?![\d-])/g,
  // 2025/02/27
  ymd: /(^|[^\d/.])((?:19|20)\d{2})[/.](\d{1,2})[/.](\d{1,2})(?![\d/.])/g,
  // 27/02/2025 · 02/27/2025 · 27.02.2025 · 27-02-2025 · 27/02/25
  num: /(^|[^\d/.-])(\d{1,2})([/.-])(\d{1,2})\3((?:19|20)\d{2}|\d{2})(?![\d/.-]|:\d)/g,
};

// Words right before a date that mark it as "when the booking was made", not a travel date.
const NON_TRAVEL_DATE_RE = /(?:issued?|date of issue|issue date|issuing date|booked(?: on)?|booking date|date of booking|purchased?(?: on)?|purchase date|payment date|paid on|transaction date|sent|emisi[oó]n|emitido(?: el)?|fecha de (?:compra|emisi[oó]n|reserva|pago)|emissione|emesso(?: il)?|data (?:di |de |da |d['’])?(?:emissione|acquisto|prenotazione|compra|emiss[aã]o|reserva|pagamento)|date d['’](?:[eé]mission|achat)|ausgestellt(?: am)?|buchungsdatum|born|birth|nacimiento|nascita|expir\w*|valid until|caduc\w*)\W{0,6}(?:\p{L}{2,9}\.?,?\s)?$/iu;

const pad2 = (n) => String(n).padStart(2, '0');
const toIso = (y, m, d) => {
  if (!(y >= 1990 && y <= 2040) || !(m >= 1 && m <= 12) || !(d >= 1 && d <= 31)) return '';
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return ''; // 31 Feb etc.
  return `${y}-${pad2(m)}-${pad2(d)}`;
};
const dayDiff = (isoA, isoB) => Math.round((Date.parse(isoA) - Date.parse(isoB)) / 86400000);
const twoDigitYear = (yy) => (yy > 60 ? 1900 + yy : 2000 + yy);

// When an email says "27 Feb" with no year, pick the year that puts the flight
// on or after the email (allowing a month of slack for receipts sent afterwards).
const inferYear = (m, d, emailIso) => {
  const baseYear = emailIso ? parseInt(emailIso.slice(0, 4), 10) : new Date().getUTCFullYear();
  const sameYear = toIso(baseYear, m, d);
  if (!emailIso || !sameYear) return sameYear;
  if (dayDiff(sameYear, emailIso) < -30) return toIso(baseYear + 1, m, d) || sameYear;
  return sameYear;
};

const inTravelWindow = (iso, emailIso) => {
  if (!iso || !emailIso) return false;
  const diff = dayDiff(iso, emailIso);
  return diff >= -30 && diff <= 365;
};

// Scan text for dates. Returns [{ pos, end, iso, travel, explicitYear }] sorted by position.
export const findDates = (text, { emailIso = '', usStyle = false } = {}) => {
  const found = [];
  const add = (m, iso, explicitYear) => {
    if (!iso) return;
    const pos = m.index + m[1].length;
    const before = text.slice(Math.max(0, pos - 48), pos);
    found.push({ pos, end: m.index + m[0].length, iso, explicitYear, travel: !NON_TRAVEL_DATE_RE.test(before) });
  };
  const each = (re, fn) => {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text)) !== null) {
      fn(m);
      if (m[0].length === 0) re.lastIndex++;
    }
  };

  each(DATE_PATTERNS.iso, m => add(m, toIso(+m[2], +m[3], +m[4]), true));
  each(DATE_PATTERNS.ymd, m => add(m, toIso(+m[2], +m[3], +m[4]), true));

  each(DATE_PATTERNS.dmy, m => {
    const day = +m[2];
    const month = MONTHS[m[3].toLowerCase()];
    if (m[4]) return add(m, toIso(+m[4], month, day), true);
    if (m[5]) return add(m, toIso(twoDigitYear(+m[5]), month, day), true);
    // No year: avoid reading "1 may" / "2 set" in a sentence as a date.
    const token = m[3];
    const looksLikeMonth = token.length > 3 || /^\p{Lu}/u.test(token) || /de\s+$/i.test(m[0].slice(0, m[0].length - token.length));
    if (!looksLikeMonth) return undefined;
    return add(m, inferYear(month, day, emailIso), false);
  });

  each(DATE_PATTERNS.mdy, m => {
    const month = MONTHS[m[2].toLowerCase()];
    const day = +m[3];
    if (m[4]) return add(m, toIso(+m[4], month, day), true);
    if (!/^\p{Lu}/u.test(m[2])) return undefined;
    return add(m, inferYear(month, day, emailIso), false);
  });

  each(DATE_PATTERNS.num, m => {
    const a = +m[2], b = +m[4], sep = m[3];
    let year = +m[5];
    if (m[5].length === 2) {
      if (sep !== '/') return;
      year = twoDigitYear(year);
    }
    const dmy = toIso(year, b, a);
    const mdy = toIso(year, a, b);
    let iso;
    if (dmy && !mdy) iso = dmy;
    else if (mdy && !dmy) iso = mdy;
    else if (dmy && mdy) {
      if (dmy === mdy || sep === '.') iso = dmy; // dotted dates are never month-first
      else {
        const dOk = inTravelWindow(dmy, emailIso), mOk = inTravelWindow(mdy, emailIso);
        iso = dOk !== mOk ? (dOk ? dmy : mdy) : (usStyle ? mdy : dmy);
      }
    }
    add(m, iso, true);
  });

  // Drop overlapping matches (keep the one that starts first; explicit year wins ties).
  found.sort((x, y) => x.pos - y.pos || (y.explicitYear - x.explicitYear) || (y.end - x.end));
  const out = [];
  for (const d of found) {
    const last = out[out.length - 1];
    if (last && d.pos < last.end) {
      if (!last.explicitYear && d.explicitYear) out[out.length - 1] = d;
      continue;
    }
    out.push(d);
  }
  return out;
};

// ─── Flight numbers ──────────────────────────────────────────────────────────

const FLIGHT_WORD = '(?:flight|flights|flt|vuelo|vuelos|volo|voli|voo|voos|vol|vols|flug|vlucht)';
const FLIGHT_NO_RE = /(^|[^A-Za-z0-9])([A-Z]{2}|[A-Z]\d|\d[A-Z])(\s?-?\s?)(\d{1,4})(?![A-Za-z0-9]|[:.,]\d|\s?%)/g;
const FLIGHT_WORD_NO_RE = new RegExp(
  `${FLIGHT_WORD}\\s*(?:number|no\\.?|n[º°o]\\.?|num\\.?|n[uú]mero|nummer)?\\s*[:#]?\\s*(\\d{2,4})(?!\\d|[:.,/-]\\d)`, 'gi');
const FLIGHT_WORD_BEFORE_RE = new RegExp(`${FLIGHT_WORD}\\W{0,12}$`, 'i');
const LOOKS_LIKE_AIRCRAFT_RE = /^(?:A2[0-9]{2}|A3[0-9]{2}|B7[0-9]{2})$/;

// Returns [{ pos, end, fn, code }] sorted by position.
export const findFlightNumbers = (text, senderCode = '') => {
  const hits = [];
  let m;
  FLIGHT_NO_RE.lastIndex = 0;
  while ((m = FLIGHT_NO_RE.exec(text)) !== null) {
    const [, pre, code, sep, digits] = m;
    const pos = m.index + pre.length;
    if (!AIRLINE_CODES[code]) continue;
    if (sep === '' && LOOKS_LIKE_AIRCRAFT_RE.test(code + digits)) continue;
    if (AMBIGUOUS_AIRLINE_CODES.has(code) && sep !== '') {
      if (!FLIGHT_WORD_BEFORE_RE.test(text.slice(Math.max(0, pos - 24), pos))) continue;
    }
    hits.push({ pos, end: m.index + m[0].length, fn: code + String(parseInt(digits, 10)), code });
  }
  if (senderCode) {
    FLIGHT_WORD_NO_RE.lastIndex = 0;
    while ((m = FLIGHT_WORD_NO_RE.exec(text)) !== null) {
      const start = m.index;
      const end = start + m[0].length;
      if (hits.some(h => h.pos < end && h.end > start)) continue;
      hits.push({ pos: m.index, end, fn: senderCode + String(parseInt(m[1], 10)), code: senderCode });
    }
  }
  return hits.sort((a, b) => a.pos - b.pos);
};

// ─── Aircraft ────────────────────────────────────────────────────────────────

const cleanAircraft = (s) => s.replace(/FARE/gi, '').replace(/[-\s]+$/, '').trim();

// Returns [{ pos, end, value }] sorted by position.
export const findAircraft = (text) => {
  const hits = [];
  const addAll = (re, transform) => {
    for (const m of text.matchAll(re)) {
      const value = cleanAircraft(transform(m));
      if (value) hits.push({ pos: m.index, end: m.index + m[0].length, value });
    }
  };
  addAll(/\bboeing\s+b?\s*(7\d{2}(?:[-\s]?(?:MAX)\s?\d{0,2}|-\d{1,3}[a-z]{0,2})?)/gi, m => 'Boeing ' + m[1].toUpperCase());
  addAll(/\bairbus\s+(?:industrie\s+)?a?\s*((?:2[12]0|3\d{2})(?:-\d{3,4})?(?:neo|ceo|xwb|lr|xlr)?)/gi, m => 'Airbus A' + m[1].toUpperCase());
  addAll(/\bembraer\s+(?:e|erj)?[\s-]?(1\d{2}|2\d{2})(?:-?e2)?/gi, m => 'Embraer ' + m[1]);
  addAll(/\b(CRJ[\s-]?\d{3,4})\b/gi, m => m[1].replace(/[\s-]/, '-').toUpperCase());
  addAll(/\b(ATR[\s-]?(?:42|72)(?:-\d{3})?)\b/gi, m => m[1].replace(/\s/, '-').toUpperCase());
  addAll(/\b(?:De Havilland|Bombardier)?\s*(Dash\s?8(?:[\s-]?[Q]?\d{3})?|Q400)\b/gi, m => m[1]);
  if (hits.length === 0) {
    addAll(/(?:^|[^A-Za-z0-9])(A(?:2[12]0|3[0-9]{2})(?:-\d{3,4})?(?:neo|ceo|xwb|lr|xlr)?)(?![A-Za-z0-9])/g, m => 'Airbus ' + m[1].toUpperCase());
    addAll(/(?:^|[^A-Za-z0-9])B(7[0-9]{2}(?:-\d{1,3}[A-Z]{0,2})?)(?![A-Za-z0-9])/g, m => 'Boeing ' + m[1].toUpperCase());
    addAll(/(?:^|[^A-Za-z0-9])(E(?:170|175|190|195)(?:-E2)?)(?![A-Za-z0-9])/g, m => 'Embraer ' + m[1].toUpperCase());
  }
  return hits.sort((a, b) => a.pos - b.pos);
};

// ─── Cabin class ─────────────────────────────────────────────────────────────

const CLASS_WORDS = 'premium\\s+economy|premium\\s+select|economy|econom[yi]a|econ[oó]mica|economica|turista|coach|main|basic|business|ejecutiva|executiva|first|primera|prima';
const CLASS_RE = new RegExp(
  `\\b(?:class|cabin|clase|classe|cabina|kabine|klasse)\\b\\s*[:\\-–]?\\s*(${CLASS_WORDS})\\b|\\b(${CLASS_WORDS})\\s+(?:class|cabin|clase|classe)\\b`, 'gi');
const normaliseClass = (word) => {
  const w = word.toLowerCase().replace(/\s+/g, ' ');
  if (w.startsWith('premium')) return 'Premium Economy';
  if (/^(business|ejecutiva|executiva)$/.test(w)) return 'Business';
  if (/^(first|primera|prima)$/.test(w)) return 'First';
  return 'Economy';
};
const findClasses = (text) => {
  const hits = [];
  for (const m of text.matchAll(CLASS_RE)) {
    hits.push({ pos: m.index, end: m.index + m[0].length, value: normaliseClass(m[1] || m[2]) });
  }
  return hits;
};

// ─── Booking reference ───────────────────────────────────────────────────────

const REF_LABEL_RE = /(?:confirmation|booking|reservation|record locator|locator|pnr|reference|reserva|prenotazione|localizador|buchungs(?:code|nummer)|r[eé]servation|c[oó]digo|codice)/gi;
const REF_CODE_RE = /(?:^|[^A-Za-z0-9])([A-Z0-9]{5,8})(?![A-Za-z0-9])/g;
const REF_STOPWORDS = new Set([
  'NUMBER', 'NUMERO', 'FLIGHT', 'PLEASE', 'TICKET', 'STATUS', 'DETAIL', 'DETAILS', 'ONLINE',
  'CHANGE', 'MANAGE', 'CONFIRM', 'BOOKING', 'RESERVA', 'CODICE', 'CODIGO', 'EMAIL', 'ETICKET',
]);
const findBookingReference = (text) => {
  REF_LABEL_RE.lastIndex = 0;
  let m;
  while ((m = REF_LABEL_RE.exec(text)) !== null) {
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 60);
    for (const c of after.matchAll(REF_CODE_RE)) {
      const code = c[1];
      if (REF_STOPWORDS.has(code)) continue;
      const hasLetter = /[A-Z]/.test(code), hasDigit = /\d/.test(code);
      if (hasLetter && (hasDigit || code.length === 6)) return code;
    }
  }
  return '';
};

// ─── Routes ──────────────────────────────────────────────────────────────────

const ARROW = '(?:→|->|–>|—>|=>|➔|➝|➜|›|»|✈|>)';
const PAREN_CODE_RE = /\(\s*([A-Z]{3})\s*\)/g;
const BARE_ROUTE_RE = new RegExp(
  `(^|[^A-Za-z0-9(])([A-Z]{3})(\\s*${ARROW}\\s*|\\s+(?:to|a|nach|à|para|-|–|—)\\s+|\\s?[-–—/]\\s?)([A-Z]{3})(?![A-Za-z0-9)])`, 'g');
const ci = (words) => words.map(w => w.replace(/\p{L}/gu, c => `[${c.toLowerCase()}${c.toUpperCase()}]`)).join('|');
const DEP_LABEL = ci(['departure', 'departs', 'departing', 'depart', 'from', 'origin', 'salida', 'origen', 'partenza', 'saída', 'saida', 'partida', 'départ', 'abflug', 'von', 'sortida']);
const ARR_LABEL = ci(['arrival', 'arrives', 'arriving', 'arrive', 'to', 'destination', 'llegada', 'destino', 'arrivo', 'chegada', 'arrivée', 'ankunft', 'nach', 'arribada']);
const LABEL_TAIL = "[^A-Z]{0,6}(?:[A-Za-z\\u00C0-\\u024F .,'’-]{0,40}?)(?:^|[^A-Za-z])([A-Z]{3})(?![A-Za-z])";
const LABEL_ROUTE_RE = new RegExp(
  `(?:^|[^\\p{L}])(?:${DEP_LABEL})(?![\\p{L}])${LABEL_TAIL}[\\s\\S]{0,160}?[^\\p{L}](?:${ARR_LABEL})(?![\\p{L}])${LABEL_TAIL}`, 'gu');
const CHAIN_CONNECTOR_RE = new RegExp(`^[^A-Za-z0-9]*(?:${ARROW}|-|–|—|to\\b|a\\b)[\\s\\S]{0,40}$`);

// Find candidate routes. Returns [{ pos, end, origin, destination, strong }] in document order.
// No real itinerary lists more routes than this; the cap bounds the work on a
// crafted email that repeats "MAD-FCO" thousands of times.
const MAX_ROUTES = 250;

export const findRoutes = (text) => {
  const routes = [];
  // Overlap is only checked against routes found by an earlier, stronger pattern.
  let settled = [];
  const overlaps = (pos, end) => settled.some(r => pos < r.end && end > r.pos);

  // 1. Parenthesised codes: "New York (JFK) … London (LHR)"
  const parens = [];
  for (const m of text.matchAll(PAREN_CODE_RE)) {
    if (isStrongCode(m[1])) parens.push({ code: m[1], pos: m.index, end: m.index + m[0].length });
    if (parens.length >= MAX_ROUTES * 2) break;
  }
  for (let i = 0; i < parens.length - 1 && routes.length < MAX_ROUTES;) {
    const a = parens[i], b = parens[i + 1];
    if (a.code === b.code || b.pos - a.end > 300) { i += 1; continue; }
    routes.push({ pos: a.pos, end: b.end, origin: a.code, destination: b.code, strong: true });
    // "A (AAA) → B (BBB) → C (CCC)": each airport is printed once, so chain them.
    let last = b, j = i + 2;
    while (j < parens.length) {
      const c = parens[j];
      const between = text.slice(last.end, c.pos);
      if (c.code === last.code || between.length > 60 || !CHAIN_CONNECTOR_RE.test(between)) break;
      routes.push({ pos: last.pos, end: c.end, origin: last.code, destination: c.code, strong: true });
      last = c; j += 1;
    }
    i = j;
  }

  settled = [...routes];

  // 2. Bare codes joined by an arrow, dash, slash or "to": "JFK → LHR", "MAD-BCN"
  let m;
  BARE_ROUTE_RE.lastIndex = 0;
  while (routes.length < MAX_ROUTES && (m = BARE_ROUTE_RE.exec(text)) !== null) {
    const [, pre, c1, connector, c2] = m;
    const pos = m.index + pre.length, end = m.index + m[0].length;
    BARE_ROUTE_RE.lastIndex = end - 4; // re-read the last code so chains work: JFK-LHR-FCO
    if (c1 === c2 || overlaps(pos, end)) continue;
    const arrow = new RegExp(ARROW).test(connector);
    const ok = arrow ? (isStrongCode(c1) && isStrongCode(c2)) : (isWeakCode(c1) && isWeakCode(c2));
    if (ok) routes.push({ pos, end, origin: c1, destination: c2, strong: arrow });
  }

  settled = [...routes];

  // 3. Labelled: "Departure: Madrid MAD 10:00 … Arrival: Rome FCO 12:30"
  LABEL_ROUTE_RE.lastIndex = 0;
  while (routes.length < MAX_ROUTES && (m = LABEL_ROUTE_RE.exec(text)) !== null) {
    const pos = m.index, end = m.index + m[0].length;
    if (m[1] === m[2] || overlaps(pos, end)) continue;
    if (isWeakCode(m[1]) && isWeakCode(m[2])) routes.push({ pos, end, origin: m[1], destination: m[2], strong: false });
  }

  routes.sort((a, b) => a.pos - b.pos);

  // Drop a "JFK → FCO" trip summary when the email also lists JFK → LHR → FCO.
  const chainReaches = (from, to, skip, depth) => depth < 5 && routes.some(r =>
    r !== skip && r.origin === from && r.destination !== skip.origin &&
    (r.destination === to ? depth > 0 : chainReaches(r.destination, to, skip, depth + 1)));
  return routes.filter(r => !chainReaches(r.origin, r.destination, r, 0));
};

// ─── Attaching flight numbers / dates / aircraft / cabin to routes ───────────

const WINDOW = 600;

// Emails print flight details either before each route or after each route.
// Work out which layout this email uses (once, for all kinds of detail) so the
// details between two routes go to the right one.
const detailsComeFirst = (routes, primary, secondary) => {
  const first = routes[0], last = routes[routes.length - 1];
  let score = 0;
  for (const items of [primary, secondary]) {
    if (items.some(it => it.end <= first.pos + 1 && it.pos >= first.pos - WINDOW)) score += 2;
    if (items.some(it => it.pos >= last.end - 1 && it.end <= last.end + WINDOW)) score -= 2;
  }
  const voters = primary.length ? primary : secondary;
  for (let i = 0; i < routes.length - 1; i++) {
    const lo = routes[i].end, hi = routes[i + 1].pos;
    for (const it of voters) {
      if (it.pos < lo - 1 || it.end > hi + 1) continue;
      const toPrev = it.pos - lo, toNext = hi - it.end;
      if (toNext < toPrev) score += 1;
      else if (toPrev < toNext) score -= 1;
    }
  }
  return score >= 0;
};

// For every route pick the item (flight number, date…) that belongs to it.
const attach = (routes, items, useBefore) => {
  const result = routes.map(() => null);
  if (items.length === 0) return result;
  const beforeOf = (i) => {
    const lo = i > 0 ? routes[i - 1].end : routes[i].pos - WINDOW;
    const hi = routes[i].pos;
    const c = items.filter(it => it.pos >= lo - 1 && it.end <= hi + 1);
    return c.length ? c[c.length - 1] : null;
  };
  const afterOf = (i) => {
    const lo = routes[i].end;
    const hi = i < routes.length - 1 ? routes[i + 1].pos : routes[i].end + WINDOW;
    const c = items.filter(it => it.pos >= lo - 1 && it.end <= hi + 1);
    return c.length ? c[0] : null;
  };
  const insideOf = (i) => items.find(it => it.pos >= routes[i].pos && it.end <= routes[i].end) || null;

  if (routes.length === 1) {
    const inside = insideOf(0), b = beforeOf(0), a = afterOf(0);
    if (inside) result[0] = inside;
    else if (a && b) result[0] = (routes[0].pos - b.end) <= (a.pos - routes[0].end) * 1.5 ? b : a;
    else result[0] = b || a;
    return result;
  }
  routes.forEach((_, i) => { result[i] = insideOf(i) || (useBefore ? beforeOf(i) : afterOf(i)); });
  return result;
};

// ─── Email-level signals ─────────────────────────────────────────────────────

const AIRLINE_NAME_RE = /\b(united airlines?|delta air ?lines?|american airlines?|southwest airlines?|jetblue|alaska airlines?|british airways|lufthansa|air france|klm|emirates|qatar airways|etihad|singapore airlines?|cathay pacific|turkish airlines?|air canada|qantas|iberia|vueling|tap air portugal|tap portugal|swiss international|austrian airlines?|finnair|scandinavian airlines?|norwegian|ryanair|easyjet|wizz air|ita airways|alitalia|volotea|air europa|aer lingus|icelandair|spirit airlines?|frontier airlines?|pegasus airlines?|airasia|ethiopian airlines?|egyptair|saudia|air arabia|flydubai|indigo|air india|aerom[eé]xico|copa airlines?|avianca|latam|aeroflot|transavia|eurowings|brussels airlines?|lot polish|aegean|sunexpress|kenya airways|thai airways|malaysia airlines?|vietnam airlines?|china eastern|china southern|air china|japan airlines?|all nippon|korean air|royal jordanian|oman air|gulf air|royal air maroc|air new zealand|virgin atlantic|virgin australia)\b/i;

const BOOKING_SIGNAL_RE = /(e-?ticket|boarding\s*pass|itinerar|booking\s+(?:ref|confirm|number|code)|confirmation\s+(?:number|code|#)|record\s+locator|\bPNR\b|reservation\s+(?:number|code)|check[\s-]?in|ticket\s+number|tarjeta\s+de\s+embarque|localizador|c[oó]digo\s+de\s+reserva|billete|carta\s+d['’]imbarco|codice\s+(?:di\s+)?prenotazione|biglietto|cart[aã]o\s+de\s+embarque|bilhete|carte\s+d['’]embarquement|num[eé]ro\s+de\s+r[eé]servation|billet|bordkarte|buchungs(?:code|nummer|best[aä]tigung)|flugticket|targeta\s+d['’]embarcament|bitllet)/i;

const CANCELLED_SUBJECT_RE = /\b(cancel+ed|cancel+ation|cancelad[oa]s?|cancelaci[oó]n|cancellat[oaie]|cancellazione|annul[ée]e?s?|annullat[oaie]|annullamento|storniert|stornierung|cancelamento)\b/i;
const NOT_REALLY_CANCELLED_RE = /rebook|re-book|new flight|alternative|free cancel|cancel+ation policy|how to cancel|nuevo vuelo|nuovo volo/i;

const US_AIRLINE_CODES = new Set(['AA', 'DL', 'UA', 'WN', 'B6', 'AS', 'NK', 'F9', 'HA', 'G4', 'SY', 'MX', 'XP']);

const header = (message, name) => {
  const h = (message?.payload?.headers || []).find(x => (x.name || '').toLowerCase() === name);
  return h ? h.value || '' : '';
};

const emailIsoDate = (message) => {
  const ms = Number(message?.internalDate);
  let d = Number.isFinite(ms) && ms > 0 ? new Date(ms) : new Date(header(message, 'date'));
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
};

// ─── JSON-LD (schema.org FlightReservation) ──────────────────────────────────

const typeIs = (obj, name) => {
  const t = obj && obj['@type'];
  return Array.isArray(t) ? t.includes(name) : t === name;
};
const asArray = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
// Some airlines publish the code with decoration ("(VCE)", "VCE - Venice"), so
// pull out the bare 3-letter code instead of trusting the field as-is.
const cleanIata = (x) => {
  const s = typeof x === 'string' ? x.trim().toUpperCase() : '';
  if (/^[A-Z]{3}$/.test(s)) return s;
  const m = /^[^A-Z]*([A-Z]{3})(?![A-Z])/.exec(s);
  return m ? m[1] : '';
};

const extractJsonLdFlights = (rawHtml, messageId) => {
  const flights = [];
  const addFlight = (flight, reservation) => {
    if (!flight || typeof flight !== 'object') return;
    const origin = cleanIata(flight.departureAirport?.iataCode);
    const destination = cleanIata(flight.arrivalAirport?.iataCode);
    if (!origin || !destination || origin === destination) return;
    const status = String(reservation?.reservationStatus || '');
    if (/cancel/i.test(status)) return;
    const dep = typeof flight.departureTime === 'string' ? flight.departureTime : '';
    const dateMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(dep.trim());
    const date = dateMatch ? toIso(+dateMatch[1], +dateMatch[2], +dateMatch[3]) : '';
    const airlineCode = typeof flight.airline?.iataCode === 'string' ? flight.airline.iataCode.trim().toUpperCase() : '';
    const rawNumber = String(flight.flightNumber ?? '').replace(/\s+/g, '').toUpperCase();
    const digits = rawNumber.replace(/^[A-Z0-9]{2}(?=\d)/, (p) => (p === airlineCode || AIRLINE_CODES[p] ? '' : p));
    let flightNumber = '';
    if (/^\d{1,4}[A-Z]?$/.test(digits) && airlineCode) flightNumber = airlineCode + digits.replace(/^0+(?=\d)/, '');
    else if (/^[A-Z0-9]{2}\d{1,4}[A-Z]?$/.test(rawNumber)) flightNumber = rawNumber;
    const airlineName = typeof flight.airline?.name === 'string' ? flight.airline.name.trim() : '';
    const aircraftRaw = typeof flight.aircraft === 'string' ? flight.aircraft : (flight.aircraft?.name || flight.aircraft?.model || '');
    const ticket = asArray(reservation?.reservedTicket)[0];
    const seating = String(ticket?.ticketedSeat?.seatingType || reservation?.bookingClass || '');
    flights.push({
      id: `${messageId}-ld${flights.length}`,
      origin,
      destination,
      date,
      flightNumber,
      airline: airlineName.slice(0, 60) || AIRLINE_CODES[airlineCode] || '',
      aircraftType: cleanAircraft(String(aircraftRaw)).slice(0, 40),
      serviceClass: /first/i.test(seating) ? 'First' : /business/i.test(seating) ? 'Business'
        : /premium/i.test(seating) ? 'Premium Economy' : 'Economy',
      confirmationNumber: /^[A-Za-z0-9-]{4,12}$/.test(String(reservation?.reservationNumber || ''))
        ? String(reservation.reservationNumber).toUpperCase() : '',
      source: 'json-ld',
      confidence: date ? 'high' : 'low',
      dateSource: date ? 'structured' : 'none',
    });
  };
  const visit = (node, depth) => {
    if (!node || depth > 6) return;
    if (Array.isArray(node)) { node.forEach(n => visit(n, depth + 1)); return; }
    if (typeof node !== 'object') return;
    if (node['@graph']) visit(node['@graph'], depth + 1);
    if (typeof node['@type'] === 'undefined') return;
    if (typeIs(node, 'FlightReservation')) asArray(node.reservationFor).forEach(f => addFlight(f, node));
    else if (typeIs(node, 'Flight')) addFlight(node, null);
  };

  // Linear scan for <script type="application/ld+json"> … </script> blocks.
  const lower = rawHtml.toLowerCase();
  let at = 0;
  for (let blocks = 0; blocks < 50; blocks++) {
    const open = lower.indexOf('<script', at);
    if (open < 0) break;
    const openEnd = lower.indexOf('>', open);
    if (openEnd < 0) break;
    const close = lower.indexOf('</script', openEnd);
    if (close < 0) break;
    at = close + 8;
    if (!/type\s*=\s*["']?application\/ld\+json/.test(lower.slice(open, openEnd))) { blocks -= 1; continue; }
    const raw = rawHtml.slice(openEnd + 1, close).replace(/^\s*<!--|-->\s*$/g, '').replace(/^\s*\/\/<!\[CDATA\[|\/\/\]\]>\s*$/g, '').trim();
    for (const candidate of [raw, decodeHtmlEntities(raw)]) {
      try { visit(JSON.parse(candidate), 0); break; } catch (e) { /* malformed JSON-LD */ }
    }
  }
  // The same flight is often listed once per passenger.
  const seen = new Set();
  return flights.filter(f => {
    const key = `${f.origin}-${f.destination}-${f.date}-${f.flightNumber}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

// ─── Text extraction ─────────────────────────────────────────────────────────

const MAX_TEXT = 200000;

const extractFromText = (rawText, ctx) => {
  const text = rawText.length > MAX_TEXT ? rawText.slice(0, MAX_TEXT) : rawText;
  const routes = findRoutes(text);
  if (routes.length === 0) return [];

  const flightNumbers = findFlightNumbers(text, ctx.senderCode);
  const usStyle = US_AIRLINE_CODES.has(ctx.senderCode) || /\b\d{1,2}:\d{2}\s?[ap]\.?m\b/i.test(text);
  const allDates = findDates(text, { emailIso: ctx.emailIso, usStyle });
  const travelDates = allDates.filter(d => d.travel);
  const aircraft = findAircraft(text);
  const classes = findClasses(text);
  const reference = findBookingReference(text);
  const hasBookingSignal = BOOKING_SIGNAL_RE.test(text) || Boolean(reference);

  const before = detailsComeFirst(routes, flightNumbers, travelDates);
  const fnFor = attach(routes, flightNumbers, before);
  const dateFor = attach(routes, travelDates, before);
  // Aircraft and cabin often sit on the other side of the route from the date.
  const extrasBefore = detailsComeFirst(routes, aircraft, classes);
  const aircraftFor = attach(routes, aircraft, extrasBefore);
  const classFor = attach(routes, classes, extrasBefore);

  let segments = routes.map((r, i) => ({
    origin: r.origin,
    destination: r.destination,
    strong: r.strong,
    pos: r.pos,
    flightNumber: fnFor[i] ? fnFor[i].fn : '',
    airlineCode: fnFor[i] ? fnFor[i].code : '',
    date: dateFor[i] ? dateFor[i].iso : '',
    dateSource: dateFor[i] ? 'text' : 'none',
    aircraftType: aircraftFor[i] ? aircraftFor[i].value : '',
    serviceClass: classFor[i] ? classFor[i].value : '',
  }));

  // The same route is usually printed several times (summary, details, baggage…).
  // Keep the mention that carries a flight number; drop bare repeats.
  const byRoute = new Map();
  for (const s of segments) {
    const key = `${s.origin}-${s.destination}`;
    if (!byRoute.has(key)) byRoute.set(key, []);
    byRoute.get(key).push(s);
  }
  segments = [];
  for (const group of byRoute.values()) {
    const withFn = group.filter(s => s.flightNumber);
    const pool = withFn.length ? withFn : group;
    const seen = new Map();
    for (const s of pool) {
      // Same flight number mentioned twice is one flight; without a number, one per date.
      const key = s.flightNumber ? `fn:${s.flightNumber}:${withFn.length > 1 && s.date ? s.date : ''}` : `d:${s.date}`;
      const prev = seen.get(key);
      if (!prev) { seen.set(key, s); continue; }
      if (!prev.date && s.date) { prev.date = s.date; prev.dateSource = s.dateSource; }
      if (!prev.aircraftType && s.aircraftType) prev.aircraftType = s.aircraftType;
      if (!prev.serviceClass && s.serviceClass) prev.serviceClass = s.serviceClass;
    }
    let kept = [...seen.values()];
    // "d:" (no date) duplicates of a dated mention add nothing.
    if (!withFn.length && kept.some(s => s.date)) kept = kept.filter(s => s.date);
    segments.push(...kept);
  }
  segments.sort((a, b) => a.pos - b.pos);

  // Is this really a booked flight (not a fare sale, hotel or train)?
  const trustedSender = ctx.senderKnown || AIRLINE_NAME_RE.test(text.slice(0, 20000));
  segments = segments.filter(s => {
    if (ctx.isPromotion) return Boolean(s.flightNumber) && Boolean(reference);
    if (s.flightNumber) return s.strong || hasBookingSignal || ctx.senderKnown;
    return s.strong && hasBookingSignal && trustedSender;
  });
  if (segments.length === 0) return [];

  // Dates: inherit within the email, then fall back to the email's own date.
  const firstTravelDate = travelDates.find(d => inTravelWindow(d.iso, ctx.emailIso) || !ctx.emailIso);
  segments.forEach((s, i) => {
    if (s.date) return;
    const prev = segments.slice(0, i).reverse().find(x => x.date && x.dateSource !== 'email');
    if (prev) { s.date = prev.date; s.dateSource = 'inherited'; }
    else if (firstTravelDate) { s.date = firstTravelDate.iso; s.dateSource = 'inherited'; }
    else { s.date = ctx.emailIso; s.dateSource = ctx.emailIso ? 'email' : 'none'; }
  });

  const fallbackClass = classes.length ? classes[0].value : 'Economy';
  return segments.map((s, i) => ({
    id: `${ctx.messageId}-seg${i}`,
    origin: s.origin,
    destination: s.destination,
    date: s.date,
    flightNumber: s.flightNumber,
    airline: AIRLINE_CODES[s.airlineCode] || ctx.senderAirline || '',
    aircraftType: s.aircraftType || (aircraft.length === 1 ? aircraft[0].value : ''),
    serviceClass: s.serviceClass || fallbackClass,
    confirmationNumber: reference,
    source: 'text',
    confidence: s.flightNumber && s.dateSource === 'text' ? 'medium' : 'low',
    dateSource: s.dateSource,
  }));
};

// ─── Main export ─────────────────────────────────────────────────────────────

// Returns an array of flight suggestions, or null when the message holds none.
// `message` is a Gmail API message resource fetched with format=full.
export const extractFlightInfo = (message) => {
  if (!message || !message.payload) return null;
  const messageId = message.id || 'msg';
  const subject = header(message, 'subject');
  const from = header(message, 'from');
  const emailIso = emailIsoDate(message);

  if (CANCELLED_SUBJECT_RE.test(subject) && !NOT_REALLY_CANCELLED_RE.test(subject)) return null;

  // 1. Structured data embedded by the airline — the most reliable source.
  const jsonLd = extractJsonLdFlights(extractRawHtml(message.payload), messageId);
  if (jsonLd.length > 0) {
    jsonLd.forEach(f => {
      if (!f.date) { f.date = emailIso; f.dateSource = emailIso ? 'email' : 'none'; }
    });
    return jsonLd;
  }

  // 2. Text patterns.
  const sender = lookupSender(from);
  let senderAirline = sender.airline;
  if (!senderAirline) {
    const displayName = from.replace(/<[^>]*>/g, '');
    const nm = AIRLINE_NAME_RE.exec(displayName);
    if (nm) senderAirline = nm[0];
  }
  const ctx = {
    messageId,
    emailIso,
    senderKnown: sender.known,
    senderAirline,
    senderCode: airlineCodeForName(senderAirline),
    isPromotion: Array.isArray(message.labelIds) && message.labelIds.includes('CATEGORY_PROMOTIONS'),
  };

  // The HTML and plain-text alternatives carry the same content: parse the
  // richer one first and only fall back to the other if it yields nothing.
  const { htmlText, plainText } = extractEmailTexts(message.payload);
  for (const body of [htmlText, plainText]) {
    if (!body) continue;
    const found = extractFromText(`${subject} \n ${body}`, ctx);
    if (found.length > 0) return found;
  }
  return null;
};

// ─── Cross-email helpers ─────────────────────────────────────────────────────

const CONFIDENCE_RANK = { high: 3, medium: 2, low: 1 };
const rank = (f) => (f.source === 'json-ld' ? 10 : 0) + (CONFIDENCE_RANK[f.confidence] || 0);
const dateIsFirm = (f) => f.dateSource === 'structured' || f.dateSource === 'text';

const mergeInto = (keep, other) => {
  for (const field of ['flightNumber', 'airline', 'aircraftType', 'confirmationNumber']) {
    if (!keep[field] && other[field]) keep[field] = other[field];
  }
  if (keep.serviceClass === 'Economy' && other.serviceClass && other.serviceClass !== 'Economy') {
    keep.serviceClass = other.serviceClass;
  }
  return keep;
};

// A booking produces several emails (confirmation, reminder, check-in, boarding
// pass). Collapse them into one suggestion per flight, keeping the best data.
export const mergeFlightSuggestions = (flights) => {
  const sorted = [...flights].sort((a, b) => rank(b) - rank(a));
  const kept = [];
  for (const f of sorted) {
    const sameRoute = kept.filter(k => k.origin === f.origin && k.destination === f.destination);
    let match = sameRoute.find(k => k.date === f.date &&
      (!k.flightNumber || !f.flightNumber || k.flightNumber === f.flightNumber));
    if (!match && !dateIsFirm(f)) {
      // Guessed date: fold into a firmer sighting of the same flight or booking.
      match = sameRoute.find(k =>
        (f.flightNumber && k.flightNumber === f.flightNumber) ||
        (f.confirmationNumber && k.confirmationNumber === f.confirmationNumber));
    }
    if (match) mergeInto(match, f);
    else kept.push({ ...f });
  }
  return kept;
};

// Pair an outbound flight with its return (same booking or same email, reversed route).
export const groupRoundTrips = (flights) => {
  const messageOf = (f) => String(f.id || '').replace(/-(?:ld|seg)\d+$/, '');
  const result = [];
  const used = new Set();
  for (let i = 0; i < flights.length; i++) {
    if (used.has(i)) continue;
    const outbound = flights[i];
    let returnIndex = -1;
    for (let j = 0; j < flights.length; j++) {
      if (j === i || used.has(j)) continue;
      const c = flights[j];
      const reversed = outbound.origin === c.destination && outbound.destination === c.origin;
      const sameBooking = (outbound.confirmationNumber && outbound.confirmationNumber === c.confirmationNumber) ||
        messageOf(outbound) === messageOf(c);
      const later = outbound.date && c.date && c.date >= outbound.date;
      if (reversed && sameBooking && later) { returnIndex = j; break; }
    }
    if (returnIndex === -1) { result.push(outbound); continue; }
    used.add(i);
    used.add(returnIndex);
    const returnFlight = flights[returnIndex];
    result.push({
      ...outbound,
      id: `${outbound.id}-rt`,
      isRoundTrip: true,
      outboundFlight: outbound,
      returnFlight,
      returnDate: returnFlight.date,
    });
  }
  return result;
};

// True when the logbook already holds this flight (same route and date).
export const isAlreadyLogged = (candidate, existingFlights) => {
  const matches = (o, d, date) => (existingFlights || []).some(f => {
    if (!f) return false;
    if (f.origin === o && f.destination === d && f.date === date) return true;
    if (f.isRoundTrip && f.origin === d && f.destination === o && f.returnDate === date) return true;
    return Array.isArray(f.legs) && f.legs.length > 1 && f.date === date &&
      f.legs.some(l => l.origin === o && l.destination === d);
  });
  if (candidate.isRoundTrip && candidate.outboundFlight && candidate.returnFlight) {
    return matches(candidate.outboundFlight.origin, candidate.outboundFlight.destination, candidate.outboundFlight.date) &&
      matches(candidate.returnFlight.origin, candidate.returnFlight.destination, candidate.returnFlight.date);
  }
  return matches(candidate.origin, candidate.destination, candidate.date);
};
