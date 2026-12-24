import { FIXED_TIME } from './fixed-clock.js';
import type { Database, Item, Logger, LogEvent, Order, Rating } from '../../src/types.js';

export function buildItem(overrides: Partial<Item> = {}): Item {
  return {
    seq: 1,
    name: 'Monstera',
    category: 'Indoor',
    priceCents: 1250,
    stock: 5,
    createdAt: FIXED_TIME,
    ...overrides,
  };
}

export function buildOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'ORD-0001',
    itemId: 'ITM-0001',
    itemName: 'Monstera',
    quantity: 2,
    unitPriceCents: 1250,
    totalCents: 2500,
    createdAt: FIXED_TIME,
    ...overrides,
  };
}

export function buildRating(overrides: Partial<Rating> = {}): Rating {
  return {
    itemId: 'ITM-0001',
    value: 5,
    createdAt: FIXED_TIME,
    ...overrides,
  };
}

function orderNumber(order: Order): number {
  return Number(order.id.slice('ORD-'.length));
}

export function buildDatabase(overrides: Partial<Database> = {}): Database {
  const items = overrides.items ?? [];
  const orders = overrides.orders ?? [];
  return {
    version: 1,
    nextItemSeq: Math.max(0, ...items.map((item) => item.seq)) + 1,
    nextOrderSeq: Math.max(0, ...orders.map(orderNumber)) + 1,
    items,
    orders,
    ratings: [],
    ...overrides,
  };
}

export interface RecordingLogger extends Logger {
  readonly events: LogEvent[];
}

export function createRecordingLogger(): RecordingLogger {
  const events: LogEvent[] = [];
  return {
    events,
    log: (event) => {
      events.push(event);
    },
  };
}
