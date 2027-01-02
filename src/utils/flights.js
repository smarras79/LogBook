// Flight-related utility functions
import { findAirport, normaliseAirportCode } from '../data/airportLookup';
import { normaliseCountry } from './geo';

// Landmark detection version - increment when detection logic improves
export const LANDMARK_DETECTION_VERSION = 4; // v2: Added 100mi buffer, consecutive hits, more seas

// Generates a truly unique ID (uses Web Crypto when available)
export const generateId = () =>
  (typeof crypto !== 'undefined' && crypto.randomUUID)
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

// Ensure all flights have unique IDs; reassign duplicates with fresh IDs.
export const ensureUniqueIds = (arr) => {
  const seen = new Set();
  let changed = false;

  const fixed = arr.map(f => {
    let id = f.id;
    if (!id) {
      id = generateId();
      changed = true;
    }
    if (seen.has(id)) {
      id = generateId();
      changed = true;
    }
    seen.add(id);
    return { ...f, id };
  });

  return { fixed, changed };
};

// Fields that older versions of the Gmail import copied into saved flights.
// They are not needed by the logbook and must not be kept: a snippet of the
// email, the booking reference, and parser bookkeeping.
const IMPORT_LEFTOVER_FIELDS = ['snippet', 'confirmationNumber', 'source', 'confidence', 'dateSource',
  'alreadyLogged', 'outboundFlight', 'returnFlight'];

export const stripImportLeftovers = (arr) => {
  let changed = false;
  const flights = arr.map(f => {
    if (!IMPORT_LEFTOVER_FIELDS.some(k => k in f)) return f;
    changed = true;
    const copy = { ...f };
    IMPORT_LEFTOVER_FIELDS.forEach(k => { delete copy[k]; });
    return copy;
  });
  return { flights, changed };
};

// Document id of a flight in the shared (opt-in) flight registry; '' if it cannot be shared.
export const registryKey = (flight) =>
  flight && flight.flightNumber && flight.date
    ? `${flight.flightNumber}_${flight.date}`.toUpperCase().replace(/[^A-Z0-9_-]/g, '')
    : '';

// Miles flown in each cabin class, best cabin first. Round trips count twice
// and each leg of a connecting trip counts in its own cabin, so the figures add
// up to the "Total Miles" card.
export const SERVICE_CLASS_ORDER = ['First', 'Business', 'Premium Economy', 'Economy'];

export const milesByServiceClass = (flights) => {
  const totals = {};
  const add = (cls, miles) => {
    const name = SERVICE_CLASS_ORDER.includes(cls) ? cls : 'Economy';
    if (miles > 0) totals[name] = (totals[name] || 0) + miles;
  };
  (flights || []).forEach(f => {
    const rt = f.isRoundTrip ? 2 : 1;
    const legs = Array.isArray(f.legs) ? f.legs : [];
    const legMiles = legs.reduce((sum, leg) => sum + (leg.distance || 0), 0);
    if (legs.length > 1 && legMiles > 0) {
      legs.forEach(leg => add(leg.serviceClass, (leg.distance || 0) * rt));
    } else {
      add(f.serviceClass || (legs[0] && legs[0].serviceClass), (f.distance || 0) * rt);
    }
  });
  return SERVICE_CLASS_ORDER.filter(cls => totals[cls]).map(cls => [cls, Math.round(totals[cls])]);
};

// Get FlightRadar24 URL for a flight number
export const getFlightRadar24Url = (flightNumber, date) => {
  if (!flightNumber) return null;

  // Remove spaces and convert to uppercase for consistency
  const cleanFlightNumber = flightNumber.replace(/\s+/g, '').toUpperCase();

  // FlightRadar24 uses lowercase for flight numbers in URLs
  return `https://www.flightradar24.com/data/flights/${cleanFlightNumber.toLowerCase()}`;
};

// Check if a flight needs landmark refresh
export const flightNeedsLandmarkRefresh = (flight) => {
  // Only refresh if flight has landmarks and version is outdated
  if (!flight.featuresCrossed || flight.featuresCrossed.length === 0) return false;
  return !flight.landmarkVersion || flight.landmarkVersion < LANDMARK_DETECTION_VERSION;
};

// Check if a flight could have landmarks added
export const flightCouldHaveLandmarks = (flight) => {
  // No landmarks yet AND the current detection has not already looked at it.
  // (Without the version check a route that genuinely crosses nothing, such as
  // CDG–FRA, was re-scanned on every run and the banner never went away.)
  const none = !flight.featuresCrossed || flight.featuresCrossed.length === 0;
  return none && (flight.landmarkVersion || 0) < LANDMARK_DETECTION_VERSION;
};

