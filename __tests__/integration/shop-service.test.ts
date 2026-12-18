import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDatabaseStore } from '../../src/database-store.js';
import { InsufficientStockError } from '../../src/errors.js';
import { createNodeFileSystem } from '../../src/node-file-system.js';
import { createReceiptStore } from '../../src/receipt-store.js';
import { createShopService } from '../../src/shop-service.js';
import type { FileSystem } from '../../src/types.js';
import { createRecordingLogger } from '../fixtures/builders.js';
import { createFixedClock } from '../fixtures/fixed-clock.js';
import type { FixedClock } from '../fixtures/fixed-clock.js';

const NEW_ITEM = { name: 'Fern', category: 'Indoor', price: '4.50', stock: 5 };
const ORDER_ONE = { itemId: 'ITM-0001', quantity: 1 };

describe('shop service (temp directory)', () => {
  let root = '';
  let dataDir = '';
  let receiptsDir = '';

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'leaf-service-'));
    dataDir = path.join(root, 'data');
    receiptsDir = path.join(dataDir, 'receipts');
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  function realFileSystem(): FileSystem {
    return createNodeFileSystem({ sleep: () => Promise.resolve() });
  }

  async function open(
    fileSystem: FileSystem = realFileSystem(),
    clock: FixedClock = createFixedClock(),
  ) {
    const logger = createRecordingLogger();
    const receiptStore = createReceiptStore(fileSystem, receiptsDir);
    const databaseStore = createDatabaseStore({
      fileSystem,
      clock,
      logger,
      receiptStore,
      dataDir,
    });
    const service = await createShopService({ databaseStore, receiptStore, clock });
    return { service, logger };
  }

  async function dataFileText(): Promise<string> {
    return await fs.readFile(path.join(dataDir, 'shop.json'), 'utf8');
  }

  it('TC-115: restart keeps all data and the counter', async () => {
    const first = (await open()).service;
    await first.addItem(NEW_ITEM);
    const order = await first.placeOrder({ itemId: 'ITM-0001', quantity: 2 });
    await first.addRating({ itemId: 'ITM-0001', value: 4 });
    const receipt = await first.getReceipt(order.id);

    const second = (await open()).service;
    expect(second.listItems()).toEqual([
      expect.objectContaining({ name: 'Fern', stock: 3, seq: 1 }),
    ]);
    expect(second.searchItems('fern')[0]?.averageRating).toBe(4);
    expect(await second.getReceipt(order.id)).toBe(receipt);
    const next = await second.placeOrder(ORDER_ONE);
    expect(next.id).toBe('ORD-0002');
  });

  it('TC-116: first write without a data directory', async () => {
    const { service } = await open();
    await expect(fs.stat(dataDir)).rejects.toMatchObject({ code: 'ENOENT' });
    await service.addItem(NEW_ITEM);
    expect(await fs.readdir(dataDir)).toEqual(['shop.json']);
    await service.placeOrder(ORDER_ONE);
    expect(await fs.readdir(receiptsDir)).toEqual(['ORD-0001.md']);
  });

  it('TC-117: missing file no backup, two corrupt starts two backups', async () => {
    const clock = createFixedClock();
    const missing = (await open(realFileSystem(), clock)).service;
    await missing.addItem(NEW_ITEM);
    expect(await fs.readdir(dataDir)).toEqual(['shop.json']);

    const dataFile = path.join(dataDir, 'shop.json');
    await fs.writeFile(dataFile, 'first corrupt bytes', 'utf8');
    const first = (await open(realFileSystem(), clock)).service;
    expect(first.listItems()).toEqual([]);
    await first.addItem(NEW_ITEM);

    clock.advance(5000);
    await fs.writeFile(dataFile, 'second corrupt bytes', 'utf8');
    const second = (await open(realFileSystem(), clock)).service;
    await second.addItem(NEW_ITEM);

    const backups = (await fs.readdir(dataDir)).filter((name) => name.includes('.corrupt-'));
    expect(backups).toHaveLength(2);
    const contents = await Promise.all(
      backups.map((name) => fs.readFile(path.join(dataDir, name), 'utf8')),
    );
    expect([...contents].sort()).toEqual(['first corrupt bytes', 'second corrupt bytes']);
  });

  it('TC-118: failed rename leaves the old file', async () => {
    const base = realFileSystem();
    let failRename = false;
    const faulty: FileSystem = {
      ...base,
      rename: async (from, to) => {
        if (failRename) {
          throw new Error('injected rename failure');
        }
        await base.rename(from, to);
      },
    };
    const { service, logger } = await open(faulty);
    await service.addItem(NEW_ITEM);
    const before = await dataFileText();
    failRename = true;
    await expect(service.addItem({ ...NEW_ITEM, name: 'Cactus' })).rejects.toMatchObject({
      reason: 'STORAGE_FAILURE',
    });
    expect(await dataFileText()).toBe(before);
    expect(service.listItems()).toHaveLength(1);
    expect(logger.events).toEqual(['SAVE_FAILED']);
  });

  it('TC-119: failed order leaves nothing behind', async () => {
    const base = realFileSystem();
    let failRename = false;
    let failRemove = false;
    const faulty: FileSystem = {
      ...base,
      rename: async (from, to) => {
        if (failRename) {
          failRename = false;
          throw new Error('injected rename failure');
        }
        await base.rename(from, to);
      },
      remove: async (target) => {
        if (failRemove) {
          throw new Error('injected remove failure');
        }
        await base.remove(target);
      },
    };
    const { service } = await open(faulty);
    await service.addItem(NEW_ITEM);
    const before = await dataFileText();

    failRename = true;
    failRemove = true;
    await expect(service.placeOrder(ORDER_ONE)).rejects.toMatchObject({
      reason: 'STORAGE_FAILURE',
    });
    expect(await dataFileText()).toBe(before);
    expect(service.listItems()[0]?.stock).toBe(5);
    await expect(service.getReceipt('ORD-0001')).rejects.toMatchObject({
      reason: 'ORDER_NOT_FOUND',
    });
    expect(await fs.readdir(receiptsDir)).toEqual(['ORD-0001.md']);
    failRemove = false;

    const next = await service.placeOrder({ itemId: 'ITM-0001', quantity: 2 });
    expect(next.id).toBe('ORD-0001');
    expect(await fs.readdir(receiptsDir)).toEqual(['ORD-0001.md']);
    const text = await fs.readFile(path.join(receiptsDir, 'ORD-0001.md'), 'utf8');
    expect(text).toContain('| Quantity | 2 |');
  });

  it('TC-120: 50 simultaneous orders', async () => {
    const stock = 10;
    const { service } = await open();
    await service.addItem({ ...NEW_ITEM, stock });
    const results = await Promise.allSettled(
      Array.from({ length: 50 }, () => service.placeOrder(ORDER_ONE)),
    );
    const succeeded = results.filter((result) => result.status === 'fulfilled').length;
    const failures = results.flatMap((result) =>
      result.status === 'rejected' ? [result.reason as unknown] : [],
    );
    expect(succeeded).toBeLessThanOrEqual(stock);
    expect(succeeded).toBe(stock);
    for (const failure of failures) {
      expect(failure).toBeInstanceOf(InsufficientStockError);
      expect(failure).toMatchObject({ reason: 'INSUFFICIENT_STOCK' });
    }
    expect(failures).toHaveLength(50 - stock);
    expect(service.listItems()[0]?.stock).toBe(0);
    expect(await fs.readdir(receiptsDir)).toHaveLength(stock);
  });

  it('TC-121: last unit race', async () => {
    const { service } = await open();
    await service.addItem({ ...NEW_ITEM, stock: 1 });
    const results = await Promise.allSettled([
      service.placeOrder(ORDER_ONE),
      service.placeOrder(ORDER_ONE),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    expect(service.listItems()[0]?.stock).toBe(0);
    const reopened = (await open()).service;
    expect(reopened.listItems()[0]?.stock).toBe(0);
    expect(await fs.readdir(receiptsDir)).toEqual(['ORD-0001.md']);
    expect(JSON.parse(await dataFileText())).toMatchObject({ orders: [{ id: 'ORD-0001' }] });
  });

  it('TC-122: no ID reuse after data file loss', async () => {
    await fs.mkdir(receiptsDir, { recursive: true });
    await fs.writeFile(path.join(receiptsDir, 'ORD-0003.md'), 'old receipt', 'utf8');
    await fs.writeFile(path.join(dataDir, 'shop.json'), 'corrupt bytes', 'utf8');
    const { service } = await open();
    await service.addItem(NEW_ITEM);
    const order = await service.placeOrder(ORDER_ONE);
    expect(order.id).toBe('ORD-0004');
  });
});
