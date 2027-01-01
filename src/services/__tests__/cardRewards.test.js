import { describe, it, expect } from 'vitest';
import { CARD_PROGRAMS, cleanCardRecord } from '../cardRewards';
import { LOYALTY_PROGRAMS } from '../loyaltyStatement';

describe('card reward programmes', () => {
  it('names only airline programmes that exist as transfer partners', () => {
    for (const program of Object.values(CARD_PROGRAMS)) {
      expect(program.partners.length).toBeGreaterThan(0);
      for (const id of program.partners) expect(LOYALTY_PROGRAMS[id]).toBeTruthy();
    }
  });
  it('stores a fixed-shape record and can never hold a card number', () => {
    const rec = cleanCardRecord({ program: 'chase', cardName: 'Sapphire 4111 1111 1111 1111 Preferred', balance: '120000.6', cvv: '123', number: '4111111111111111' });
    expect(Object.keys(rec).sort()).toEqual(['balance', 'cardName', 'program', 'updatedAt']);
    expect(rec.cardName).toBe('Sapphire Preferred');
    expect(rec.balance).toBe(120001);
    expect(JSON.stringify(rec)).not.toMatch(/4111|123"/);
    expect(cleanCardRecord({ program: 'nope' })).toBe(null);
    expect(cleanCardRecord({ program: 'amex', balance: '' }).balance).toBe(null);
  });
});
