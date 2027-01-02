import { describe, it, expect } from 'vitest';
import { throttleProgress } from '../throttleProgress';

describe('throttleProgress', () => {
  it('thins out the per-email updates but keeps phase changes and the last one', () => {
    let clock = 0;
    const seen = [];
    const report = throttleProgress((u) => seen.push(u), 150, () => clock);
    report({ phase: 'searching', currentQuery: 1 });
    report({ phase: 'searching', currentQuery: 2 });
    for (let i = 0; i <= 1000; i++) { clock += 10; report({ phase: 'processing', currentEmail: i, totalEmails: 1000 }); }
    expect(seen.filter(u => u.phase === 'searching')).toHaveLength(2);
    const reading = seen.filter(u => u.phase === 'processing');
    expect(reading.length).toBeGreaterThan(50);
    expect(reading.length).toBeLessThan(80);
    expect(reading[reading.length - 1].currentEmail).toBe(1000);
  });
});
