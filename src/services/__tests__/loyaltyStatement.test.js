import { describe, it, expect } from 'vitest';
import { parseStatement, detectProgram, isInLogbook, cleanProgramRecord, allianceTierOf, LOYALTY_PROGRAMS } from '../loyaltyStatement';

const UNITED = `
MileagePlus account summary
MileagePlus number: AB123456
Premier Gold
Miles balance: 84,312

Activity
11/02/2026  UA1549 EWR-SFO  United Economy (K)   2,565 miles
10/20/2026  Chase MileagePlus Explorer Card purchases   1,204 miles
10/05/2026  UA 88 EWR to PEK   +6,824
09/14/2026  Award ticket UA901 SFO-LHR   -30,000 miles
09/01/2026  Hotel partner bonus  500 miles
`;

const DELTA_CELLS = `
SkyMiles® Member
Diamond Medallion
SkyMiles # 1234567890
Total Miles Available
152,008
Oct 19, 2026
DL 1
JFK - LHR
3,451
Sep 3, 2026
Delta SkyMiles American Express Card
2,000
`;

const AA = `
AAdvantage® account
AAdvantage number 1AB2C34
Status: Platinum Pro
Award miles 40,150
14 Aug 2026 AA 169 LAX/NRT Flight 5,451
`;

describe('frequent-flyer statement reader', () => {
  it('recognises the programme', () => {
    expect(detectProgram(UNITED)).toBe('united');
    expect(detectProgram(DELTA_CELLS)).toBe('delta');
    expect(detectProgram(AA)).toBe('american');
    expect(detectProgram('hello')).toBe(null);
  });

  it('reads balance, status and member number', () => {
    const u = parseStatement(UNITED);
    expect(u.balance).toBe(84312);
    expect(u.status).toBe('Premier Gold');
    expect(u.memberNumber).toBe('AB123456');
    const d = parseStatement(DELTA_CELLS);
    expect(d.balance).toBe(152008);
    expect(d.status).toBe('Diamond Medallion');
    expect(d.memberNumber).toBe('1234567890');
    const a = parseStatement(AA);
    expect(a.balance).toBe(40150);
    expect(a.status).toBe('Platinum Pro');
    expect(a.memberNumber).toBe('1AB2C34');
  });

  it('keeps flight lines only and drops card and partner activity', () => {
    const u = parseStatement(UNITED);
    expect(u.activity).toEqual([
      { date: '2026-11-02', flight: 'UA1549', route: 'EWR-SFO', miles: 2565 },
      { date: '2026-10-05', flight: 'UA88', route: 'EWR-PEK', miles: 6824 },
      { date: '2026-09-14', flight: 'UA901', route: 'SFO-LHR', miles: -30000 },
    ]);
    expect(u.skipped).toBe(2);
    expect(JSON.stringify(u)).not.toMatch(/Chase|Hotel|purchases/i);
  });

  it('reads a table pasted one cell per line', () => {
    const d = parseStatement(DELTA_CELLS);
    expect(d.activity).toEqual([{ date: '2026-10-19', flight: 'DL1', route: 'JFK-LHR', miles: 3451 }]);
    expect(JSON.stringify(d)).not.toMatch(/American Express/i);
  });

  it('reads day-month-year dates and slash routes', () => {
    expect(parseStatement(AA).activity).toEqual([{ date: '2026-08-14', flight: 'AA169', route: 'LAX-NRT', miles: 5451 }]);
  });

  it('does not take an ordinary word for a status', () => {
    expect(parseStatement('AAdvantage\nEarn miles with the Gold card offer\nAward miles 10', 'american').status).toBe(null);
    expect(parseStatement('AAdvantage Gold member\nAward miles 10', 'american').status).toBe('Gold');
  });

  it('returns nothing for text that is not a statement', () => {
    const r = parseStatement('Dear customer, your parcel arrives on 11/02/2026.');
    expect(r.balance).toBe(null);
    expect(r.activity).toEqual([]);
  });

  it('matches statement lines to logbook flights', () => {
    const flights = [
      { date: '2026-11-02', origin: 'EWR', destination: 'SFO', flightNumber: 'UA 1549' },
      { date: '2026-10-18', origin: 'JFK', destination: 'LHR', flightNumber: '' },
    ];
    expect(isInLogbook({ date: '2026-11-02', flight: 'UA1549', route: '' }, flights)).toBe(true);
    expect(isInLogbook({ date: '2026-10-19', flight: 'DL1', route: 'JFK-LHR' }, flights)).toBe(true); // a day apart
    expect(isInLogbook({ date: '2026-10-25', flight: 'DL1', route: 'JFK-LHR' }, flights)).toBe(false);
    expect(isInLogbook({ date: '2026-11-02', flight: 'UA88', route: 'EWR-PEK' }, flights)).toBe(false);
  });

  it('maps a status to its alliance-wide tier', () => {
    expect(allianceTierOf('united', 'Premier Gold')).toEqual({ alliance: 'Star Alliance', tier: 'Gold' });
    expect(allianceTierOf('united', 'Premier Silver').tier).toBe('Silver');
    expect(allianceTierOf('delta', 'Silver Medallion').tier).toBe('Elite');
    expect(allianceTierOf('delta', 'Diamond Medallion').tier).toBe('Elite Plus');
    expect(allianceTierOf('american', 'Platinum').tier).toBe('Sapphire');
    expect(allianceTierOf('american', 'Gold').tier).toBe('Ruby');
    expect(allianceTierOf('american', 'Executive Platinum').tier).toBe('Emerald');
    expect(allianceTierOf('united', 'Member')).toEqual({ alliance: 'Star Alliance', tier: null });
  });

  it('knows the other programmes too', () => {
    expect(Object.keys(LOYALTY_PROGRAMS).length).toBeGreaterThanOrEqual(19);
    for (const program of Object.values(LOYALTY_PROGRAMS)) {
      expect(program.tiers.length).toBeGreaterThan(1);
      for (const tier of Object.keys(program.allianceTiers)) expect(program.tiers).toContain(tier);
      if (!program.alliance) expect(Object.keys(program.allianceTiers)).toEqual([]);
    }
    expect(allianceTierOf('aeroplan', '50K')).toEqual({ alliance: 'Star Alliance', tier: 'Gold' });
    expect(allianceTierOf('milesandmore', 'Frequent Traveller').tier).toBe('Silver');
    expect(allianceTierOf('flyingblue', 'Silver').tier).toBe('Elite');
    expect(allianceTierOf('ba', 'Silver').tier).toBe('Sapphire');
    expect(allianceTierOf('emirates', 'Gold')).toEqual({ alliance: null, tier: null });
  });

  it('reads statements in points and Avios', () => {
    const ba = parseStatement('The British Airways Club\nSilver member\nAvios balance: 61,200\n12 Sep 2026 BA117 LHR-JFK 3,458 Avios');
    expect(ba).toMatchObject({ program: 'ba', balance: 61200, status: 'Silver' });
    expect(ba.activity).toEqual([{ date: '2026-09-12', flight: 'BA117', route: 'LHR-JFK', miles: 3458 }]);
    const ac = parseStatement('Aeroplan\nStatus: 50K\nPoints balance 12,345');
    expect(ac).toMatchObject({ program: 'aeroplan', balance: 12345, status: '50K' });
    expect(cleanProgramRecord({ program: 'flyingblue', status: 'nonsense' }).status).toBe('Explorer');
  });

  it('has hotel programmes, which have no alliance and no flights', () => {
    expect(LOYALTY_PROGRAMS.marriott.kind).toBe('hotel');
    expect(allianceTierOf('hilton', 'Diamond')).toEqual({ alliance: null, tier: null });
    const st = parseStatement('Marriott Bonvoy\nTitanium Elite member\nPoints balance: 212,400\n03/02/2026 Stay at Courtyard Newark 4,310 points');
    expect(st).toMatchObject({ program: 'marriott', balance: 212400, status: 'Titanium Elite', activity: [] });
    expect(LOYALTY_PROGRAMS.hyatt.ownAirline.test('Hyatt Air')).toBe(false);
  });

  it('stores a bounded, fixed-shape record', () => {
    const rec = cleanProgramRecord({ program: 'united', memberNumber: ' ab-123 456 <x>', status: 'Emperor', balance: '84312.4', extra: 'x', activity: [{ date: '2026-11-02T10:00', flight: 'UA1549', route: 'EWR-SFO', miles: 2565, note: 'x' }] });
    expect(rec.memberNumber).toBe('AB123456X');
    expect(rec.status).toBe('Member');
    expect(rec.balance).toBe(84312);
    expect(rec.extra).toBeUndefined();
    expect(rec.activity).toEqual([{ date: '2026-11-02', flight: 'UA1549', route: 'EWR-SFO', miles: 2565 }]);
    expect(cleanProgramRecord({ program: 'nope' })).toBe(null);
  });
});
