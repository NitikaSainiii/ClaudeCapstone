import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildDatabase, buildItem, buildOrder } from '../fixtures/builders.js';
import { FIXED_TIME } from '../fixtures/fixed-clock.js';
import { call, createDiskTestApp, postJson, startServer } from '../fixtures/http-harness.js';
import type { RunningServer } from '../fixtures/http-harness.js';
import { serialiseDatabase } from '../../src/database-parse.js';
import { formatItemId } from '../../src/validation.js';

const ITEM_COUNT = 1000;
const ORDER_COUNT = 10000;
const REQUEST_COUNT = 100;
const SEARCH_TARGET_MS = 200;
const PAGE_TARGET_MS = 500;
const LOOSE_FACTOR = 4;

function itemName(seq: number): string {
  return `Plant ${String(seq).padStart(4, '0')}`;
}

function seededDatabaseText(): string {
  const items = Array.from({ length: ITEM_COUNT }, (_, index) =>
    buildItem({
      seq: index + 1,
      name: itemName(index + 1),
      category: `Group ${(index % 10) + 1}`,
      stock: 10000,
    }),
  );
  const orders = Array.from({ length: ORDER_COUNT }, (_, index) => {
    const seq = (index % ITEM_COUNT) + 1;
    return buildOrder({
      id: `ORD-${String(index + 1).padStart(4, '0')}`,
      itemId: formatItemId(seq),
      itemName: itemName(seq),
      quantity: 1,
      unitPriceCents: 1250,
      totalCents: 1250,
      createdAt: FIXED_TIME,
    });
  });
  return serialiseDatabase(buildDatabase({ items, orders }));
}

function p95(samples: readonly number[]): number {
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * 0.95) - 1] ?? Number.NaN;
}

async function measure(run: () => Promise<void>): Promise<number> {
  const samples: number[] = [];
  for (let count = 0; count < REQUEST_COUNT; count += 1) {
    const start = performance.now();
    await run();
    samples.push(performance.now() - start);
  }
  return p95(samples);
}

describe('capacity and performance', () => {
  let root = '';
  let dataDir = '';
  let server: RunningServer | undefined;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'leaf-capacity-'));
    dataDir = path.join(root, 'data');
    await fs.mkdir(dataDir);
    await fs.writeFile(path.join(dataDir, 'shop.json'), seededDatabaseText(), 'utf8');
  });

  afterEach(async () => {
    await server?.close();
    server = undefined;
    await fs.rm(root, { recursive: true, force: true });
  });

  async function start(): Promise<RunningServer> {
    const app = await createDiskTestApp(dataDir);
    server = await startServer(app.handler);
    return server;
  }

  it('TC-192: correct at capacity', async () => {
    const first = await start();
    const found = await call(first.port, '/search?q=Plant%200123');
    expect(found.status).toBe(200);
    expect(found.body).toContain('<td>Plant 0123</td>');
    expect(found.body.match(/<tr><td>/g)).toHaveLength(1);
    const all = await call(first.port, '/search?q=');
    expect(all.body.match(/<tr><td>/g)).toHaveLength(ITEM_COUNT);

    const ordered = await postJson(first.port, '/api/orders', { itemId: 'ITM-0001', quantity: 2 });
    expect(ordered.status).toBe(201);
    const body = JSON.parse(ordered.body) as { order: { id: string }; receiptUrl: string };
    expect(body.order.id).toBe('ORD-10001');
    expect((await call(first.port, body.receiptUrl)).status).toBe(200);

    await first.close();
    server = undefined;
    const second = await start();
    const reloaded = await call(second.port, '/search?q=Plant%200001');
    expect(reloaded.body).toContain('<td>9998</td>');
    const next = await postJson(second.port, '/api/orders', { itemId: 'ITM-0002', quantity: 1 });
    expect((JSON.parse(next.body) as { order: { id: string } }).order.id).toBe('ORD-10002');
    const saved = JSON.parse(await fs.readFile(path.join(dataDir, 'shop.json'), 'utf8')) as {
      items: unknown[];
      orders: unknown[];
    };
    expect(saved.items).toHaveLength(ITEM_COUNT);
    expect(saved.orders).toHaveLength(ORDER_COUNT + 2);
  });

  it('TC-193: p95 timing within loose bound', async () => {
    const running = await start();
    const searchP95 = await measure(async () => {
      const result = await call(running.port, '/search?q=Plant%200500');
      expect(result.status).toBe(200);
    });
    const pageP95 = await measure(async () => {
      const result = await call(running.port, '/');
      expect(result.status).toBe(200);
    });
    process.stdout.write(
      `MEASURED p95 search=${searchP95.toFixed(1)}ms (target ${SEARCH_TARGET_MS}ms) ` +
        `page=${pageP95.toFixed(1)}ms (target ${PAGE_TARGET_MS}ms)\n`,
    );
    expect(searchP95).toBeLessThan(SEARCH_TARGET_MS * LOOSE_FACTOR);
    expect(pageP95).toBeLessThan(PAGE_TARGET_MS * LOOSE_FACTOR);
  });
});
