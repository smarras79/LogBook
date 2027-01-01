// Frequent-flyer programmes and the reader for a pasted statement.
//
// Nothing here talks to an airline: the user copies their own activity page or
// statement email and pastes it, and the text is read in this browser only.
// From it we keep the balance, the status level and the lines that are flights
// (date, flight number, route, miles). Every other line is dropped, so that
// card purchases, transfers and other non-flight activity are never stored.

export const LOYALTY_PROGRAMS = {
  united: {
    id: 'united',
    airline: 'United Airlines',
    name: 'MileagePlus',
    accountUrl: 'https://www.united.com/en/us/myunited',
    tiers: ['Member', 'Premier Silver', 'Premier Gold', 'Premier Platinum', 'Premier 1K', 'Global Services'],
    keywords: /mileage\s?plus|united/gi,
    flightPrefix: /^UA$/,
  },
  delta: {
    id: 'delta',
    airline: 'Delta Air Lines',
    name: 'SkyMiles',
    accountUrl: 'https://www.delta.com/myprofile/personal-details',
    tiers: ['Member', 'Silver Medallion', 'Gold Medallion', 'Platinum Medallion', 'Diamond Medallion', 'Delta 360'],
    keywords: /sky\s?miles|delta|medallion/gi,
    flightPrefix: /^DL$/,
  },
  american: {
    id: 'american',
    airline: 'American Airlines',
    name: 'AAdvantage',
    accountUrl: 'https://www.aa.com/aadvantage-program/profile/account-summary',
    tiers: ['Member', 'Gold', 'Platinum', 'Platinum Pro', 'Executive Platinum', 'ConciergeKey'],
    keywords: /aadvantage|american airlines/gi,
    flightPrefix: /^AA$/,
  },
};

// What each status level is worth across the programme's alliance.
export const ALLIANCE_TIERS = {
  united: {
    alliance: 'Star Alliance',
    tiers: { 'Premier Silver': 'Silver', 'Premier Gold': 'Gold', 'Premier Platinum': 'Gold', 'Premier 1K': 'Gold', 'Global Services': 'Gold' },
  },
  delta: {
    alliance: 'SkyTeam',
    tiers: { 'Silver Medallion': 'Elite', 'Gold Medallion': 'Elite Plus', 'Platinum Medallion': 'Elite Plus', 'Diamond Medallion': 'Elite Plus', 'Delta 360': 'Elite Plus' },
  },
  american: {
    alliance: 'Oneworld',
    tiers: { 'Gold': 'Ruby', 'Platinum': 'Sapphire', 'Platinum Pro': 'Emerald', 'Executive Platinum': 'Emerald', 'ConciergeKey': 'Emerald' },
  },
};

// { alliance, tier } for a programme and status; tier is null when the status
// carries no alliance-wide level (an ordinary member).
export const allianceTierOf = (programId, status) => {
  const entry = ALLIANCE_TIERS[programId];
  return entry ? { alliance: entry.alliance, tier: entry.tiers[status] || null } : null;
};

export const MAX_LOYALTY_PROGRAMS = 10;
export const MAX_ACTIVITY = 30;
export const MAX_STATEMENT_CHARS = 200000;

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n) => String(n).padStart(2, '0');
const iso = (y, m, d) => {
  const year = y < 100 ? 2000 + y : y;
  if (year < 1990 || year > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const date = new Date(Date.UTC(year, m - 1, d));
  if (date.getUTCMonth() !== m - 1) return null;
  return `${year}-${pad(m)}-${pad(d)}`;
};

// The first date in a line, as { date: 'YYYY-MM-DD', rest: the line without it }.
const DATE_PATTERNS = [
  [/\b(\d{4})-(\d{2})-(\d{2})\b/, (m) => iso(+m[1], +m[2], +m[3])],
  [/\b(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})\b/, (m) => iso(+m[3], +m[1], +m[2])],
  [/\b([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})\b/, (m) => (MONTHS[m[1].toLowerCase()] ? iso(+m[3], MONTHS[m[1].toLowerCase()], +m[2]) : null)],
  [/\b(\d{1,2})\s+([A-Za-z]{3})[a-z]*\.?,?\s+(\d{4})\b/, (m) => (MONTHS[m[2].toLowerCase()] ? iso(+m[3], MONTHS[m[2].toLowerCase()], +m[1]) : null)],
];
const takeDate = (line) => {
  for (const [re, toIso] of DATE_PATTERNS) {
    const m = re.exec(line);
    if (!m) continue;
    const date = toIso(m);
    if (date) return { date, rest: (line.slice(0, m.index) + ' ' + line.slice(m.index + m[0].length)).trim() };
  }
  return null;
};

