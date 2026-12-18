import { describe, expect, it } from 'vitest';
import { ValidationError } from '../../src/errors.js';
import {
  CATEGORY_MAX,
  DESCRIPTION_MAX,
  NAME_MAX,
  foldName,
  formatItemId,
  formatOrderId,
  isItemId,
  isOrderId,
  validateNewItem,
  validateOrderInput,
  validateRatingInput,
} from '../../src/validation.js';

function validItem(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { name: 'Monstera', category: 'Indoor', price: '12.50', stock: 5, ...overrides };
}

function failureOf(action: () => unknown): { field: string; rule: string } {
  try {
    action();
  } catch (error) {
    if (error instanceof ValidationError) {
      return { field: error.field, rule: error.rule };
    }
    throw error;
  }
  throw new Error('expected a ValidationError');
}

function failure(overrides: Record<string, unknown>): { field: string; rule: string } {
  return failureOf(() => validateNewItem(validItem(overrides)));
}

describe('validation', () => {
  it('TC-15: name is required after trimming', () => {
    const missing = validItem();
    delete missing['name'];
    expect(failureOf(() => validateNewItem(missing))).toEqual({
      field: 'name',
      rule: 'is_required',
    });
    expect(failure({ name: '' })).toEqual({ field: 'name', rule: 'is_required' });
    expect(failure({ name: '   ' })).toEqual({ field: 'name', rule: 'is_required' });
    expect(validateNewItem(validItem({ name: '  Fern  ' })).name).toBe('Fern');
  });

  it('TC-16: name length boundary 80 and 81', () => {
    expect(NAME_MAX).toBe(80);
    expect(validateNewItem(validItem({ name: 'a'.repeat(80) })).name).toHaveLength(80);
    expect(failure({ name: 'a'.repeat(81) })).toEqual({ field: 'name', rule: 'max_80_characters' });
    expect(validateNewItem(validItem({ name: '\u{1F331}'.repeat(80) })).name).toBe(
      '\u{1F331}'.repeat(80),
    );
    expect(failure({ name: '\u{1F331}'.repeat(81) }).rule).toBe('max_80_characters');
    expect(validateNewItem(validItem({ name: ` ${'a'.repeat(80)} ` })).name).toHaveLength(80);
  });

  it('TC-17: category required and 40 and 41 boundary', () => {
    expect(CATEGORY_MAX).toBe(40);
    const missing = validItem();
    delete missing['category'];
    expect(failureOf(() => validateNewItem(missing))).toEqual({
      field: 'category',
      rule: 'is_required',
    });
    expect(failure({ category: '  ' })).toEqual({ field: 'category', rule: 'is_required' });
    expect(validateNewItem(validItem({ category: 'c'.repeat(40) })).category).toHaveLength(40);
    expect(failure({ category: 'c'.repeat(41) })).toEqual({
      field: 'category',
      rule: 'max_40_characters',
    });
  });

  it('TC-18: description optional with 500 and 501 boundary', () => {
    expect(DESCRIPTION_MAX).toBe(500);
    expect(validateNewItem(validItem()).description).toBeUndefined();
    expect('description' in validateNewItem(validItem())).toBe(false);
    for (const description of [undefined, null, '', '   ']) {
      const result = validateNewItem(validItem({ description }));
      expect('description' in result).toBe(false);
    }
    expect(validateNewItem(validItem({ description: 'd'.repeat(500) })).description).toHaveLength(
      500,
    );
    expect(failure({ description: 'd'.repeat(501) })).toEqual({
      field: 'description',
      rule: 'max_500_characters',
    });
    expect(validateNewItem(validItem({ description: ' Glossy ' })).description).toBe('Glossy');
  });

  it('TC-19: control characters rejected on the raw string', () => {
    const rejected = ['Monstera\n', '\tMonstera', 'Monstera\u0000', 'a\u007Fb', 'a\u0085b', '\n'];
    for (const field of ['name', 'category', 'description']) {
      for (const value of rejected) {
        expect(failure({ [field]: value }), `${field} ${JSON.stringify(value)}`).toEqual({
          field,
          rule: 'no_control_characters',
        });
      }
    }
  });

  it('TC-20: lone surrogates rejected', () => {
    for (const field of ['name', 'category', 'description']) {
      expect(failure({ [field]: 'a\uD800' })).toEqual({ field, rule: 'no_control_characters' });
      expect(failure({ [field]: '\uDC00b' })).toEqual({ field, rule: 'no_control_characters' });
      expect(failure({ [field]: 'a\uD800b' }).rule).toBe('no_control_characters');
    }
    expect(validateNewItem(validItem({ name: 'Fern \u{1F331}' })).name).toBe('Fern \u{1F331}');
  });

  it('TC-21: printable special characters accepted unchanged', () => {
    for (const value of ['<b>', '*x*', 'a|b', 'tick`tock', 'Tom & Jerry', 'say "hi" \'ok\'']) {
      const result = validateNewItem(
        validItem({ name: value, category: value, description: value }),
      );
      expect([result.name, result.category, result.description]).toEqual([value, value, value]);
    }
  });

  it('TC-22: wrong JSON types rejected', () => {
    for (const field of ['name', 'category', 'description']) {
      const wrong =
        field === 'description' ? [5, ['a'], { a: 1 }, true] : [5, null, ['a'], { a: 1 }];
      for (const value of wrong) {
        expect(failure({ [field]: value }), `${field} ${JSON.stringify(value)}`).toEqual({
          field,
          rule: 'must_be_text',
        });
      }
    }
    expect(failureOf(() => validateOrderInput({ itemId: 5, quantity: 1 }))).toEqual({
      field: 'itemId',
      rule: 'must_be_text',
    });
    expect(failureOf(() => validateRatingInput({ itemId: null, value: 1 }))).toEqual({
      field: 'itemId',
      rule: 'must_be_text',
    });
  });

  it('TC-23: price accepted only as a string', () => {
    const rule = 'must_be_plain_decimal_0_to_1000';
    expect(failure({ price: 12.5 })).toEqual({ field: 'price', rule });
    expect(failure({ price: null })).toEqual({ field: 'price', rule });
    expect(failure({ price: 'abc' })).toEqual({ field: 'price', rule });
    expect(failure({ price: '1000.01' })).toEqual({ field: 'price', rule });
    const missing = validItem();
    delete missing['price'];
    expect(failureOf(() => validateNewItem(missing))).toEqual({ field: 'price', rule });
    expect(validateNewItem(validItem({ price: '12.50' })).priceCents).toBe(1250);
    expect(validateNewItem(validItem({ price: '1000' })).priceCents).toBe(100000);
  });

  it('TC-24: stock whole-number rules', () => {
    const rule = 'must_be_whole_number_0_to_10000';
    expect(validateNewItem(validItem({ stock: 0 })).stock).toBe(0);
    expect(validateNewItem(validItem({ stock: 10000 })).stock).toBe(10000);
    expect(validateNewItem(validItem({ stock: '0005' })).stock).toBe(5);
    expect(validateNewItem(validItem({ stock: '10000' })).stock).toBe(10000);
    expect(Object.is(validateNewItem(validItem({ stock: -0 })).stock, 0)).toBe(true);
    const rejected = [-1, 10001, 2.5, 'abc', '1234567890', ' 5', '5 ', '-1', '1e2', '', null, true];
    for (const stock of rejected) {
      expect(failure({ stock }), JSON.stringify(stock)).toEqual({ field: 'stock', rule });
    }
    expect(failure({ stock: Number.MAX_SAFE_INTEGER + 1 }).rule).toBe(rule);
    const missing = validItem();
    delete missing['stock'];
    expect(failureOf(() => validateNewItem(missing))).toEqual({ field: 'stock', rule });
  });

  it('TC-25: order quantity whole-number rules', () => {
    const rule = 'must_be_whole_number_1_to_20';
    expect(validateOrderInput({ itemId: 'ITM-0001', quantity: 1 })).toEqual({
      itemId: 'ITM-0001',
      quantity: 1,
    });
    expect(validateOrderInput({ itemId: 'ITM-0001', quantity: 20 }).quantity).toBe(20);
    expect(validateOrderInput({ itemId: 'ITM-0001', quantity: '07' }).quantity).toBe(7);
    for (const quantity of [0, -1, 1.5, 21, 'abc', null, undefined]) {
      expect(
        failureOf(() => validateOrderInput({ itemId: 'ITM-0001', quantity })),
        JSON.stringify(quantity),
      ).toEqual({ field: 'quantity', rule });
    }
    expect(validateOrderInput({ itemId: 'not-an-id', quantity: 1 }).itemId).toBe('not-an-id');
    expect(failureOf(() => validateOrderInput({ itemId: 5, quantity: 99 })).field).toBe('itemId');
  });

  it('TC-26: rating value rules', () => {
    const rule = 'must_be_whole_number_1_to_5';
    expect(validateRatingInput({ itemId: 'ITM-0001', value: 1 }).value).toBe(1);
    expect(validateRatingInput({ itemId: 'ITM-0001', value: 5 })).toEqual({
      itemId: 'ITM-0001',
      value: 5,
    });
    expect(validateRatingInput({ itemId: 'ITM-0001', value: '3' }).value).toBe(3);
    for (const value of [0, 6, 3.5, 'abc', null]) {
      expect(failureOf(() => validateRatingInput({ itemId: 'ITM-0001', value }))).toEqual({
        field: 'value',
        rule,
      });
    }
  });

  it('TC-27: only the first failing field is reported', () => {
    expect(failure({ name: '', category: '', price: 'abc', stock: -1 })).toEqual({
      field: 'name',
      rule: 'is_required',
    });
    expect(failure({ price: 'abc', stock: -1, description: 5 }).field).toBe('price');
    expect(failure({ stock: -1, description: 5 }).field).toBe('stock');
    expect(failure({ description: 5 }).field).toBe('description');
    expect(failure({ name: '<script>\n', price: 'abc' })).toEqual({
      field: 'name',
      rule: 'no_control_characters',
    });
  });

  it('TC-28: order and item ID patterns', () => {
    const validOrders = ['ORD-0001', 'ORD-000000000012', 'ORD-10000'];
    const invalidOrders = [
      'ORD-001',
      'ORD-0000000000012',
      'ord-0001',
      'ORD-0001\n',
      '../x',
      'ORD-0001/..',
      ' ORD-0001',
      'ORD-000a',
      '',
    ];
    for (const id of validOrders) {
      expect(isOrderId(id), id).toBe(true);
      expect(isItemId(id.replace('ORD', 'ITM')), id).toBe(true);
    }
    for (const id of invalidOrders) {
      expect(isOrderId(id), JSON.stringify(id)).toBe(false);
      expect(isItemId(id.replace('ORD', 'ITM')), JSON.stringify(id)).toBe(false);
    }
    expect(isItemId('ORD-0001')).toBe(false);
    expect(isOrderId('ITM-0001')).toBe(false);
    expect(formatItemId(1)).toBe('ITM-0001');
    expect(formatItemId(12345)).toBe('ITM-12345');
    expect(formatOrderId(7)).toBe('ORD-0007');
    expect(isOrderId(formatOrderId(10000))).toBe(true);
  });

  it('TC-29: folded key for names and search', () => {
    expect(foldName(' Monstera ')).toBe(foldName('monstera'));
    expect(foldName('MONSTERA')).toBe('monstera');
    expect(foldName('Caf\u00E9')).toBe(foldName('Cafe\u0301'));
    expect(foldName('\u0130')).toBe('\u0130'.toLowerCase());
    expect(foldName('\u0130')).not.toBe('i');
    expect(foldName('Fern')).not.toBe(foldName('Ferns'));
  });

  it('TC-30: validated object is built field by field', () => {
    const body: Record<string, unknown> = JSON.parse(
      '{"__proto__":{"polluted":true},"constructor":"x","name":"Fern","category":"Indoor",' +
        '"price":"1.00","stock":1,"extra":"drop me"}',
    ) as Record<string, unknown>;
    const result = validateNewItem(body);
    expect(Object.keys(result).sort()).toEqual(['category', 'name', 'priceCents', 'stock']);
    expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
    expect(Object.hasOwn(result, '__proto__')).toBe(false);
    const inherited = Object.create({ name: 'Inherited' }) as Record<string, unknown>;
    expect(failureOf(() => validateNewItem(inherited)).field).toBe('name');
    expect(Object.keys(validateOrderInput({ itemId: 'ITM-0001', quantity: 1, x: 1 }))).toEqual([
      'itemId',
      'quantity',
    ]);
  });
});
