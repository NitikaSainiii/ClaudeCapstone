import { describe, expect, it } from 'vitest';
import {
  emptyDatabase,
  parseDatabase,
  parseDatabaseText,
  serialiseDatabase,
} from '../../src/database-parse.js';
import { CorruptDataError } from '../../src/errors.js';
import type { Database } from '../../src/types.js';
import { buildDatabase, buildItem, buildOrder, buildRating } from '../fixtures/builders.js';

function sampleDatabase(): Database {
  return buildDatabase({
    items: [
      buildItem({ seq: 1, name: 'Monstera', description: 'Large leaves' }),
      buildItem({ seq: 2, name: 'Cactus', category: 'Desert', stock: 0 }),
    ],
    orders: [
      buildOrder({ id: 'ORD-0001', description: 'Large leaves' }),
      buildOrder({ id: 'ORD-0002', itemId: 'ITM-0002', itemName: 'Cactus' }),
    ],
    ratings: [buildRating({ value: 5 }), buildRating({ value: 4 })],
  });
}

function mutated(change: (copy: Record<string, unknown>) => void): unknown {
  const copy = JSON.parse(serialiseDatabase(sampleDatabase())) as Record<string, unknown>;
  change(copy);
  return copy;
}

function firstOf(copy: Record<string, unknown>, key: string): Record<string, unknown> {
  return (copy[key] as Record<string, unknown>[])[0] as Record<string, unknown>;
}

