import { ItemNotFoundError } from './errors.js';
import { formatItemId } from './validation.js';
import type { Clock, Database, Item, Rating, ValidRating } from './types.js';

export const NO_RATINGS_TEXT = 'No ratings yet';

export interface RatingSummary {
  readonly sum: number;
  readonly count: number;
}

export function findItemById(database: Database, itemId: string): Item | undefined {
  return database.items.find((item) => formatItemId(item.seq) === itemId);
}

export function addRating(database: Database, request: ValidRating, clock: Clock): Database {
  if (findItemById(database, request.itemId) === undefined) {
    throw new ItemNotFoundError();
  }
  const rating: Rating = {
    itemId: request.itemId,
    value: request.value,
    createdAt: clock.now().toISOString(),
  };
  return { ...database, ratings: [...database.ratings, rating] };
}

export function summarizeRatings(ratings: readonly Rating[]): ReadonlyMap<string, RatingSummary> {
  const summaries = new Map<string, RatingSummary>();
  for (const rating of ratings) {
    const current = summaries.get(rating.itemId);
    summaries.set(rating.itemId, {
      sum: (current?.sum ?? 0) + rating.value,
      count: (current?.count ?? 0) + 1,
    });
  }
  return summaries;
}

export function averageRating(summary: RatingSummary | undefined): number | undefined {
  if (summary === undefined || summary.count === 0) {
    return undefined;
  }
  const tenths = Math.floor((20 * summary.sum + summary.count) / (2 * summary.count));
  return tenths / 10;
}

export function formatAverage(average: number | undefined): string {
  return average === undefined ? NO_RATINGS_TEXT : average.toFixed(1);
}
