// Credit-card reward programmes whose points can be moved to airline miles.
//
// Only a points balance is kept: the programme, an optional name for the card
// ("Sapphire Preferred"), the number of points, the day the card was opened and
// its annual fee. There is no field for a
// full card number (only an optional last four digits), and nothing is read from a bank: the user types the balance.
// `products` lists each programme's cards with the annual fee in US dollars as
// published when FEES_CHECKED was set; the user can correct the fee on their card.
// Transfer partners change from time to time; the lists name only the airline
// programmes LogBook has cards for, as a guide to where the points can go.

// When the annual fees below were last looked up.
export const FEES_CHECKED = '2027-01-01';

export const CARD_PROGRAMS = {
  chase: {
    id: 'chase', issuer: 'Chase', name: 'Ultimate Rewards', unit: 'points',
    accountUrl: 'https://www.chase.com/personal/credit-cards/ultimate-rewards',
    products: [{ name: 'Sapphire Preferred', fee: 95 }, { name: 'Sapphire Reserve', fee: 795 }, { name: 'Ink Business Preferred', fee: 95 }, { name: 'Sapphire Reserve for Business', fee: 795 }, { name: 'Freedom Unlimited', fee: 0 }, { name: 'Freedom Flex', fee: 0 }],
    partners: ['united', 'southwest', 'jetblue', 'aeroplan', 'ba', 'flyingblue', 'krisflyer'],
  },
  amex: {
    id: 'amex', issuer: 'American Express', short: 'Amex', name: 'Membership Rewards', unit: 'points',
    accountUrl: 'https://global.americanexpress.com/rewards',
    products: [{ name: 'Platinum Card', fee: 895 }, { name: 'Gold Card', fee: 325 }, { name: 'Green Card', fee: 150 }, { name: 'Business Platinum', fee: 895 }, { name: 'Business Gold', fee: 375 }, { name: 'EveryDay', fee: 0 }],
    partners: ['delta', 'jetblue', 'aeroplan', 'ana', 'ba', 'cathay', 'emirates', 'etihad', 'flyingblue', 'qantas', 'qatar', 'krisflyer'],
  },
  citi: {
    id: 'citi', issuer: 'Citi', name: 'ThankYou Rewards', unit: 'points',
    accountUrl: 'https://www.thankyou.com',
    products: [{ name: 'Strata Elite', fee: 595 }, { name: 'Strata Premier', fee: 95 }, { name: 'Strata', fee: 0 }, { name: 'Double Cash', fee: 0 }],
    partners: ['american', 'jetblue', 'flyingblue', 'cathay', 'emirates', 'etihad', 'qantas', 'qatar', 'krisflyer', 'turkish'],
  },
  capitalone: {
    id: 'capitalone', issuer: 'Capital One', name: 'Capital One Miles', unit: 'miles',
    accountUrl: 'https://www.capitalone.com/credit-cards/benefits/rewards/',
    products: [{ name: 'Venture X', fee: 395 }, { name: 'Venture', fee: 95 }, { name: 'VentureOne', fee: 0 }, { name: 'Venture X Business', fee: 395 }, { name: 'Venture Business', fee: 95 }],
    partners: ['aeroplan', 'ba', 'cathay', 'emirates', 'etihad', 'flyingblue', 'qantas', 'krisflyer', 'turkish'],
  },
  bilt: {
    id: 'bilt', issuer: 'Bilt', name: 'Bilt Rewards', unit: 'points',
    accountUrl: 'https://www.biltrewards.com',
    products: [{ name: 'Bilt Palladium', fee: 495 }, { name: 'Bilt Obsidian', fee: 95 }, { name: 'Bilt Blue', fee: 0 }],
    partners: ['united', 'alaska', 'aeroplan', 'ba', 'cathay', 'emirates', 'flyingblue', 'turkish'],
  },
  wellsfargo: {
    id: 'wellsfargo', issuer: 'Wells Fargo', name: 'Wells Fargo Rewards', unit: 'points',
    accountUrl: 'https://www.wellsfargo.com/rewards/',
    products: [{ name: 'Autograph Journey', fee: 95 }, { name: 'Autograph', fee: 0 }],
    partners: ['ba', 'flyingblue'],
  },
};

// The card programmes whose points can be moved to an airline programme.
export const cardProgramsFor = (airlineProgramId) =>
  Object.values(CARD_PROGRAMS).filter(card => card.partners.includes(airlineProgramId));

export const MAX_CARD_PROGRAMS = 10;

// What is stored for one card: fixed fields, bounded sizes, no full card number.
export const cleanCardRecord = (record) => {
  const program = CARD_PROGRAMS[record && record.program];
  if (!program) return null;
  const balance = record.balance !== '' && record.balance !== null && record.balance !== undefined && Number.isFinite(Number(record.balance))
    ? Math.max(0, Math.min(99999999, Math.round(Number(record.balance)))) : null;
  // The card's name is words only: digits are removed so that a card number cannot be stored here.
  const cardName = String(record.cardName || '').replace(/[^A-Za-z &'.-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
  const openedOn = isRealDay(record.openedOn) ? record.openedOn : '';
  const fee = record.annualFee;
  const annualFee = fee !== '' && fee !== null && fee !== undefined && Number.isFinite(Number(fee))
    ? Math.max(0, Math.min(10000, Math.round(Number(fee)))) : null;
  // Optional, to tell two cards of one kind apart: exactly four digits, never more.
  const last4 = /^\d{4}$/.test(String(record.last4 || '')) ? String(record.last4) : '';
  // Each saved card has its own id, so one programme can be added more than once.
  const id = /^[a-z0-9]{6,16}$/.test(String(record.id || '')) ? record.id : Math.random().toString(36).slice(2, 12).padEnd(6, '0');
  return { id, program: program.id, cardName, last4, balance, openedOn, annualFee, updatedAt: record.updatedAt || new Date().toISOString() };
};

// A calendar day written YYYY-MM-DD, between 1950 and 2100.
const isRealDay = (value) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return y >= 1950 && y <= 2100 && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
};

// The listed annual fee of a named card, or null when the card is not in the list.
export const listedFee = (programId, cardName) => {
  const program = CARD_PROGRAMS[programId];
  const product = program && program.products.find(p => p.name === cardName);
  return product ? product.fee : null;
};

// The fee to show for a saved card: the user's own figure first, then the listed one.
export const feeOf = (record) => (record.annualFee !== null && record.annualFee !== undefined
  ? record.annualFee : listedFee(record.program, record.cardName));

// The next anniversary of the day the card was opened, which is when the annual
// fee is charged again: { date: 'YYYY-MM-DD', days } counted from `today`
// (a Date; its local calendar day is used). A card opened on 29 February renews
// on 28 February in other years. Null without a valid opening day.
export const nextRenewal = (openedOn, today = new Date()) => {
  if (!isRealDay(openedOn)) return null;
  const [, mo, d] = openedOn.split('-').map(Number);
  const now = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const anniversary = (year) => {
    const date = new Date(Date.UTC(year, mo - 1, d));
    return date.getUTCMonth() === mo - 1 ? date : new Date(Date.UTC(year, mo - 1, d - 1));
  };
  let next = anniversary(today.getFullYear());
  const opened = Date.UTC(...openedOn.split('-').map((n, i) => (i === 1 ? Number(n) - 1 : Number(n))));
  while (next.getTime() < now || next.getTime() <= opened) next = anniversary(next.getUTCFullYear() + 1);
  return { date: next.toISOString().slice(0, 10), days: Math.round((next.getTime() - now) / 86400000) };
};
