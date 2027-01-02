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
    products: [{ name: 'Sapphire Preferred', fee: 95 }, { name: 'Sapphire Reserve', fee: 795 }, { name: 'Ink Business Preferred', fee: 95 }, { name: 'Sapphire Reserve for Business', fee: 795 }, { name: 'Freedom Unlimited', fee: 0 }, { name: 'Freedom Flex', fee: 0 }, { name: 'Ink Business Cash', fee: 0 }, { name: 'Ink Business Unlimited', fee: 0 }],
    partners: ['united', 'southwest', 'jetblue', 'aeroplan', 'ba', 'flyingblue', 'krisflyer', 'hyatt', 'marriott', 'ihg'],
  },
  amex: {
    id: 'amex', issuer: 'American Express', short: 'Amex', name: 'Membership Rewards', unit: 'points',
    accountUrl: 'https://global.americanexpress.com/rewards',
    products: [{ name: 'Platinum Card', fee: 895 }, { name: 'Gold Card', fee: 325 }, { name: 'Green Card', fee: 150 }, { name: 'Business Platinum', fee: 895 }, { name: 'Business Gold', fee: 375 }, { name: 'EveryDay', fee: 0 }, { name: 'EveryDay Preferred', fee: 95 }, { name: 'Business Green', fee: 95 }, { name: 'Blue Business Plus', fee: 0 }],
    partners: ['delta', 'jetblue', 'aeroplan', 'ana', 'ba', 'cathay', 'emirates', 'etihad', 'flyingblue', 'qantas', 'qatar', 'krisflyer', 'hilton', 'marriott', 'choice'],
  },
  citi: {
    id: 'citi', issuer: 'Citi', name: 'ThankYou Rewards', unit: 'points',
    accountUrl: 'https://www.thankyou.com',
    products: [{ name: 'Strata Elite', fee: 595 }, { name: 'Strata Premier', fee: 95 }, { name: 'Strata', fee: 0 }, { name: 'Double Cash', fee: 0 }, { name: 'Custom Cash', fee: 0 }, { name: 'Rewards Plus', fee: 0 }],
    partners: ['american', 'jetblue', 'flyingblue', 'cathay', 'emirates', 'etihad', 'qantas', 'qatar', 'krisflyer', 'turkish', 'choice', 'wyndham', 'accor'],
  },
  capitalone: {
    id: 'capitalone', issuer: 'Capital One', name: 'Capital One Miles', unit: 'miles',
    accountUrl: 'https://www.capitalone.com/credit-cards/benefits/rewards/',
    products: [{ name: 'Venture X', fee: 395 }, { name: 'Venture Rewards', fee: 95, aka: ['Venture'] }, { name: 'VentureOne', fee: 0 }, { name: 'Venture X Business', fee: 395 }, { name: 'Venture Business', fee: 95 }],
    partners: ['aeroplan', 'ba', 'cathay', 'emirates', 'etihad', 'flyingblue', 'qantas', 'krisflyer', 'turkish', 'wyndham', 'choice', 'accor'],
  },
  bilt: {
    id: 'bilt', issuer: 'Bilt', name: 'Bilt Rewards', unit: 'points',
    accountUrl: 'https://www.biltrewards.com',
    products: [{ name: 'Bilt Palladium', fee: 495 }, { name: 'Bilt Obsidian', fee: 95 }, { name: 'Bilt Blue', fee: 0 }],
    partners: ['united', 'alaska', 'aeroplan', 'ba', 'cathay', 'emirates', 'flyingblue', 'turkish', 'hyatt', 'marriott', 'hilton', 'ihg', 'accor'],
  },
  wellsfargo: {
    id: 'wellsfargo', issuer: 'Wells Fargo', name: 'Wells Fargo Rewards', unit: 'points',
    accountUrl: 'https://www.wellsfargo.com/rewards/',
    products: [{ name: 'Autograph Journey', fee: 95 }, { name: 'Autograph', fee: 0 }],
    partners: ['ba', 'flyingblue', 'choice'],
  },

  // Airline co-branded cards: the miles go straight to the airline programme in
  // `earnsInto`, so there is no separate balance and nothing to transfer.
  cb_united: {
    id: 'cb_united', issuer: 'United', bank: 'Chase', earnsInto: 'united',
    accountUrl: 'https://www.chase.com',
    products: [{ name: 'United Gateway Card', fee: 0 }, { name: 'United Explorer Card', fee: 150 }, { name: 'United Quest Card', fee: 350 }, { name: 'United Club Card', fee: 695 }, { name: 'United Business Card', fee: 150 }, { name: 'United Club Business Card', fee: 695 }],
    partners: [],
  },
  cb_delta: {
    id: 'cb_delta', issuer: 'Delta', bank: 'American Express', earnsInto: 'delta',
    accountUrl: 'https://www.americanexpress.com',
    products: [{ name: 'Delta SkyMiles Blue', fee: 0 }, { name: 'Delta SkyMiles Gold', fee: 150 }, { name: 'Delta SkyMiles Platinum', fee: 350 }, { name: 'Delta SkyMiles Reserve', fee: 650 }, { name: 'Delta SkyMiles Gold Business', fee: 150 }, { name: 'Delta SkyMiles Platinum Business', fee: 350 }, { name: 'Delta SkyMiles Reserve Business', fee: 650 }],
    partners: [],
  },
  cb_american: {
    id: 'cb_american', issuer: 'American Airlines', bank: 'Citi', earnsInto: 'american',
    accountUrl: 'https://www.citi.com',
    products: [{ name: 'AAdvantage MileUp', fee: 0 }, { name: 'AAdvantage Platinum Select', fee: 150 }, { name: 'AAdvantage Globe', fee: 350 }, { name: 'AAdvantage Executive', fee: 695 }, { name: 'AAdvantage Business', fee: 150 }],
    partners: [],
  },
  cb_southwest: {
    id: 'cb_southwest', issuer: 'Southwest', bank: 'Chase', earnsInto: 'southwest',
    accountUrl: 'https://www.chase.com',
    products: [{ name: 'Southwest Rapid Rewards Plus', fee: 99 }, { name: 'Southwest Rapid Rewards Premier', fee: 149 }, { name: 'Southwest Rapid Rewards Priority', fee: 229 }, { name: 'Southwest Premier Business', fee: 149 }, { name: 'Southwest Performance Business', fee: 299 }],
    partners: [],
  },
  cb_jetblue: {
    id: 'cb_jetblue', issuer: 'JetBlue', bank: 'Barclays', earnsInto: 'jetblue',
    accountUrl: 'https://www.barclaysus.com',
    products: [{ name: 'JetBlue Card', fee: 0 }, { name: 'JetBlue Plus Card', fee: 99 }, { name: 'JetBlue Premier Card', fee: 499 }, { name: 'JetBlue Business Card', fee: 99 }],
    partners: [],
  },
  cb_alaska: {
    id: 'cb_alaska', issuer: 'Alaska Airlines', bank: 'Bank of America', earnsInto: 'alaska',
    accountUrl: 'https://www.bankofamerica.com',
    products: [{ name: 'Atmos Rewards Ascent', fee: 95 }, { name: 'Atmos Rewards Summit', fee: 395 }, { name: 'Atmos Rewards Business', fee: 95 }],
    partners: [],
  },
  cb_aeroplan: {
    id: 'cb_aeroplan', issuer: 'Air Canada', bank: 'Chase', earnsInto: 'aeroplan',
    accountUrl: 'https://www.chase.com',
    products: [{ name: 'Aeroplan Card', fee: 195 }],
    partners: [],
  },
  cb_ba: {
    id: 'cb_ba', issuer: 'British Airways', bank: 'Chase', earnsInto: 'ba',
    accountUrl: 'https://www.chase.com',
    products: [{ name: 'British Airways Visa Signature', fee: 95 }],
    partners: [],
  },
  cb_flyingblue: {
    id: 'cb_flyingblue', issuer: 'Air France KLM', bank: 'Bank of America', earnsInto: 'flyingblue',
    accountUrl: 'https://www.bankofamerica.com',
    products: [{ name: 'Air France KLM World Elite Mastercard', fee: 89 }],
    partners: [],
  },
  cb_milesandmore: {
    id: 'cb_milesandmore', issuer: 'Lufthansa', bank: 'Barclays', earnsInto: 'milesandmore',
    accountUrl: 'https://www.barclaysus.com',
    products: [{ name: 'Miles and More World Elite Mastercard', fee: 89 }],
    partners: [],
  },
  cb_emirates: {
    id: 'cb_emirates', issuer: 'Emirates', bank: 'Barclays', earnsInto: 'emirates',
    accountUrl: 'https://www.barclaysus.com',
    products: [{ name: 'Emirates Skywards Rewards', fee: 99 }, { name: 'Emirates Skywards Premium', fee: 499 }],
    partners: [],
  },

  // Hotel co-branded cards, which work like the airline ones.
  cb_marriott: {
    id: 'cb_marriott', issuer: 'Marriott', bank: 'Chase / American Express', earnsInto: 'marriott',
    accountUrl: 'https://www.marriott.com/credit-cards.mi',
    products: [{ name: 'Marriott Bonvoy Bold', fee: 0 }, { name: 'Marriott Bonvoy Boundless', fee: 95 }, { name: 'Marriott Bonvoy Bountiful', fee: 250 }, { name: 'Marriott Bonvoy Bevy', fee: 250 }, { name: 'Marriott Bonvoy Brilliant', fee: 650 }, { name: 'Marriott Bonvoy Business', fee: 125 }],
    partners: [],
  },
  cb_hilton: {
    id: 'cb_hilton', issuer: 'Hilton', bank: 'American Express', earnsInto: 'hilton',
    accountUrl: 'https://www.americanexpress.com',
    products: [{ name: 'Hilton Honors Card', fee: 0 }, { name: 'Hilton Honors Surpass', fee: 150 }, { name: 'Hilton Honors Aspire', fee: 550 }, { name: 'Hilton Honors Business', fee: 195 }],
    partners: [],
  },
  cb_hyatt: {
    id: 'cb_hyatt', issuer: 'Hyatt', bank: 'Chase', earnsInto: 'hyatt',
    accountUrl: 'https://www.chase.com',
    products: [{ name: 'World of Hyatt Card', fee: 95 }, { name: 'World of Hyatt Business Card', fee: 199 }],
    partners: [],
  },
  cb_ihg: {
    id: 'cb_ihg', issuer: 'IHG', bank: 'Chase', earnsInto: 'ihg',
    accountUrl: 'https://www.chase.com',
    products: [{ name: 'IHG One Rewards Traveler', fee: 0 }, { name: 'IHG One Rewards Premier', fee: 150 }, { name: 'IHG One Rewards Premier Business', fee: 150 }],
    partners: [],
  },
  cb_wyndham: {
    id: 'cb_wyndham', issuer: 'Wyndham', bank: 'Barclays', earnsInto: 'wyndham',
    accountUrl: 'https://www.barclaysus.com',
    products: [{ name: 'Wyndham Rewards Earner', fee: 0 }, { name: 'Wyndham Rewards Earner Plus', fee: 75 }, { name: 'Wyndham Rewards Earner Business', fee: 95 }],
    partners: [],
  },
  cb_choice: {
    id: 'cb_choice', issuer: 'Choice Hotels', bank: 'Wells Fargo', earnsInto: 'choice',
    accountUrl: 'https://www.wellsfargo.com',
    products: [{ name: 'Choice Privileges Mastercard', fee: 0 }, { name: 'Choice Privileges Select Mastercard', fee: 95 }],
    partners: [],
  },

  // Any card that is not listed: the user types its name and fee.
  other: { id: 'other', issuer: 'Other', name: 'Other card', unit: 'points', generic: true, accountUrl: '', products: [], partners: [] },
};

