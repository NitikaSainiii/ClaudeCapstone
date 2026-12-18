import { describe, expect, it } from 'vitest';
import { renderReceipt } from '../../src/receipt.js';
import { buildOrder } from '../fixtures/builders.js';

const TIMESTAMP = '2026-12-16T09:30:00.000Z';

describe('receipt renderer', () => {
  it('TC-93: receipt matches the template', () => {
    const text = renderReceipt(
      buildOrder({
        id: 'ORD-0001',
        itemName: 'Monstera',
        description: 'Glossy leaves',
        quantity: 2,
        unitPriceCents: 1250,
        totalCents: 2500,
        createdAt: TIMESTAMP,
      }),
    );
    const expected = [
      '# Receipt ORD-0001',
      '',
      '| Field | Value |',
      '|---|---|',
      '| Order ID | ORD-0001 |',
      `| Date | ${TIMESTAMP} |`,
      '| Item | Monstera |',
      '| Description | Glossy leaves |',
      '| Quantity | 2 |',
      '| Unit price | $12.50 |',
      '| Total | $25.00 |',
      '',
    ].join('\n');
    expect(text).toBe(expected);
    expect(text.endsWith('|\n')).toBe(true);
    expect(text.endsWith('\n\n')).toBe(false);
    expect(text).not.toContain('\r');
  });

  it('TC-94: Markdown in the name is escaped', () => {
    const text = renderReceipt(
      buildOrder({
        id: 'ORD-0002',
        itemName: '**x** | <b>Fern</b>',
        quantity: 1,
        unitPriceCents: 100000,
        totalCents: 100000,
        createdAt: '2026-12-16T10:05:30.000Z',
      }),
    );
    expect(text).toContain('| Item | \\*\\*x\\*\\* \\| \\<b\\>Fern\\</b\\> |');
    expect(text).toContain('| Description | Not Found |');
    expect(text).toContain('| Unit price | $1000.00 |');
    expect(text).toContain('| Total | $1000.00 |');
  });

  it('TC-95: description row', () => {
    const missing = renderReceipt(buildOrder());
    expect(missing).toContain('| Description | Not Found |');
    const present = renderReceipt(buildOrder({ description: 'Needs *light* & water.' }));
    expect(present).toContain('| Description | Needs \\*light\\* \\& water\\. |');
  });

  it('TC-96: amounts use money format', () => {
    expect(renderReceipt(buildOrder({ unitPriceCents: 0, totalCents: 0 }))).toContain(
      '| Unit price | $0.00 |',
    );
    expect(renderReceipt(buildOrder({ unitPriceCents: 1250, totalCents: 1250 }))).toContain(
      '| Unit price | $12.50 |',
    );
    const large = renderReceipt(
      buildOrder({ quantity: 20, unitPriceCents: 100000, totalCents: 2000000 }),
    );
    expect(large).toContain('| Unit price | $1000.00 |');
    expect(large).toContain('| Total | $20000.00 |');
  });

  it('TC-97: no paths or secrets', () => {
    const text = renderReceipt(buildOrder({ description: 'Glossy leaves' }));
    expect(text).not.toMatch(/[A-Za-z]:\\/);
    expect(text).not.toMatch(/\/(data|tmp|home|Users)\b/);
    expect(text).not.toMatch(/shop\.json|receipts\/|password|secret|token|api[_-]?key/i);
  });

  it('TC-98: no leaked placeholder tokens', () => {
    const text = renderReceipt(buildOrder());
    for (const token of ['undefined', 'NaN', '[object Object]', 'null']) {
      expect(text).not.toContain(token);
    }
    const nullNamed = renderReceipt(buildOrder({ itemName: 'null' }));
    expect(nullNamed).toContain('| Item | null |');
    const withoutName = nullNamed.replace('| Item | null |', '');
    expect(withoutName).not.toContain('null');
  });
});
