// A rough estimate of the miles a flight could have earned in the user's
// frequent-flyer programme. It is an estimate for interest only: what an
// airline really credits depends on the fare class, the ticketing airline,
// promotions and card bonuses, none of which the logbook knows.
import { getAirlineAlliance } from '../utils/airlines';
import { LOYALTY_PROGRAMS } from './loyaltyStatement';

// A flight on an alliance partner can be credited to the programme of that alliance.
const PROGRAM_ALLIANCE = { united: 'Star Alliance', delta: 'SkyTeam', american: 'Oneworld' };
const OWN_AIRLINE = { united: /\bunited\b/i, delta: /\bdelta\b/i, american: /\bamerican\b/i };

// Miles per US dollar of fare on the programme's own airline, by status.
// United: the rates without a United credit card, in force since April 2026
// (cardholders earn 3 more). Delta and American: 5 plus the status bonus.
export const MILES_PER_DOLLAR = {
  united: { 'Member': 3, 'Premier Silver': 5, 'Premier Gold': 6, 'Premier Platinum': 7, 'Premier 1K': 9, 'Global Services': 9 },
  delta: { 'Member': 5, 'Silver Medallion': 7, 'Gold Medallion': 8, 'Platinum Medallion': 9, 'Diamond Medallion': 11, 'Delta 360': 11 },
  american: { 'Member': 5, 'Gold': 7, 'Platinum': 8, 'Platinum Pro': 9, 'Executive Platinum': 11, 'ConciergeKey': 11 },
};

// Without a fare: a share of the distance flown, by cabin. Partner earning
// charts run from about a quarter of the distance on the cheapest economy
// fares to two or three times the distance in first; these are middle values.
export const DISTANCE_SHARE = { 'Economy': 0.5, 'Premium Economy': 1, 'Business': 1.5, 'First': 2 };

const MAX_PER_TICKET = 75000;

const programFor = (airline, programs) => {
  const alliance = getAirlineAlliance(airline);
  return (programs || []).find(p => LOYALTY_PROGRAMS[p.program] && PROGRAM_ALLIANCE[p.program] === alliance) || null;
};

// Returns null when none of the user's programmes fits the flight, otherwise
// { program, programName, miles, basis: 'fare' | 'distance' | 'award', note }.
export const estimateFlightMiles = (flight, programs) => {
  if (!flight || !programs || programs.length === 0) return null;
  const legs = Array.isArray(flight.legs) && flight.legs.length > 1 ? flight.legs : null;
  const segments = legs
    ? legs.map(leg => ({ airline: leg.airline || flight.airline, distance: leg.distance || 0, serviceClass: leg.serviceClass || flight.serviceClass || 'Economy' }))
    : [{ airline: flight.airline, distance: flight.distance || 0, serviceClass: flight.serviceClass || 'Economy' }];

  const record = segments.map(s => programFor(s.airline, programs)).find(Boolean);
  if (!record) return null;
  const id = record.program;
  const programName = LOYALTY_PROGRAMS[id].name;
  const mine = segments.filter(s => PROGRAM_ALLIANCE[id] === getAirlineAlliance(s.airline));
  const amount = parseFloat(flight.paymentAmount);

  if (flight.paymentType === 'miles' && amount > 0) {
    return { program: id, programName, miles: 0, basis: 'award', note: 'Paid with miles: award tickets normally earn no miles.' };
  }

  const allOwnAirline = mine.length === segments.length && segments.every(s => OWN_AIRLINE[id].test(s.airline || ''));
  if (allOwnAirline && amount > 0) {
    const rate = MILES_PER_DOLLAR[id][record.status] || MILES_PER_DOLLAR[id].Member;
    return {
      program: id, programName, basis: 'fare',
      miles: Math.min(MAX_PER_TICKET, Math.round(amount * rate)),
      note: `${rate} miles per dollar at ${record.status} status on the amount you entered (taxes are not deducted, card bonuses are not included).`,
    };
  }

  const roundTrip = !legs && flight.isRoundTrip ? 2 : 1;
  const miles = Math.round(mine.reduce((sum, s) => sum + s.distance * (DISTANCE_SHARE[s.serviceClass] || DISTANCE_SHARE.Economy), 0) * roundTrip);
  if (miles <= 0) return null;
  return {
    program: id, programName, basis: 'distance', miles,
    note: allOwnAirline
      ? 'Rough figure from the distance and cabin. Enter what you paid for this flight to get an estimate from the fare.'
      : 'Rough figure from the distance and cabin: partner flights earn a share of the distance that depends on the fare class.',
  };
};
