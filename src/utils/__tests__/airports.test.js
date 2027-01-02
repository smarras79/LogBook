import { findAirport, normaliseAirportCode, searchAllAirports } from '../../data/airportLookup';
import { milesByServiceClass, fetchAirportData, stripImportLeftovers, registryKey, calculateUserStats, flightCouldHaveLandmarks, LANDMARK_DETECTION_VERSION } from '../flights';
import { getAirlineAlliance } from '../airlines';
import { getContinent, searchAirports } from '../geo';
import AIRPORTS_DATABASE from '../../data/airports';

describe('complete airport table', () => {
  test('finds airports by IATA code', async () => {
    expect((await findAirport('VCE')).city).toBe('Venice');
    expect((await findAirport('FRA')).country).toBe('Germany');
    expect((await findAirport('YUL')).icao).toBe('CYUL');
  });

  test('finds airports by ICAO code', async () => {
    expect((await findAirport('LIPZ')).code).toBe('VCE');
    expect((await findAirport('EDDF')).code).toBe('FRA');
    expect((await findAirport('KJFK')).code).toBe('JFK');
  });

  test('tolerates brackets, spaces and lower case (the "(VCE)" bug)', async () => {
    expect(normaliseAirportCode(' (vce) ')).toBe('VCE');
    for (const raw of ['(VCE)', ' vce ', '[FRA]', 'lipz']) {
      const airport = await fetchAirportData(AIRPORTS_DATABASE, raw);
      expect(airport).toBeTruthy();
      expect(typeof airport.lat).toBe('number');
      expect(airport.code).toMatch(/^[A-Z]{3}$/);
    }
  });

  test('unknown or malformed codes resolve to nothing', async () => {
    expect(await findAirport('ZZZZ')).toBeNull();
    expect(await findAirport('')).toBeNull();
    expect(await fetchAirportData(AIRPORTS_DATABASE, 'NOT AN AIRPORT')).toBeFalsy();
  });

  test('every airport has usable coordinates and a country', async () => {
    const hits = await searchAllAirports('venice');
    expect(hits.some(a => a.code === 'VCE')).toBe(true);
    for (const a of hits) {
      expect(Math.abs(a.lat)).toBeLessThanOrEqual(90);
      expect(Math.abs(a.lon)).toBeLessThanOrEqual(180);
    }
    expect(getContinent((await findAirport('VCE')).country)).toBe('Europe');
    expect(getContinent((await findAirport('JFK')).country)).toBe('North America');
  });

  test('the airport picker finds ICAO codes once the table is loaded', async () => {
    await findAirport('VCE'); // loads the table
    expect(searchAirports('LIPZ')[0].code).toBe('VCE');
    expect(searchAirports('vce')[0].code).toBe('VCE');
    expect(searchAirports('v')).toEqual([]);
  });
});

describe('flight helpers', () => {
  test('stripImportLeftovers removes email-derived fields only', () => {
    const { flights, changed } = stripImportLeftovers([
      { id: '1', origin: 'VCE', destination: 'FRA', snippet: 'Dear Simone…', confirmationNumber: 'ABC123', source: 'text', notes: 'keep' },
      { id: '2', origin: 'FRA', destination: 'YUL' },
    ]);
    expect(changed).toBe(true);
    expect(flights[0]).toEqual({ id: '1', origin: 'VCE', destination: 'FRA', notes: 'keep' });
    expect(stripImportLeftovers(flights).changed).toBe(false);
  });

  test('registryKey', () => {
    expect(registryKey({ flightNumber: 'lh 325', date: '2026-12-27' })).toBe('LH325_2026-12-27');
    expect(registryKey({ flightNumber: '', date: '2026-12-27' })).toBe('');
    expect(registryKey({ flightNumber: 'LH325' })).toBe('');
  });

  test('alliances are matched on whole names', () => {
    expect(getAirlineAlliance('Lufthansa')).toBe('Star Alliance');
    expect(getAirlineAlliance('United Airlines')).toBe('Star Alliance');
    expect(getAirlineAlliance('Air Canada')).toBe('Star Alliance');
    expect(getAirlineAlliance('Ryanair')).toBe('Independent');
    expect(getAirlineAlliance('Aeroflot')).not.toBe('Star Alliance');
    expect(getAirlineAlliance('easyJet')).toBe('Independent');
    expect(getAirlineAlliance('A')).toBe('Independent');
  });

  test('leaderboard stats count the stops of multi-leg trips', () => {
    const stats = calculateUserStats([{
      origin: 'VCE', destination: 'YUL', originCountry: 'Italy', destCountry: 'Canada', distance: 4000,
      legs: [
        { origin: 'VCE', destination: 'FRA', originCountry: 'Italy', destCountry: 'Germany', distance: 400 },
        { origin: 'FRA', destination: 'YUL', originCountry: 'Germany', destCountry: 'Canada', distance: 3600 },
      ],
    }]);
    expect(stats.uniqueAirports).toBe(3);
    expect(stats.uniqueCountries).toBe(3);
  });

  test('miles by class: round trips double, legs count in their own cabin, total matches', () => {
    const flights = [
      { distance: 1000, serviceClass: 'Economy' },
      { distance: 2000, serviceClass: 'Business', isRoundTrip: true },
      { distance: 4000, serviceClass: 'Economy', legs: [
        { distance: 400, serviceClass: 'Economy' }, { distance: 3600, serviceClass: 'First' } ] },
      { distance: 500 },                               // no class recorded: economy
      { distance: 0, serviceClass: 'Business' },
    ];
    expect(milesByServiceClass(flights)).toEqual([['First', 3600], ['Business', 4000], ['Economy', 1900]]);
    expect(milesByServiceClass([])).toEqual([]);
  });

  test('a flight already scanned with no landmarks is not pending forever', () => {
    expect(flightCouldHaveLandmarks({ originLat: 1, originLon: 1, destLat: 2, destLon: 2, featuresCrossed: [], landmarkVersion: LANDMARK_DETECTION_VERSION })).toBe(false);
  });
});
