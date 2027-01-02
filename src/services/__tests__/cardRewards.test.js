import { describe, it, expect } from 'vitest';
import { CARD_PROGRAMS, cleanCardRecord, cardProgramsFor, cobrandFor, listedFee, feeOf, nextRenewal } from '../cardRewards';
import { LOYALTY_PROGRAMS } from '../loyaltyStatement';

describe('card reward programmes', () => {
  it('names only airline programmes that exist as transfer partners', () => {
    for (const program of Object.values(CARD_PROGRAMS)) {
      if (program.earnsInto) expect(LOYALTY_PROGRAMS[program.earnsInto]).toBeTruthy();
      else if (!program.generic) expect(program.partners.length).toBeGreaterThan(0);
      for (const id of program.partners) expect(LOYALTY_PROGRAMS[id]).toBeTruthy();
    }
  });
  it('lists the card programmes that transfer to an airline programme', () => {
    expect(cardProgramsFor('united').map(c => c.id)).toEqual(['chase', 'bilt']);
    expect(cardProgramsFor('flyingblue').length).toBeGreaterThan(3);
    expect(cardProgramsFor('milesandmore')).toEqual([]);
  });
  it('stores a fixed-shape record and can never hold a card number', () => {
    const rec = cleanCardRecord({ program: 'chase', cardName: 'Sapphire 4111 1111 1111 1111 Preferred', balance: '120000.6', cvv: '123', number: '4111111111111111' });
    expect(Object.keys(rec).sort()).toEqual(['annualFee', 'balance', 'cardName', 'id', 'last4', 'openedOn', 'program', 'updatedAt']);
    expect(rec.cardName).toBe('Sapphire Preferred');
    expect(rec.balance).toBe(120001);
    expect(JSON.stringify({ ...rec, id: '' })).not.toMatch(/4111|123"/);
    expect(cleanCardRecord({ program: 'nope' })).toBe(null);
    expect(cleanCardRecord({ program: 'amex', balance: '' }).balance).toBe(null);
  });
  it('keeps at most the last four digits, and an id of its own per card', () => {
    expect(cleanCardRecord({ program: 'capitalone', last4: '1234' }).last4).toBe('1234');
    for (const bad of ['4111111111111111', '12345', '123', '12a4', 1.5]) expect(cleanCardRecord({ program: 'capitalone', last4: bad }).last4).toBe('');
    const a = cleanCardRecord({ program: 'capitalone' });
    const b = cleanCardRecord({ program: 'capitalone' });
    expect(a.id).toMatch(/^[a-z0-9]{6,16}$/);
    expect(a.id).not.toBe(b.id);
    expect(cleanCardRecord(a).id).toBe(a.id);
  });
  it('has airline co-branded cards, which carry no balance of their own', () => {
    expect(cobrandFor('united').id).toBe('cb_united');
    expect(cobrandFor('krisflyer')).toBe(null);
    expect(listedFee('cb_delta', 'Delta SkyMiles Reserve')).toBe(650);
    const rec = cleanCardRecord({ program: 'cb_united', cardName: 'United Quest Card', balance: 5000 });
    expect(rec.balance).toBe(null);
    expect(feeOf(rec)).toBe(350);
    expect(cardProgramsFor('united').map(c => c.id)).toEqual(['chase', 'bilt']);
    expect(cardProgramsFor('hyatt').map(c => c.id)).toEqual(['chase', 'bilt']);
    expect(cobrandFor('hilton').id).toBe('cb_hilton');
    expect(listedFee('cb_marriott', 'Marriott Bonvoy Brilliant')).toBe(650);
  });
  it('finds the fee of a card whose name was typed by hand', () => {
    expect(listedFee('citi', 'Strata Premier')).toBe(95);
    for (const typed of ['Citi Strata Premier', 'citi strata premier card', 'STRATA PREMIER', 'Strata Premier Card']) {
      const rec = cleanCardRecord({ program: 'citi', cardName: typed });
      expect(rec.cardName).toBe('Strata Premier');
      expect(feeOf(rec)).toBe(95);
    }
    expect(feeOf(cleanCardRecord({ program: 'amex', cardName: 'Amex Gold' }))).toBe(325);
    expect(cleanCardRecord({ program: 'capitalone', cardName: 'Venture' }).cardName).toBe('Venture Rewards');
    expect(feeOf(cleanCardRecord({ program: 'capitalone', cardName: 'Capital One Venture Rewards Credit Card' }))).toBe(95);
    expect(feeOf(cleanCardRecord({ program: 'capitalone', cardName: 'Venture X' }))).toBe(395);
    // every listed card carries a yearly cost
    for (const program of Object.values(CARD_PROGRAMS)) for (const card of program.products) expect(Number.isInteger(card.fee) && card.fee >= 0).toBe(true);
    expect(feeOf(cleanCardRecord({ program: 'citi', cardName: 'Some Other Card' }))).toBe(null);
  });
  it('knows the listed fee and lets the user correct it', () => {
    for (const program of Object.values(CARD_PROGRAMS)) if (!program.generic) expect(program.products.length).toBeGreaterThan(0);
    expect(cleanCardRecord({ program: 'other', cardName: 'Credit Union Travel 4111111111111111', annualFee: 49, balance: 300 })).toMatchObject({ program: 'other', cardName: 'Credit Union Travel', annualFee: 49, balance: 300 });
    expect(listedFee('chase', 'Sapphire Preferred')).toBe(95);
    expect(listedFee('chase', 'Something Else')).toBe(null);
    expect(feeOf(cleanCardRecord({ program: 'amex', cardName: 'Platinum Card' }))).toBe(895);
    expect(feeOf(cleanCardRecord({ program: 'amex', cardName: 'Platinum Card', annualFee: '695' }))).toBe(695);
    expect(feeOf(cleanCardRecord({ program: 'bilt', cardName: 'Bilt Blue' }))).toBe(0);
    expect(cleanCardRecord({ program: 'chase', openedOn: '2025-02-30' }).openedOn).toBe('');
    expect(cleanCardRecord({ program: 'chase', openedOn: '4111111111111111' }).openedOn).toBe('');
  });
  it('counts the days to the next anniversary of the opening day', () => {
    const today = new Date(2027, 0, 1);
    expect(nextRenewal('2024-02-13', today)).toEqual({ date: '2027-02-13', days: 43 });
    expect(nextRenewal('2020-01-01', today)).toEqual({ date: '2027-01-01', days: 0 });
    expect(nextRenewal('2026-12-31', today)).toEqual({ date: '2027-12-31', days: 364 });
    expect(nextRenewal('2027-01-01', today)).toEqual({ date: '2028-01-01', days: 365 });
    expect(nextRenewal('2024-02-29', today)).toEqual({ date: '2027-02-28', days: 58 });
    expect(nextRenewal('2024-02-29', new Date(2028, 0, 1)).date).toBe('2028-02-29');
    expect(nextRenewal('', today)).toBe(null);
  });
});