describe('database parser', () => {
  it('TC-44: valid file parses', () => {
    const database = sampleDatabase();
    const parsed = parseDatabaseText(JSON.stringify(database));
    expect(parsed).toEqual(database);
    expect(parsed.items[1]?.description).toBeUndefined();
    expect(parsed.orders[0]?.description).toBe('Large leaves');
  });

  it('TC-44: an empty database parses', () => {
    expect(parseDatabase(emptyDatabase())).toEqual(emptyDatabase());
    expect(emptyDatabase(4).nextOrderSeq).toBe(4);
  });

  it('TC-45: bad JSON, shape or version is corrupt', () => {
    const texts = [
      '',
      '{not json',
      'null',
      '[]',
      '"text"',
      '42',
      '{}',
      JSON.stringify({ ...sampleDatabase(), version: 2 }),
      JSON.stringify({ ...sampleDatabase(), items: {} }),
      JSON.stringify({ ...sampleDatabase(), orders: 'x' }),
      JSON.stringify({ ...sampleDatabase(), ratings: null }),
      JSON.stringify({ ...sampleDatabase(), nextItemSeq: 1.5 }),
      JSON.stringify({ ...sampleDatabase(), nextOrderSeq: '3' }),
      JSON.stringify({ ...sampleDatabase(), items: [null] }),
      JSON.stringify({ ...sampleDatabase(), items: [[]] }),
    ];
    for (const text of texts) {
      expect(() => parseDatabaseText(text), text).toThrow(CorruptDataError);
    }
  });

  it('TC-45: an inherited version field does not count', () => {
    const inherited = Object.create({ version: 1 }) as object;
    expect(() => parseDatabase(inherited)).toThrow(CorruptDataError);
  });

  it('TC-46: invalid records are corrupt', () => {
    const changes: Record<string, (copy: Record<string, unknown>) => void> = {
      'bad item seq': (copy) => {
        firstOf(copy, 'items')['seq'] = 0;
      },
      'duplicate item seq': (copy) => {
        (copy['items'] as Record<string, unknown>[])[1]!['seq'] = 1;
      },
      'control character in a name': (copy) => {
        firstOf(copy, 'items')['name'] = 'Mon\u0000stera';
      },
      'untrimmed name': (copy) => {
        firstOf(copy, 'items')['name'] = ' Monstera';
      },
      'name too long': (copy) => {
        firstOf(copy, 'items')['name'] = 'a'.repeat(81);
      },
      'non-text name': (copy) => {
        firstOf(copy, 'items')['name'] = 7;
      },
      'bad category': (copy) => {
        firstOf(copy, 'items')['category'] = '';
      },
      'duplicate folded name': (copy) => {
        (copy['items'] as Record<string, unknown>[])[1]!['name'] = ' MONSTERA ';
      },
      'price out of range': (copy) => {
        firstOf(copy, 'items')['priceCents'] = 100001;
      },
      'negative price': (copy) => {
        firstOf(copy, 'items')['priceCents'] = -1;
      },
      'fractional price': (copy) => {
        firstOf(copy, 'items')['priceCents'] = 10.5;
      },
      'stock out of range': (copy) => {
        firstOf(copy, 'items')['stock'] = 10001;
      },
      'blank description': (copy) => {
        firstOf(copy, 'items')['description'] = '   ';
      },
      'bad timestamp': (copy) => {
        firstOf(copy, 'items')['createdAt'] = 'yesterday';
      },
      'impossible timestamp': (copy) => {
        firstOf(copy, 'items')['createdAt'] = '2026-99-99T00:00:00.000Z';
      },
      'numeric timestamp': (copy) => {
        firstOf(copy, 'items')['createdAt'] = 5;
      },
      'item counter not above used seq': (copy) => {
        copy['nextItemSeq'] = 2;
      },
      'bad order ID': (copy) => {
        firstOf(copy, 'orders')['id'] = 'ORD-1';
      },
      'numeric order ID': (copy) => {
        firstOf(copy, 'orders')['id'] = 1;
      },
      'duplicate order ID': (copy) => {
        (copy['orders'] as Record<string, unknown>[])[1]!['id'] = 'ORD-0001';
      },
      'bad order item ID': (copy) => {
        firstOf(copy, 'orders')['itemId'] = '../x';
      },
      'order quantity out of range': (copy) => {
        firstOf(copy, 'orders')['quantity'] = 21;
      },
      'order total mismatch': (copy) => {
        firstOf(copy, 'orders')['totalCents'] = 1;
      },
      'order counter not above used ID': (copy) => {
        copy['nextOrderSeq'] = 2;
      },
      'order name invalid': (copy) => {
        firstOf(copy, 'orders')['itemName'] = '';
      },
      'order description invalid': (copy) => {
        firstOf(copy, 'orders')['description'] = 3;
      },
      'rating value out of range': (copy) => {
        firstOf(copy, 'ratings')['value'] = 6;
      },
      'rating bad item ID': (copy) => {
        firstOf(copy, 'ratings')['itemId'] = 'x';
      },
      'rating for an unknown item': (copy) => {
        firstOf(copy, 'ratings')['itemId'] = 'ITM-0099';
      },
      'rating non-record': (copy) => {
        (copy['ratings'] as unknown[])[0] = 'x';
      },
    };
    for (const [label, change] of Object.entries(changes)) {
      expect(() => parseDatabase(mutated(change)), label).toThrow(CorruptDataError);
    }
  });

  it('TC-46: a corrupt error keeps the underlying cause and a fixed message', () => {
    try {
      parseDatabaseText('{bad <script>');
    } catch (error) {
      expect(error).toBeInstanceOf(CorruptDataError);
      expect((error as CorruptDataError).message).toBe('The data file is not valid.');
      expect((error as CorruptDataError).cause).toBeInstanceOf(SyntaxError);
      return;
    }
    throw new Error('expected a throw');
  });

  it('TC-47: serialise then parse round trip', () => {
    const database = sampleDatabase();
    const text = serialiseDatabase(database);
    expect(text.endsWith('\n')).toBe(true);
    expect(parseDatabaseText(text)).toEqual(database);
  });

  it('TC-47: a name such as __proto__ survives the round trip', () => {
    const database = buildDatabase({ items: [buildItem({ seq: 1, name: '__proto__' })] });
    expect(parseDatabaseText(serialiseDatabase(database))).toEqual(database);
  });
});
