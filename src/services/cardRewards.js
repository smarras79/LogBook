// Credit-card reward programmes whose points can be moved to airline miles.
//
// Only a points balance is kept: the programme, an optional name for the card
// ("Sapphire Preferred") and the number of points. There is no field for a
// card number, and nothing is read from a bank: the user types the balance.
// Transfer partners change from time to time; the lists name only the airline
// programmes LogBook has cards for, as a guide to where the points can go.

export const CARD_PROGRAMS = {
  chase: {
    id: 'chase', issuer: 'Chase', name: 'Ultimate Rewards', unit: 'points',
    accountUrl: 'https://www.chase.com/personal/credit-cards/ultimate-rewards',
    partners: ['united', 'southwest', 'jetblue', 'aeroplan', 'ba', 'flyingblue', 'krisflyer'],
  },
  amex: {
    id: 'amex', issuer: 'American Express', short: 'Amex', name: 'Membership Rewards', unit: 'points',
    accountUrl: 'https://global.americanexpress.com/rewards',
    partners: ['delta', 'jetblue', 'aeroplan', 'ana', 'ba', 'cathay', 'emirates', 'etihad', 'flyingblue', 'qantas', 'qatar', 'krisflyer'],
  },
  citi: {
    id: 'citi', issuer: 'Citi', name: 'ThankYou Rewards', unit: 'points',
    accountUrl: 'https://www.thankyou.com',
    partners: ['american', 'jetblue', 'flyingblue', 'cathay', 'emirates', 'etihad', 'qantas', 'qatar', 'krisflyer', 'turkish'],
  },
  capitalone: {
    id: 'capitalone', issuer: 'Capital One', name: 'Capital One Miles', unit: 'miles',
    accountUrl: 'https://www.capitalone.com/credit-cards/benefits/rewards/',
    partners: ['aeroplan', 'ba', 'cathay', 'emirates', 'etihad', 'flyingblue', 'qantas', 'krisflyer', 'turkish'],
  },
  bilt: {
    id: 'bilt', issuer: 'Bilt', name: 'Bilt Rewards', unit: 'points',
    accountUrl: 'https://www.biltrewards.com',
    partners: ['united', 'alaska', 'aeroplan', 'ba', 'cathay', 'emirates', 'flyingblue', 'turkish'],
  },
  wellsfargo: {
    id: 'wellsfargo', issuer: 'Wells Fargo', name: 'Wells Fargo Rewards', unit: 'points',
    accountUrl: 'https://www.wellsfargo.com/rewards/',
    partners: ['ba', 'flyingblue'],
  },
};

// The card programmes whose points can be moved to an airline programme.
export const cardProgramsFor = (airlineProgramId) =>
  Object.values(CARD_PROGRAMS).filter(card => card.partners.includes(airlineProgramId));

export const MAX_CARD_PROGRAMS = 10;

// What is stored for one programme: fixed fields, bounded sizes, no card number.
export const cleanCardRecord = (record) => {
  const program = CARD_PROGRAMS[record && record.program];
  if (!program) return null;
  const balance = record.balance !== '' && record.balance !== null && record.balance !== undefined && Number.isFinite(Number(record.balance))
    ? Math.max(0, Math.min(99999999, Math.round(Number(record.balance)))) : null;
  // The card's name is words only: digits are removed so that a card number cannot be stored here.
  const cardName = String(record.cardName || '').replace(/[^A-Za-z &'.-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
  return { program: program.id, cardName, balance, updatedAt: record.updatedAt || new Date().toISOString() };
};
