import type { Cents } from './types.js';

export const MAX_PRICE_CENTS = 100000;

const PRICE_PATTERN = /^([0-9]{1,4})(?:\.([0-9]{1,2}))?$/;

export function parsePriceToCents(text: string): Cents | undefined {
  const match = PRICE_PATTERN.exec(text);
  if (match === null) {
    return undefined;
  }
  const dollars = Number(match[1]);
  const fraction = Number((match[2] ?? '').padEnd(2, '0'));
  const cents = dollars * 100 + fraction;
  return cents <= MAX_PRICE_CENTS ? cents : undefined;
}

export function formatCents(cents: Cents): string {
  const dollars = Math.floor(cents / 100);
  const remainder = cents % 100;
  return `$${dollars}.${String(remainder).padStart(2, '0')}`;
}