// Get flights that could benefit from landmark refresh
export const getFlightsNeedingLandmarkRefresh = (flights) => {
  return flights.filter(f => flightNeedsLandmarkRefresh(f));
};

// Get flights that could have landmarks added
export const getFlightsForLandmarkAddition = (flights) => {
  return flights.filter(f => flightCouldHaveLandmarks(f));
};

// Estimate passenger count based on aircraft type
export const getPassengerEstimate = (aircraftType) => {
  const type = (aircraftType || "").toUpperCase();
  let capacity = 150;
  if (type.includes("380")) capacity = 500;
  else if (type.includes("747")) capacity = 416;
  else if (type.includes("777") || type.includes("350")) capacity = 350;
  else if (type.includes("787") || type.includes("330")) capacity = 250;
  else if (type.includes("340")) capacity = 290;
  else if (type.includes("767")) capacity = 220;
  else if (/CRJ|ERJ|EMB|ATR|DASH|DHC|Q400|\bE-?(1[79][05])\b/.test(type)) capacity = 80;
  return Math.round(capacity * 0.82);
};

// Estimate personal CO2 emissions in kg based on distance (miles) and service class
// Base rate: ~0.14 kg CO2 per passenger-mile for economy (industry standard per-person rate)
// Class multipliers account for seat space/fuel share per passenger
export const getCarbonEstimate = (distance, serviceClass) => {
  const baseRatePerMile = 0.14; // kg CO2 per passenger-mile for economy
  const classMultipliers = {
    'Economy': 1.0,
    'Premium Economy': 1.5,
    'Business': 2.5,
    'First': 4.0
  };
  const multiplier = classMultipliers[serviceClass] || 1.0;
  return Math.round(distance * baseRatePerMile * multiplier);
};

// Calculate user stats for contest/leaderboard
export const calculateUserStats = (userFlights) => {
  // For round trips, count distance twice (outbound + return)
  const totalMiles = userFlights.reduce((sum, f) => {
    const multiplier = f.isRoundTrip ? 2 : 1;
    return sum + (f.distance || 0) * multiplier;
  }, 0);

  // For round trips, count as 2 flights (or 2x legs for multi-leg)
  const totalFlightLegs = userFlights.reduce((count, f) => {
    const baseCount = f.legs && f.legs.length > 1 ? f.legs.length : 1;
    const multiplier = f.isRoundTrip ? 2 : 1;
    return count + (baseCount * multiplier);
  }, 0);

  // Include the stops of multi-leg trips, as the personal dashboard does.
  const legsOf = (f) => (Array.isArray(f.legs) ? f.legs : []);
  const uniqueCountries = [...new Set(userFlights.flatMap(f => [
    f.originCountry, f.destCountry, ...legsOf(f).flatMap(l => [l.originCountry, l.destCountry]),
  ]).filter(Boolean).map(normaliseCountry))].length;
  const uniqueAirports = [...new Set(userFlights.flatMap(f => [
    f.origin, f.destination, ...legsOf(f).flatMap(l => [l.origin, l.destination]),
  ]).filter(Boolean))].length;

  // Calculate CO2 emissions (round trips = 2x emissions)
  const classMultipliers = { 'Economy': 1.0, 'Premium Economy': 1.5, 'Business': 2.5, 'First': 4.0 };
  const totalCO2 = userFlights.reduce((sum, f) => {
    const rtMultiplier = f.isRoundTrip ? 2 : 1;
    if (f.legs && f.legs.length > 1) {
      return sum + f.legs.reduce((legSum, leg) => {
        const mult = classMultipliers[leg.serviceClass] || 1.0;
        return legSum + Math.round((leg.distance || 0) * 0.14 * mult);
      }, 0) * rtMultiplier;
    }
    const mult = classMultipliers[f.serviceClass] || 1.0;
    return sum + Math.round((f.distance || 0) * 0.14 * mult) * rtMultiplier;
  }, 0);

  return {
    totalMiles,
    totalFlights: totalFlightLegs,
    uniqueCountries,
    uniqueAirports,
    totalCO2
  };
};

// Resolve an airport by IATA (3-letter) or ICAO (4-letter) code.
// The curated local list is checked first, then the complete bundled table
// (≈7,700 airports). Nothing is downloaded from third parties at save time.
export const fetchAirportData = async (AIRPORTS_DATABASE, code) => {
  const cleanCode = normaliseAirportCode(code);
  if (!cleanCode) return null;
  const local = AIRPORTS_DATABASE.find(a => a.code === cleanCode);
  if (local) return local;
  try {
    const found = await findAirport(cleanCode);
    if (found) {
      // Prefer the curated entry when an ICAO code maps to an airport we know.
      return AIRPORTS_DATABASE.find(a => a.code === found.code) || found;
    }
  } catch (e) {
    console.error('Airport table failed to load', e);
  }
  return null;
};
