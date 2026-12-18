import { CorruptDataError } from './errors.js';
import { MAX_PRICE_CENTS } from './money.js';
import type { Database, Item, Order, Rating } from './types.js';
import {
  QUANTITY_MAX,
  QUANTITY_MIN,
  RATING_MAX,
  RATING_MIN,
  STOCK_MAX,
  foldName,
  formatItemId,
  isItemId,
  isOrderId,
  validateCategory,
  validateDescription,
  validateName,
} from './validation.js';

type RawRecord = Readonly<Record<string, unknown>>;

const ISO_TIMESTAMP = /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]{8,12}Z$/;
const ORDER_NUMBER_OFFSET = 'ORD-'.length;

function fail(cause?: unknown): never {
  throw new CorruptDataError(cause);
}

function asRecord(value: unknown): RawRecord {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return fail();
  }
  return value as RawRecord;
}

function asArray(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? (value as readonly unknown[]) : fail();
}

function field(record: RawRecord, key: string): unknown {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}

function asInteger(value: unknown, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) {
    return fail();
  }
  return value;
}

function asTimestamp(value: unknown): string {
  if (typeof value !== 'string' || !ISO_TIMESTAMP.test(value) || Number.isNaN(Date.parse(value))) {
    return fail();
  }
  return value;
}

function asCanonicalText(raw: unknown, validate: (value: unknown) => string | undefined): string {
  let validated: string | undefined;
  try {
    validated = validate(raw);
  } catch (error) {
    return fail(error);
  }
  return validated !== undefined && validated === raw ? validated : fail();
}

function optionalDescription(record: RawRecord): { readonly description?: string } {
  const raw = field(record, 'description');
  if (raw === undefined) {
    return {};
  }
  return { description: asCanonicalText(raw, validateDescription) };
}

function parseItem(raw: unknown): Item {
  const record = asRecord(raw);
  return {
    seq: asInteger(field(record, 'seq'), 1, Number.MAX_SAFE_INTEGER),
    name: asCanonicalText(field(record, 'name'), validateName),
    category: asCanonicalText(field(record, 'category'), validateCategory),
    priceCents: asInteger(field(record, 'priceCents'), 0, MAX_PRICE_CENTS),
    stock: asInteger(field(record, 'stock'), 0, STOCK_MAX),
    ...optionalDescription(record),
    createdAt: asTimestamp(field(record, 'createdAt')),
  };
}

function parseOrder(raw: unknown): Order {
  const record = asRecord(raw);
  const id = field(record, 'id');
  const itemId = field(record, 'itemId');
  if (typeof id !== 'string' || !isOrderId(id) || typeof itemId !== 'string' || !isItemId(itemId)) {
    return fail();
  }
  const quantity = asInteger(field(record, 'quantity'), QUANTITY_MIN, QUANTITY_MAX);
  const unitPriceCents = asInteger(field(record, 'unitPriceCents'), 0, MAX_PRICE_CENTS);
  const totalCents = asInteger(field(record, 'totalCents'), 0, MAX_PRICE_CENTS * QUANTITY_MAX);
  if (totalCents !== unitPriceCents * quantity) {
    return fail();
  }
  return {
    id,
    itemId,
    itemName: asCanonicalText(field(record, 'itemName'), validateName),
    ...optionalDescription(record),
    quantity,
    unitPriceCents,
    totalCents,
    createdAt: asTimestamp(field(record, 'createdAt')),
  };
}

function parseRating(raw: unknown): Rating {
  const record = asRecord(raw);
  const itemId = field(record, 'itemId');
  if (typeof itemId !== 'string' || !isItemId(itemId)) {
    return fail();
  }
  return {
    itemId,
    value: asInteger(field(record, 'value'), RATING_MIN, RATING_MAX),
    createdAt: asTimestamp(field(record, 'createdAt')),
  };
}

function checkItems(items: readonly Item[], nextItemSeq: number): void {
  const seqs = new Set<number>();
  const names = new Set<string>();
  for (const item of items) {
    const folded = foldName(item.name);
    if (seqs.has(item.seq) || names.has(folded) || item.seq >= nextItemSeq) {
      fail();
    }
    seqs.add(item.seq);
    names.add(folded);
  }
}

function checkOrders(orders: readonly Order[], nextOrderSeq: number): void {
  const ids = new Set<string>();
  for (const order of orders) {
    if (ids.has(order.id) || Number(order.id.slice(ORDER_NUMBER_OFFSET)) >= nextOrderSeq) {
      fail();
    }
    ids.add(order.id);
  }
}

function checkRatings(ratings: readonly Rating[], items: readonly Item[]): void {
  const itemIds = new Set(items.map((item) => formatItemId(item.seq)));
  for (const rating of ratings) {
    if (!itemIds.has(rating.itemId)) {
      fail();
    }
  }
}

export function emptyDatabase(nextOrderSeq = 1): Database {
  return { version: 1, nextItemSeq: 1, nextOrderSeq, items: [], orders: [], ratings: [] };
}

export function parseDatabase(input: unknown): Database {
  const record = asRecord(input);
  if (field(record, 'version') !== 1) {
    return fail();
  }
  const nextItemSeq = asInteger(field(record, 'nextItemSeq'), 1, Number.MAX_SAFE_INTEGER);
  const nextOrderSeq = asInteger(field(record, 'nextOrderSeq'), 1, Number.MAX_SAFE_INTEGER);
  const items = asArray(field(record, 'items')).map(parseItem);
  const orders = asArray(field(record, 'orders')).map(parseOrder);
  const ratings = asArray(field(record, 'ratings')).map(parseRating);
  checkItems(items, nextItemSeq);
  checkOrders(orders, nextOrderSeq);
  checkRatings(ratings, items);
  return { version: 1, nextItemSeq, nextOrderSeq, items, orders, ratings };
}

export function parseDatabaseText(text: string): Database {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return fail(error);
  }
  return parseDatabase(parsed);
}

export function serialiseDatabase(database: Database): string {
  return `${JSON.stringify(database, null, 2)}\n`;
}
