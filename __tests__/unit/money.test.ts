import { describe, expect, it } from 'vitest';
import { formatCents, parsePriceToCents } from '../../src/money.js';

describe('money', () => {
  it('TC-11: parsePriceToCents accepts valid prices', () => {
    expect(parsePriceToCents('0')).toBe(0);
    expect(parsePriceToCents('0.00')).toBe(0);
    expect(parsePriceToCents('5.10')).toBe(510);
    expect(parsePriceToCents('5.1')).toBe(510);
    expect(parsePriceToCents('1000')).toBe(100000);
    expect(parsePriceToCents('1000.00')).toBe(100000);
    expect(parsePriceToCents('12.5')).toBe(1250);
    expect(parsePriceToCents('0.07')).toBe(7);
  });

  it('TC-12: parsePriceToCents rejects invalid prices', () => {
    const invalid = [
      '1000.01',
      '-1',
      '1e2',
      '1,000',
      '$5',
      '5.123',
      '5.',
      '.5',
      'abc',
      '',
      '01000.00',
      ' 5',
      '5 ',
      '9999.99',
      '5\n',
    ];
    for (const text of invalid) {
      expect(parsePriceToCents(text), JSON.stringify(text)).toBeUndefined();
    }
  });

  it('TC-13: formatCents gives dollars and 2 decimals', () => {
    expect(formatCents(0)).toBe('$0.00');
    expect(formatCents(1250)).toBe('$12.50');
    expect(formatCents(100000)).toBe('$1000.00');
    expect(formatCents(2000000)).toBe('$20000.00');
  });

  it('TC-14: formatCents handles small amounts', () => {
    expect(formatCents(1)).toBe('$0.01');
    expect(formatCents(10)).toBe('$0.10');
    expect(formatCents(99)).toBe('$0.99');
    expect(formatCents(105)).toBe('$1.05');
  });
});
