import { describe, expect, it } from 'vitest';
import { InsufficientStockError, ItemNotFoundError } from '../../src/errors.js';
import { placeOrder } from '../../src/orders.js';
import { buildDatabase, buildItem } from '../fixtures/builders.js';
import { createFixedClock, FIXED_TIME } from '../fixtures/fixed-clock.js';
import type { Database } from '../../src/types.js';

const clock = createFixedClock();

function withItem(overrides: Parameters<typeof buildItem>[0] = {}, nextOrderSeq = 1): Database {
  return buildDatabase({ items: [buildItem(overrides)], nextOrderSeq });
}

describe('orders', () => {
  it('TC-84: order reduces stock and stores total', () => {
    const database = withItem({ stock: 5, priceCents: 1250 });
    const result = placeOrder(database, { itemId: 'ITM-0001', quantity: 2 }, clock);
    expect(result.database.items[0]?.stock).toBe(3);
    expect(result.order.totalCents).toBe(2500);
    expect(result.order.unitPriceCents).toBe(1250);
    expect(result.order.id).toBe('ORD-0001');
    expect(result.order.createdAt).toBe(FIXED_TIME);
    expect(result.database.nextOrderSeq).toBe(2);
    expect(result.database.orders).toEqual([result.order]);
    expect(database.items[0]?.stock).toBe(5);
    expect(database.orders).toHaveLength(0);
  });

  it('TC-85: total at the maximum', () => {
    const database = withItem({ stock: 20, priceCents: 100000 });
    const result = placeOrder(database, { itemId: 'ITM-0001', quantity: 20 }, clock);
    expect(result.order.totalCents).toBe(2000000);
  });

  it('TC-86: quantity above stock rejected', () => {
    const database = withItem({ stock: 3 });
    const frozen = JSON.stringify(database);
    expect(() => placeOrder(database, { itemId: 'ITM-0001', quantity: 4 }, clock)).toThrow(
      InsufficientStockError,
    );
    expect(JSON.stringify(database)).toBe(frozen);
  });

  it('TC-87: stock 0 rejected', () => {
    const database = withItem({ stock: 0 });
    expect(() => placeOrder(database, { itemId: 'ITM-0001', quantity: 1 }, clock)).toThrow(
      InsufficientStockError,
    );
    expect(database.orders).toHaveLength(0);
  });

  it('TC-88: exactly the stock is accepted', () => {
    const result = placeOrder(withItem({ stock: 3 }), { itemId: 'ITM-0001', quantity: 3 }, clock);
    expect(result.database.items[0]?.stock).toBe(0);
  });

  it('TC-89: unknown item rejected', () => {
    expect(() => placeOrder(withItem(), { itemId: 'ITM-0009', quantity: 1 }, clock)).toThrow(
      ItemNotFoundError,
    );
  });

  it('TC-90: order IDs sequential and not reused', () => {
    const database = withItem({ stock: 5 }, 7);
    const first = placeOrder(database, { itemId: 'ITM-0001', quantity: 1 }, clock);
    const second = placeOrder(first.database, { itemId: 'ITM-0001', quantity: 1 }, clock);
    expect(first.order.id).toBe('ORD-0007');
    expect(second.order.id).toBe('ORD-0008');
    expect(second.database.nextOrderSeq).toBe(9);
    const empty = withItem({ stock: 0 }, 7);
    expect(() => placeOrder(empty, { itemId: 'ITM-0001', quantity: 1 }, clock)).toThrow();
    expect(empty.nextOrderSeq).toBe(7);
  });

  it('TC-91: order keeps name and description snapshot', () => {
    const described = withItem({ description: 'Big leaves' });
    const withText = placeOrder(described, { itemId: 'ITM-0001', quantity: 1 }, clock).order;
    expect(withText.itemName).toBe('Monstera');
    expect(withText.description).toBe('Big leaves');
    const plain = placeOrder(withItem(), { itemId: 'ITM-0001', quantity: 1 }, clock).order;
    expect(plain.itemName).toBe('Monstera');
    expect(Object.hasOwn(plain, 'description')).toBe(false);
  });

  it('TC-92: stock never goes below zero', () => {
    let database = withItem({ stock: 3 });
    let succeeded = 0;
    let rejected = 0;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        database = placeOrder(database, { itemId: 'ITM-0001', quantity: 1 }, clock).database;
        succeeded += 1;
      } catch (error) {
        expect(error).toBeInstanceOf(InsufficientStockError);
        rejected += 1;
      }
    }
    expect(succeeded).toBe(3);
    expect(rejected).toBe(2);
    expect(database.items[0]?.stock).toBe(0);
  });
});
