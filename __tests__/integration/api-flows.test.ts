import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { call, createDiskTestApp, postJson, startServer } from '../fixtures/http-harness.js';
import type { CallResult, RunningServer } from '../fixtures/http-harness.js';

const MONSTERA = { name: 'Monstera', category: 'Indoor', price: '12.50', stock: 5 };

describe('API flows', () => {
  let root = '';
  let server: RunningServer;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'leaf-http-'));
    const app = await createDiskTestApp(path.join(root, 'data'));
    server = await startServer(app.handler);
  });

  afterEach(async () => {
    await server.close();
    await fs.rm(root, { recursive: true, force: true });
  });

  function addItem(overrides: Record<string, unknown> = {}): Promise<CallResult> {
    return postJson(server.port, '/api/items', { ...MONSTERA, ...overrides });
  }

  function order(itemId: string, quantity: unknown): Promise<CallResult> {
    return postJson(server.port, '/api/orders', { itemId, quantity });
  }

  async function page(target: string): Promise<string> {
    return (await call(server.port, target)).body;
  }

  function errorOf(result: CallResult): Record<string, unknown> {
    return (JSON.parse(result.body) as { error: Record<string, unknown> }).error;
  }

  it('TC-162: add an item and see it listed', async () => {
    const created = await addItem();
    expect(created.status).toBe(201);
    expect((JSON.parse(created.body) as { item: { id: string } }).item.id).toBe('ITM-0001');
    const html = await page('/');
    expect(html).toContain(
      '<tr><td>Monstera</td><td>Indoor</td><td>$12.50</td><td>5</td><td>Not Found</td></tr>',
    );
    const saved = await fs.readFile(path.join(root, 'data', 'shop.json'), 'utf8');
    expect(saved).toContain('Monstera');
  });

  it('TC-163: invalid items rejected over HTTP', async () => {
    const invalid: Record<string, unknown>[] = [
      { name: '' },
      { name: '   ' },
      { name: 'x'.repeat(81) },
      { name: 'Bad\nName' },
      { category: '' },
      { category: 'c'.repeat(41) },
      { price: '1000.01' },
      { price: '-1' },
      { price: '1e2' },
      { price: '5.123' },
      { price: 12.5 },
      { stock: -1 },
      { stock: 10001 },
      { stock: 2.5 },
      { stock: 'abc' },
      { description: 'd'.repeat(501) },
    ];
    for (const overrides of invalid) {
      const result = await addItem(overrides);
      expect(result.status).toBe(400);
      expect(errorOf(result)['reason']).toBe('VALIDATION_FAILED');
    }
    expect(await page('/')).toContain('No plants yet');
    const boundary = await addItem({ name: 'n'.repeat(80), price: '1000', stock: 10000 });
    expect(boundary.status).toBe(201);
  });

  it('TC-164: duplicate name over HTTP', async () => {
    await addItem();
    const duplicate = await addItem({ name: ' monstera ' });
    expect(duplicate.status).toBe(409);
    expect(errorOf(duplicate)['reason']).toBe('DUPLICATE_NAME');
    const html = await page('/');
    expect(html.match(/<tr><td>/g)).toHaveLength(1);
  });

  it('TC-165: search flows', async () => {
    await addItem();
    await addItem({ name: 'Cactus', category: 'Desert' });
    await addItem({ name: 'Aloe', category: 'Desert', stock: 0 });
    const names = (html: string): string[] =>
      [...html.matchAll(/<tr><td>([^<]*)<\/td>/g)].map((match) => match[1] ?? '');
    expect(names(await page('/search?q=mon'))).toEqual(['Monstera']);
    expect(names(await page('/search?q=DESERT'))).toEqual(['Cactus']);
    expect(names(await page('/search'))).toEqual(['Cactus', 'Monstera']);
    expect(names(await page('/search?q='))).toEqual(['Cactus', 'Monstera']);
    expect(await page('/search?q=aloe')).toContain('No plants found');
    const none = await page('/search?q=zzz');
    expect(none).toContain('No plants found');
    expect(none).not.toContain('<tbody>');
    expect(await page('/')).toContain('<td>Aloe</td>');
  });

  it('TC-166: place an order', async () => {
    await addItem();
    const result = await order('ITM-0001', 2);
    expect(result.status).toBe(201);
    const body = JSON.parse(result.body) as {
      order: { id: string; totalCents: number };
      receiptUrl: string;
    };
    expect(body.order.id).toBe('ORD-0001');
    expect(body.order.totalCents).toBe(2500);
    expect(body.receiptUrl).toBe('/receipts/ORD-0001');
    expect(await page('/')).toContain('<td>$12.50</td><td>3</td>');
    expect((await call(server.port, body.receiptUrl)).status).toBe(200);
  });

  it('TC-167: oversell and bad quantities', async () => {
    await addItem({ stock: 3 });
    await addItem({ name: 'Gone', stock: 0 });
    expect((await order('ITM-0001', 4)).status).toBe(409);
    expect((await order('ITM-0002', 1)).status).toBe(409);
    expect((await order('ITM-0099', 1)).status).toBe(404);
    for (const quantity of ['0', '-1', '1.5', '21', 'abc']) {
      const result = await order('ITM-0001', quantity);
      expect(result.status).toBe(400);
      expect(errorOf(result)['field']).toBe('quantity');
    }
    expect((await call(server.port, '/receipts/ORD-0001')).status).toBe(404);
    const exact = await order('ITM-0001', 3);
    expect(exact.status).toBe(201);
    expect(await page('/')).toContain('<td>$12.50</td><td>0</td>');
    expect((await order('ITM-0001', 1)).status).toBe(409);
    await expect(fs.readdir(path.join(root, 'data', 'receipts'))).resolves.toEqual(['ORD-0001.md']);
  });

  it('TC-168: simultaneous HTTP orders for the last unit', async () => {
    await addItem({ stock: 1 });
    const results = await Promise.all([order('ITM-0001', 1), order('ITM-0001', 1)]);
    expect(results.map((result) => result.status).sort()).toEqual([201, 409]);
    expect(await page('/')).toContain('<td>$12.50</td><td>0</td>');
    expect(await fs.readdir(path.join(root, 'data', 'receipts'))).toHaveLength(1);
  });

  it('TC-169: view a receipt', async () => {
    await addItem();
    await order('ITM-0001', 2);
    const receipt = await call(server.port, '/receipts/ORD-0001');
    expect(receipt.status).toBe(200);
    expect(receipt.headers['content-type']).toBe('text/plain; charset=utf-8');
    expect(receipt.headers['x-content-type-options']).toBe('nosniff');
    expect(receipt.body).toContain('# Receipt ORD-0001');
    const unknown = await call(server.port, '/receipts/ORD-9999');
    const malformed = await call(server.port, '/receipts/..%2Fshop.json');
    expect(unknown.status).toBe(404);
    expect(malformed.status).toBe(404);
    expect(malformed.body).toBe(unknown.body);
    expect(errorOf(unknown)['reason']).toBe('ORDER_NOT_FOUND');
  });

  it('TC-170: rating flow', async () => {
    await addItem();
    expect(
      (await postJson(server.port, '/api/ratings', { itemId: 'ITM-0001', value: 5 })).status,
    ).toBe(201);
    const second = await postJson(server.port, '/api/ratings', { itemId: 'ITM-0001', value: 4 });
    expect(second.status).toBe(201);
    expect((JSON.parse(second.body) as { averageRating: string }).averageRating).toBe('4.5');
    for (const value of [0, 6, 3.5, 'abc']) {
      const result = await postJson(server.port, '/api/ratings', { itemId: 'ITM-0001', value });
      expect(result.status).toBe(400);
    }
    expect(await page('/search')).toContain('<td>4.5</td>');
  });

  it('TC-171: money display over HTTP', async () => {
    await addItem({ name: 'Free', price: '0' });
    await addItem({ name: 'Mid', price: '12.50' });
    await addItem({ name: 'Top', price: '1000' });
    for (const target of ['/', '/search']) {
      const html = await page(target);
      expect(html).toContain('$0.00');
      expect(html).toContain('$12.50');
      expect(html).toContain('$1000.00');
    }
  });
});