const toNumber = (text) => {
  const n = parseInt(String(text).replace(/[^\d]/g, ''), 10);
  return Number.isFinite(n) ? n : null;
};

// Which programme a statement belongs to, by how often each one is named.
export const detectProgram = (text) => {
  let best = null;
  let bestCount = 0;
  for (const program of Object.values(LOYALTY_PROGRAMS)) {
    const count = (String(text).match(program.keywords) || []).length;
    if (count > bestCount) { best = program.id; bestCount = count; }
  }
  return best;
};

const BALANCE_PATTERNS = [
  /(?:miles?\s+balance|current\s+balance|balance|available\s+miles|miles\s+available|total\s+miles|award\s+miles|redeemable\s+miles)\s*[:\-–]?\s*([\d][\d,.\s]{0,14}\d|\d)/i,
  /([\d][\d,]{0,14})\s+(?:award\s+|redeemable\s+|available\s+|total\s+)?miles\s+(?:balance|available)/i,
];
const findBalance = (text) => {
  for (const re of BALANCE_PATTERNS) {
    const m = re.exec(text);
    if (!m) continue;
    const n = toNumber(m[1].split(/\s{2,}|\n/)[0]);
    if (n !== null && n < 100000000) return n;
  }
  return null;
};

// Status level. Names that are ordinary words ("Gold", "Platinum", "Member")
// only count next to a word that shows they are a status.
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const WEAK_TIER = /^(Member|Gold|Platinum)$/;
const findStatus = (text, program) => {
  const tiers = [...program.tiers].sort((a, b) => b.length - a.length);
  for (const tier of tiers) {
    if (tier === 'Member') continue;
    const name = escapeRe(tier).replace(/\s+/g, '\\s+');
    const re = WEAK_TIER.test(tier)
      ? new RegExp(`(?:status|elite|level|tier|aadvantage)[^\\n]{0,24}\\b${name}\\b|\\b${name}\\b\\s+(?:status|member|elite)`, 'i')
      : new RegExp(`\\b${name}\\b`, 'i');
    if (re.test(text)) return tier;
  }
  return null;
};

