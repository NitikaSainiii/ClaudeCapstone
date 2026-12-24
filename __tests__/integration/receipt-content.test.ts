import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FIXED_TIME } from '../fixtures/fixed-clock.js';
import { call, createDiskTestApp, postJson, startServer } from '../fixtures/http-harness.js';
import type { RunningServer } from '../fixtures/http-harness.js';

const MONSTERA = {
  name: 'Monstera',
  category: 'Indoor',
  price: '12.50',
  stock: 50,
  description: 'Easy care leafy plant',
};

const PLACEHOLDER_TOKENS = ['undefined', 'NaN', '[object Object]', 'null'];

describe('receipt content quality', () => {
  let root = '';
  let receiptsDir = '';
  let server: RunningServer;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'leaf-receipt-'));
    receiptsDir = path.join(root, 'data', 'receipts');
    const app = await createDiskTestApp(path.join(root, 'data'));
    server = await startServer(app.handler);
  });

  afterEach(async () => {
    await server.close();
    await fs.rm(root, { recursive: true, force: true });
  });

  async function addItem(item: Record<string, unknown>): Promise<void> {
    const created = await postJson(server.port, '/api/items', { ...MONSTERA, ...item });
    expect(created.status).toBe(201);
  }

  async function order(itemId: string, quantity: number): Promise<void> {
    const ordered = await postJson(server.port, '/api/orders', { itemId, quantity });
    expect(ordered.status).toBe(201);
  }

  async function placeOrder(item: Record<string, unknown>, quantity: number): Promise<void> {
    await addItem(item);
    await order('ITM-0001', quantity);
  }

  function readReceipt(orderId = 'ORD-0001'): Promise<string> {
    return fs.readFile(path.join(receiptsDir, `${orderId}.md`), 'utf8');
  }

  function row(receipt: string, label: string): string {
    const prefix = `| ${label} | `;
    const line = receipt.split('\n').find((candidate) => candidate.startsWith(prefix));
    expect(line).toBeDefined();
    return (line ?? '').slice(prefix.length, -2);
  }

  it('TC-182: receipt has all required fields', async () => {
    await placeOrder({}, 2);
    const receipt = await readReceipt();
    expect(receipt).toContain('# Receipt ORD-0001');
    expect(row(receipt, 'Order ID')).toBe('ORD-0001');
    expect(row(receipt, 'Item')).toBe('Monstera');
    expect(row(receipt, 'Description')).toBe('Easy care leafy plant');
    expect(row(receipt, 'Quantity')).toBe('2');
    expect(row(receipt, 'Unit price')).toBe('$12.50');
    expect(row(receipt, 'Total')).toBe('$25.00');
    const date = row(receipt, 'Date');
    expect(date).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(date).toBe(FIXED_TIME);
  });

  it('TC-183: total equals unit price times quantity', async () => {
    await placeOrder({ price: '12.50' }, 2);
    const receipt = await readReceipt();
    expect(row(receipt, 'Unit price')).toBe('$12.50');
    expect(row(receipt, 'Quantity')).toBe('2');
    expect(row(receipt, 'Total')).toBe('$25.00');
  });

  it('TC-184: no placeholder tokens', async () => {
    await placeOrder({}, 3);
    const receipt = await readReceipt();
    for (const token of PLACEHOLDER_TOKENS) {
      expect(receipt).not.toContain(token);
    }
    await addItem({ name: 'null', description: 'plain' });
    await order('ITM-0002', 1);
    const nullReceipt = await readReceipt('ORD-0002');
    expect(row(nullReceipt, 'Item')).toBe('null');
    const fixedParts = nullReceipt.replace('| Item | null |', '');
    for (const token of PLACEHOLDER_TOKENS) {
      expect(fixedParts).not.toContain(token);
    }
  });

  it('TC-185: missing description reads Not Found', async () => {
    await addItem({ description: undefined });
    await order('ITM-0001', 1);
    const receipt = await readReceipt();
    expect(row(receipt, 'Description')).toBe('Not Found');
  });

  it('TC-186: special characters are escaped', async () => {
    await addItem({ name: '**x**' });
    await addItem({ name: 'a|b' });
    await order('ITM-0001', 1);
    await order('ITM-0002', 1);
    const bold = await readReceipt('ORD-0001');
    const pipe = await readReceipt('ORD-0002');
    expect(row(bold, 'Item')).toBe('\\*\\*x\\*\\*');
    expect(row(pipe, 'Item')).toBe('a\\|b');
    expect(pipe.split('\n').filter((line) => line.startsWith('| Item |'))).toEqual([
      '| Item | a\\|b |',
    ]);
  });

  it('TC-187: no paths or secrets', async () => {
    await placeOrder({}, 2);
    const receipt = await readReceipt();
    expect(receipt).not.toContain(root);
    expect(receipt).not.toContain(os.tmpdir());
    expect(receipt).not.toMatch(/[A-Za-z]:\\/);
    expect(receipt).not.toMatch(/\/(?:etc|home|users|tmp|var)\//i);
    expect(receipt).not.toMatch(/shop\.json|receipts|data[\\/]/i);
    expect(receipt).not.toMatch(/password|secret|token|api[_-]?key/i);
  });

  it('TC-188: served receipt equals the file', async () => {
    await placeOrder({ name: 'Fern & Co' }, 2);
    const served = await call(server.port, '/receipts/ORD-0001');
    expect(served.status).toBe(200);
    expect(served.body).toBe(await readReceipt());
  });

  it('TC-189: amounts use money format', async () => {
    await placeOrder({ price: '1000.00' }, 20);
    const receipt = await readReceipt();
    expect(row(receipt, 'Unit price')).toBe('$1000.00');
    expect(row(receipt, 'Total')).toBe('$20000.00');
  });

  it('TC-190: receipt files stay inside receipts directory', async () => {
    await addItem({ name: '../../evil' });
    await addItem({ name: 'Cactus' });
    await addItem({ name: 'Aloe' });
    await order('ITM-0001', 1);
    await order('ITM-0002', 1);
    await order('ITM-0003', 1);
    expect(await fs.readdir(receiptsDir)).toEqual(['ORD-0001.md', 'ORD-0002.md', 'ORD-0003.md']);
    expect((await fs.readdir(path.join(root, 'data'))).sort()).toEqual(['receipts', 'shop.json']);
    expect(await fs.readdir(root)).toEqual(['data']);
  });

  it('TC-191: receipt item description with Markdown', async () => {
    await placeOrder({ description: '*bold* #1 [x](y)' }, 1);
    const receipt = await readReceipt();
    expect(row(receipt, 'Description')).toBe('\\*bold\\* \\#1 \\[x\\]\\(y\\)');
  });
});
