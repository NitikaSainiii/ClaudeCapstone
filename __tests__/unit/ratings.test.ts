import { describe, expect, it } from 'vitest';
import { ItemNotFoundError } from '../../src/errors.js';
import {
  addRating,
  averageRating,
  findItemById,
  formatAverage,
  summarizeRatings,
} from '../../src/ratings.js';
import { buildDatabase, buildItem, buildRating } from '../fixtures/builders.js';
import { createFixedClock, FIXED_TIME } from '../fixtures/fixed-clock.js';
import type { Rating } from '../../src/types.js';

function ratingsOf(values: readonly number[], itemId = 'ITM-0001'): Rating[] {
  return values.map((value) => buildRating({ itemId, value }));
}

function display(values: readonly number[]): string {
  const summary = summarizeRatings(ratingsOf(values)).get('ITM-0001');
  return formatAverage(averageRating(summary));
}

describe('ratings', () => {
  it('TC-67: addRating appends and repeats are stored', () => {
    const clock = createFixedClock();
    const database = buildDatabase({ items: [buildItem()] });
    const frozen = JSON.stringify(database);
    const first = addRating(database, { itemId: 'ITM-0001', value: 5 }, clock);
    const second = addRating(first, { itemId: 'ITM-0001', value: 4 }, clock);
    expect(second.ratings.map((rating) => rating.value)).toEqual([5, 4]);
    expect(second.ratings[0]?.createdAt).toBe(FIXED_TIME);
    expect(JSON.stringify(database)).toBe(frozen);
    expect(database.ratings).toHaveLength(0);
    expect(first.ratings).toHaveLength(1);
  });

  it('TC-68: average display table', () => {
    expect(display([5, 4])).toBe('4.5');
    expect(display([4, 4])).toBe('4.0');
    expect(display([5, 5, 4])).toBe('4.7');
    expect(display([4, 4, 4, 5])).toBe('4.3');
    expect(display([3])).toBe('3.0');
  });

  it('TC-69: no ratings shows No ratings yet', () => {
    expect(averageRating(undefined)).toBeUndefined();
    expect(averageRating({ sum: 0, count: 0 })).toBeUndefined();
    expect(formatAverage(undefined)).toBe('No ratings yet');
    expect(summarizeRatings([]).size).toBe(0);
  });

  it('TC-70: single pass summary per item', () => {
    const ratings = [
      ...ratingsOf([5, 4], 'ITM-0001'),
      ...ratingsOf([1], 'ITM-0002'),
      ...ratingsOf([3, 3, 3], 'ITM-0003'),
    ];
    const summaries = summarizeRatings(ratings);
    expect(summaries.get('ITM-0001')).toEqual({ sum: 9, count: 2 });
    expect(summaries.get('ITM-0002')).toEqual({ sum: 1, count: 1 });
    expect(summaries.get('ITM-0003')).toEqual({ sum: 9, count: 3 });
    expect(summaries.size).toBe(3);
  });

  it('TC-71: rating an unknown item fails', () => {
    const database = buildDatabase({ items: [buildItem()] });
    expect(() => addRating(database, { itemId: 'ITM-0009', value: 5 }, createFixedClock())).toThrow(
      ItemNotFoundError,
    );
    expect(database.ratings).toHaveLength(0);
  });

  it('TC-71: findItemById matches the canonical formatted ID only', () => {
    const database = buildDatabase({ items: [buildItem({ seq: 7 })] });
    expect(findItemById(database, 'ITM-0007')?.seq).toBe(7);
    expect(findItemById(database, 'ITM-00007')).toBeUndefined();
    expect(findItemById(database, '__proto__')).toBeUndefined();
  });
});
