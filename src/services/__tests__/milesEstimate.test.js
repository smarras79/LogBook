import { describe, it, expect } from 'vitest';
import { estimateFlightMiles } from '../milesEstimate';

const united = { program: 'united', status: 'Premier Gold' };
const delta = { program: 'delta', status: 'Member' };

describe('miles earned estimate', () => {
  it('uses the fare on the programme\'s own airline', () => {
    const e = estimateFlightMiles({ airline: 'United Airlines', distance: 2565, serviceClass: 'Economy', paymentType: 'money', paymentAmount: '400' }, [united]);
    expect(e).toMatchObject({ program: 'united', basis: 'fare', miles: 2400 });
  });
  it('falls back to distance and cabin without a fare', () => {
    expect(estimateFlightMiles({ airline: 'United Airlines', distance: 2565, serviceClass: 'Business' }, [united])).toMatchObject({ basis: 'distance', miles: 3848 });
    expect(estimateFlightMiles({ airline: 'United Airlines', distance: 1000, serviceClass: 'Economy', isRoundTrip: true }, [united]).miles).toBe(1000);
  });
  it('credits alliance partners by distance even when a fare is entered', () => {
    const e = estimateFlightMiles({ airline: 'Lufthansa', distance: 373, serviceClass: 'Economy', paymentType: 'money', paymentAmount: '200' }, [united]);
    expect(e).toMatchObject({ program: 'united', basis: 'distance', miles: 187 });
  });
  it('gives nothing when no programme fits the airline', () => {
    expect(estimateFlightMiles({ airline: 'British Airways', distance: 3451 }, [united, delta])).toBe(null);
    expect(estimateFlightMiles({ airline: 'United Airlines', distance: 100 }, [])).toBe(null);
  });
  it('prefers the airline\'s own programme when two share an alliance', () => {
    const aeroplan = { program: 'aeroplan', status: '35K' };
    expect(estimateFlightMiles({ airline: 'Air Canada', distance: 1000 }, [united, aeroplan])).toMatchObject({ program: 'aeroplan', unit: 'points', miles: 500 });
    expect(estimateFlightMiles({ airline: 'United Airlines', distance: 1000 }, [aeroplan, united]).program).toBe('united');
    expect(estimateFlightMiles({ airline: 'Lufthansa', distance: 1000 }, [aeroplan, united]).program).toBe('aeroplan');
  });
  it('credits an airline outside the alliances only to its own programme', () => {
    const emirates = { program: 'emirates', status: 'Gold' };
    expect(estimateFlightMiles({ airline: 'Emirates', distance: 3000, paymentType: 'money', paymentAmount: '900' }, [emirates])).toMatchObject({ program: 'emirates', basis: 'distance', miles: 1500 });
    expect(estimateFlightMiles({ airline: 'Ryanair', distance: 3000 }, [emirates])).toBe(null);
  });
  it('shows no miles for an award ticket', () => {
    expect(estimateFlightMiles({ airline: 'Delta Air Lines', distance: 900, paymentType: 'miles', paymentAmount: '25000' }, [delta])).toMatchObject({ basis: 'award', miles: 0 });
  });
  it('counts only the legs flown with the programme\'s alliance', () => {
    const e = estimateFlightMiles({ airline: 'United Airlines', distance: 5000, legs: [
      { airline: 'United Airlines', distance: 2000, serviceClass: 'Economy' },
      { airline: 'British Airways', distance: 3000, serviceClass: 'Economy' } ] }, [united]);
    expect(e.miles).toBe(1000);
  });
});