// The card programmes whose points can be moved to an airline programme.
export const cardProgramsFor = (airlineProgramId) =>
  Object.values(CARD_PROGRAMS).filter(card => card.partners.includes(airlineProgramId));

// The airline's own co-branded cards, whose miles are credited straight to the programme.
export const cobrandFor = (airlineProgramId) =>
  Object.values(CARD_PROGRAMS).find(card => card.earnsInto === airlineProgramId) || null;

export const MAX_CARD_PROGRAMS = 20;

// What is stored for one card: fixed fields, bounded sizes, no full card number.
export const cleanCardRecord = (record) => {
  const program = CARD_PROGRAMS[record && record.program];
  if (!program) return null;
  const direct = !!program.earnsInto; // a co-branded card has no balance of its own
  const balance = !direct && record.balance !== '' && record.balance !== null && record.balance !== undefined && Number.isFinite(Number(record.balance))
    ? Math.max(0, Math.min(99999999, Math.round(Number(record.balance)))) : null;
  // The card's name is words only: digits are removed so that a card number cannot be stored here.
  const typedName = String(record.cardName || '').replace(/[^A-Za-z &'.-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
  // A typed name that matches a listed card takes the list's spelling, so that its fee is known.
  const known = findProduct(program.id, typedName);
  const cardName = known ? known.name : typedName;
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

// The listed card a name refers to, however it was typed: capitals, a leading
// issuer name ("Citi Strata Premier") and a trailing "card" do not matter.
const plainName = (name, program) => {
  let text = String(name || '').toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
  for (const lead of [program.issuer, program.short, program.bank].filter(Boolean)) {
    const prefix = `${lead.toLowerCase()} `;
    if (text.startsWith(prefix)) text = text.slice(prefix.length);
  }
  return text.replace(/ (credit )?card$/, '').trim();
};
export const findProduct = (programId, cardName) => {
  const program = CARD_PROGRAMS[programId];
  if (!program || !cardName) return null;
  const wanted = plainName(cardName, program);
  return program.products.find(p => p.name === cardName) || program.products.find(p => [p.name, ...(p.aka || [])].some(n => plainName(n, program) === wanted)) || null;
};

// The listed annual fee of a named card, or null when the card is not in the list.
export const listedFee = (programId, cardName) => {
  const product = findProduct(programId, cardName);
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
