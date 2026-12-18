import { describe, expect, it } from 'vitest';
import { DuplicateNameError, ValidationError } from '../../src/errors.js';
import { addItem, listItems, searchItems } from '../../src/items.js';
import { addRating } from '../../src/ratings.js';
import { validateNewItem } from '../../src/validation.js';
import { buildDatabase, buildItem } from '../fixtures/builders.js';
import { createFixedClock, FIXED_TIME } from '../fixtures/fixed-clock.js';
import type { Database, ValidItem } from '../../src/types.js';

const clock = createFixedClock();

function valid(name: string, overrides: Partial<ValidItem> = {}): ValidItem {
  return { name, category: 'Indoor', priceCents: 1250, stock: 5, ...overrides };
}

function addAll(names: readonly string[]): Database {
  let database = buildDatabase();
  for (const name of names) {
    database = addItem(database, valid(name), clock).database;
  }
  return database;
}

describe('items', () => {
  it('TC-72: addItem stores a valid item', () => {
    const database = buildDatabase();
    const frozen = JSON.stringify(database);
    const result = addItem(database, valid('Monstera'), clock);
    expect(result.item).toEqual({
      seq: 1,
      name: 'Monstera',
      category: 'Indoor',
      priceCents: 1250,
      stock: 5,
      createdAt: FIXED_TIME,
    });
    expect(Object.hasOwn(result.item, 'description')).toBe(false);
    expect(result.database.items).toEqual([result.item]);
    expect(result.database.nextItemSeq).toBe(2);
    expect(JSON.stringify(database)).toBe(frozen);
    const described = addItem(result.database, valid('Fern', { description: 'Soft' }), clock);
    expect(described.item.description).toBe('Soft');
  });

  it('TC-73: invalid input changes nothing', () => {
    const database = addAll(['Monstera']);
    const frozen = JSON.stringify(database);
    const good = { name: 'Fern', category: 'Indoor', price: '5.00', stock: 1 };
    const invalid = [
      { ...good, name: '' },
      { ...good, name: 'x'.repeat(81) },
      { ...good, category: 'c'.repeat(41) },
      { ...good, price: '1000.01' },
      { ...good, stock: 2.5 },
      { ...good, description: 'd'.repeat(501) },
    ];
    for (const input of invalid) {
      expect(() => addItem(database, validateNewItem(input), clock)).toThrow(ValidationError);
    }
    expect(JSON.stringify(database)).toBe(frozen);
  });

  it('TC-74: zero price and zero stock accepted', () => {
    const result = addItem(buildDatabase(), valid('Seedling', { priceCents: 0, stock: 0 }), clock);
    expect(result.item.priceCents).toBe(0);
    expect(result.item.stock).toBe(0);
    expect(result.database.items).toHaveLength(1);
  });

  it('TC-75: duplicate name rejected', () => {
    const database = addAll(['Monstera', 'Café']);
    for (const name of ['Monstera', ' monstera ', 'MONSTERA', 'Café']) {
      expect(() => addItem(database, valid(name), clock)).toThrow(DuplicateNameError);
    }
    expect(database.items).toHaveLength(2);
  });

  it('TC-76: prototype-like names are ordinary', () => {
    const names = ['__proto__', 'constructor', 'toString'];
    const database = addAll(names);
    expect(database.items.map((item) => item.name)).toEqual(names);
    for (const name of names) {
      expect(() => addItem(database, valid(name), clock)).toThrow(DuplicateNameError);
    }
  });

  it('TC-77: list is newest first', () => {
    const database = addAll(['A', 'B', 'C']);
    const withEmpty = addItem(database, valid('Gone', { stock: 0 }), clock).database;
    expect(listItems(database).map((item) => item.name)).toEqual(['C', 'B', 'A']);
    expect(listItems(withEmpty).map((item) => item.name)).toEqual(['Gone', 'C', 'B', 'A']);
    expect(listItems(buildDatabase())).toEqual([]);
    expect(database.items.map((item) => item.name)).toEqual(['A', 'B', 'C']);
  });

  it('TC-78: search matches name or category', () => {
    const database = buildDatabase({
      items: [
        buildItem({ seq: 1, name: 'Monstera', category: 'Indoor' }),
        buildItem({ seq: 2, name: 'Cactus', category: 'Desert' }),
      ],
    });
    expect(searchItems(database, 'mon').map((item) => item.name)).toEqual(['Monstera']);
    expect(searchItems(database, 'DESERT').map((item) => item.name)).toEqual(['Cactus']);
    expect(searchItems(database, '  cact ').map((item) => item.name)).toEqual(['Cactus']);
  });

  it('TC-79: stock 0 hidden from search', () => {
    const database = buildDatabase({
      items: [
        buildItem({ seq: 1, name: 'Monstera', stock: 0 }),
        buildItem({ seq: 2, name: 'Cactus', stock: 2 }),
      ],
    });
    expect(searchItems(database, 'mon')).toEqual([]);
    expect(searchItems(database, '').map((item) => item.name)).toEqual(['Cactus']);
  });

  it('TC-80: results sorted by folded name', () => {
    const database = buildDatabase({
      items: [
        buildItem({ seq: 1, name: 'banana', category: 'x' }),
        buildItem({ seq: 2, name: 'Apple', category: 'x' }),
        buildItem({ seq: 3, name: 'Éclair', category: 'x' }),
        buildItem({ seq: 4, name: 'Cherry', category: 'x' }),
        buildItem({ seq: 5, name: 'APPLE', category: 'x' }),
      ],
    });
    const names = searchItems(database, '').map((item) => `${item.seq}:${item.name}`);
    expect(names).toEqual(['2:Apple', '5:APPLE', '1:banana', '4:Cherry', '3:Éclair']);
  });

  it('TC-81: no match returns an empty list', () => {
    expect(searchItems(addAll(['Monstera']), 'zzz')).toEqual([]);
  });

  it('TC-82: result carries all fields', () => {
    let database = buildDatabase({ items: [buildItem()] });
    database = addRating(database, { itemId: 'ITM-0001', value: 5 }, clock);
    database = addRating(database, { itemId: 'ITM-0001', value: 4 }, clock);
    const [row] = searchItems(database, 'mon');
    expect(row?.name).toBe('Monstera');
    expect(row?.category).toBe('Indoor');
    expect(row?.priceCents).toBe(1250);
    expect(row?.stock).toBe(5);
    expect(row?.description).toBeUndefined();
    expect(row?.averageRating).toBe(4.5);
    const unrated = searchItems(buildDatabase({ items: [buildItem()] }), 'mon');
    expect(unrated[0]?.averageRating).toBeUndefined();
  });

  it('TC-83: correct at 1,000 items', () => {
    const names = Array.from({ length: 1000 }, (_unused, index) => `Plant ${index}`);
    const database = addAll(names);
    expect(database.items).toHaveLength(1000);
    expect(listItems(database)[0]?.name).toBe('Plant 999');
    expect(searchItems(database, 'plant 99')).toHaveLength(11);
    expect(searchItems(database, '')).toHaveLength(1000);
    expect(() => addItem(database, valid('PLANT 500'), clock)).toThrow(DuplicateNameError);
  });
});
