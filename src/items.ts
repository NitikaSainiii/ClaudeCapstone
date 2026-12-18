import { DuplicateNameError } from './errors.js';
import { averageRating, summarizeRatings } from './ratings.js';
import { foldName, formatItemId } from './validation.js';
import type { Clock, Database, Item, SearchResult, ValidItem } from './types.js';

export interface AddItemResult {
  readonly database: Database;
  readonly item: Item;
}

export function addItem(database: Database, valid: ValidItem, clock: Clock): AddItemResult {
  const folded = foldName(valid.name);
  if (database.items.some((existing) => foldName(existing.name) === folded)) {
    throw new DuplicateNameError();
  }
  const base = {
    seq: database.nextItemSeq,
    name: valid.name,
    category: valid.category,
    priceCents: valid.priceCents,
    stock: valid.stock,
    createdAt: clock.now().toISOString(),
  };
  const item: Item =
    valid.description === undefined ? base : { ...base, description: valid.description };
  return {
    database: {
      ...database,
      nextItemSeq: database.nextItemSeq + 1,
      items: [...database.items, item],
    },
    item,
  };
}

export function listItems(database: Database): readonly Item[] {
  return [...database.items].sort((left, right) => right.seq - left.seq);
}

function compareResults(left: SearchResult, right: SearchResult): number {
  const leftName = foldName(left.name);
  const rightName = foldName(right.name);
  if (leftName < rightName) {
    return -1;
  }
  if (leftName > rightName) {
    return 1;
  }
  return left.seq - right.seq;
}

function matches(item: Item, term: string): boolean {
  return foldName(item.name).includes(term) || foldName(item.category).includes(term);
}

export function searchItems(database: Database, query: string): readonly SearchResult[] {
  const term = foldName(query);
  const summaries = summarizeRatings(database.ratings);
  const results: SearchResult[] = [];
  for (const item of database.items) {
    if (item.stock > 0 && (term === '' || matches(item, term))) {
      const average = averageRating(summaries.get(formatItemId(item.seq)));
      results.push(average === undefined ? item : { ...item, averageRating: average });
    }
  }
  return results.sort(compareResults);
}