const findMemberNumber = (text) => {
  const m = /(?:mileage\s?plus|sky\s?miles|aadvantage|member(?:ship)?|account|frequent\s+flyer)\s*(?:number|no\.?|#)\s*[:#]?\s*([A-Za-z0-9*•xX]{5,14})\b/i.exec(text);
  if (!m || !/\d/.test(m[1])) return null;
  return m[1].toUpperCase();
};

const FLIGHT_NUMBER = /\b([A-Z]{2}|[A-Z]\d|\d[A-Z])\s?(\d{1,4})\b/;
const ROUTE = /\b([A-Z]{3})\s*(?:-|–|—|to|→|>|\/)\s*([A-Z]{3})\b/;
const MILES_AT_END = /(?<![$€£\d.,])([+\-−–]?\s?\d[\d,]{0,9})(?:\s*(?:award\s+)?(?:miles|mi))?\s*$/i;

// One statement line (already stripped of its date) as a flight, or null.
const readFlightLine = (date, rest) => {
  const flight = FLIGHT_NUMBER.exec(rest);
  const route = ROUTE.exec(rest);
  if (!flight && !route) return null; // not a flight: dropped
  const milesMatch = MILES_AT_END.exec(rest);
  let miles = null;
  if (milesMatch) {
    const raw = milesMatch[1];
    const value = toNumber(raw);
    // a bare flight number at the end of the line is not a mileage figure
    const isFlightNumber = flight && rest.slice(flight.index, flight.index + flight[0].length).endsWith(raw.trim());
    if (value !== null && !isFlightNumber) miles = /[-−–]/.test(raw) ? -value : value;
  }
  return {
    date,
    flight: flight ? `${flight[1]}${flight[2]}` : '',
    route: route ? `${route[1]}-${route[2]}` : '',
    miles,
  };
};

// Read a pasted statement. Returns what could be found; any part may be missing.
export const parseStatement = (rawText, programId) => {
  const text = String(rawText || '').slice(0, MAX_STATEMENT_CHARS).replace(/\r/g, '').replace(/[\u00a0\t]+/g, ' ');
  const program = LOYALTY_PROGRAMS[programId] || LOYALTY_PROGRAMS[detectProgram(text)] || null;
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);

  const activity = [];
  const seen = new Set();
  let skipped = 0;
  for (let i = 0; i < lines.length && activity.length < MAX_ACTIVITY; i++) {
    const dated = takeDate(lines[i]);
    if (!dated) continue;
    // a table copied from a web page often puts each cell on its own line
    let rest = dated.rest;
    let j = i + 1;
    while (j < lines.length && j <= i + 4 && !takeDate(lines[j]) && !(readFlightLine(dated.date, rest) && MILES_AT_END.test(rest) && readFlightLine(dated.date, rest).miles !== null)) {
      rest = `${rest} ${lines[j]}`.trim();
      j++;
    }
    const entry = readFlightLine(dated.date, rest);
    if (!entry) { skipped++; continue; }
    const key = `${entry.date}|${entry.flight}|${entry.route}`;
    if (seen.has(key)) continue;
    seen.add(key);
    activity.push(entry);
    i = j - 1;
  }

  return {
    program: program ? program.id : null,
    balance: findBalance(text),
    status: program ? findStatus(text, program) : null,
    memberNumber: findMemberNumber(text),
    activity,
    skipped,
  };
};

const dayNumber = (isoDate) => {
  const t = Date.parse(`${String(isoDate).slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(t) ? Math.round(t / 86400000) : null;
};
const cleanFlightNo = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^([A-Z0-9]{2})0+(\d)/, '$1$2');

// Is this statement line one of the flights in the logbook? Same day (or the
// day before/after, for time zones) and the same flight number or route.
export const isInLogbook = (entry, flights) => {
  const day = dayNumber(entry.date);
  if (day === null) return false;
  const number = cleanFlightNo(entry.flight);
  const [from, to] = String(entry.route || '').split('-');
  return (flights || []).some((f) => {
    const candidates = [f, ...((f.legs && f.legs.length > 1) ? f.legs.map(leg => ({ ...leg, date: leg.date || f.date })) : [])];
    return candidates.some((c) => {
      const days = [c.date, f.isRoundTrip ? f.returnDate : null].map(dayNumber).filter(d => d !== null);
      if (!days.some(d => Math.abs(d - day) <= 1)) return false;
      if (number && cleanFlightNo(c.flightNumber) === number) return true;
      if (from && to) {
        const o = String(c.origin || '').toUpperCase();
        const d = String(c.destination || '').toUpperCase();
        return (o === from && d === to) || (f.isRoundTrip && o === to && d === from);
      }
      return false;
    });
  });
};

// What is stored for one programme: fixed fields, bounded sizes.
export const cleanProgramRecord = (record) => {
  const program = LOYALTY_PROGRAMS[record.program];
  if (!program) return null;
  const balance = Number.isFinite(Number(record.balance)) && record.balance !== '' && record.balance !== null
    ? Math.max(0, Math.min(99999999, Math.round(Number(record.balance)))) : null;
  return {
    program: program.id,
    memberNumber: String(record.memberNumber || '').replace(/[^A-Za-z0-9*•]/g, '').slice(0, 20).toUpperCase(),
    status: program.tiers.includes(record.status) ? record.status : 'Member',
    balance,
    updatedAt: record.updatedAt || new Date().toISOString(),
    activity: (record.activity || []).slice(0, MAX_ACTIVITY).map(a => ({
      date: String(a.date || '').slice(0, 10),
      flight: String(a.flight || '').slice(0, 8),
      route: String(a.route || '').slice(0, 7),
      miles: Number.isFinite(a.miles) ? a.miles : null,
    })),
  };
};
