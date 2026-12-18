import * as nodePath from 'node:path';
import { describe, expect, it } from 'vitest';
import { serialiseDatabase } from '../../src/database-parse.js';
import { createDatabaseStore } from '../../src/database-store.js';
import {
  InsufficientStockError,
  ItemNotFoundError,
  OrderNotFoundError,
  StorageError,
  ValidationError,
} from '../../src/errors.js';
import { renderReceipt } from '../../src/receipt.js';
import { createReceiptStore } from '../../src/receipt-store.js';
import { createShopService } from '../../src/shop-service.js';
import type { Database } from '../../src/types.js';
import { buildDatabase, buildItem, createRecordingLogger } from '../fixtures/builders.js';
import { createFixedClock } from '../fixtures/fixed-clock.js';
import { FakeFileSystem } from '../fixtures/fake-file-system.js';

const DATA_DIR = nodePath.join('data');
const DATA_FILE = nodePath.join(DATA_DIR, 'shop.json');
const RECEIPTS_DIR = nodePath.join(DATA_DIR, 'receipts');

function receiptFile(orderId: string): string {
  return nodePath.join(RECEIPTS_DIR, `${orderId}.md`);
}

async function openService(seed?: Database, fileSystem = new FakeFileSystem()) {
  if (seed !== undefined) {
    fileSystem.seedFile(DATA_FILE, serialiseDatabase(seed));
  }
  const clock = createFixedClock();
  const logger = createRecordingLogger();
  const receiptStore = createReceiptStore(fileSystem, RECEIPTS_DIR);
  const databaseStore = createDatabaseStore({
    fileSystem,
    clock,
    logger,
    receiptStore,
    dataDir: DATA_DIR,
  });
  const service = await createShopService({ databaseStore, receiptStore, clock });
  return { service, fileSystem, logger };
}

function stocked(stock: number): Database {
  return buildDatabase({ items: [buildItem({ seq: 1, stock })] });
}

const NEW_ITEM = { name: 'Fern', category: 'Indoor', price: '4.50', stock: 3 };
const ORDER_ONE = { itemId: 'ITM-0001', quantity: 1 };

describe('shop service', () => {
  it('TC-99: addItem persists and swaps snapshot', async () => {
    const { service, fileSystem } = await openService();
    fileSystem.setDelay(5);
    const pending = service.addItem(NEW_ITEM);
    expect(service.listItems()).toEqual([]);
    const item = await pending;
    expect(service.listItems()).toEqual([item]);
    expect(fileSystem.calls.filter((call) => call.startsWith('rename:'))).toHaveLength(1);
    expect(fileSystem.getFile(DATA_FILE)).toContain('Fern');
  });

  it('TC-100: invalid input never reaches the queue', async () => {
    const { service, fileSystem } = await openService();
    const callsBefore = fileSystem.calls.length;
    await expect(service.addItem({ ...NEW_ITEM, name: '' })).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(service.placeOrder({ itemId: 'ITM-0001', quantity: 0 })).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(service.addRating({ itemId: 'ITM-0001', value: 9 })).rejects.toBeInstanceOf(
      ValidationError,
    );
    expect(fileSystem.calls).toHaveLength(callsBefore);
  });

  it('TC-101: order writes receipt first then data', async () => {
    const { service, fileSystem } = await openService(stocked(5));
    const order = await service.placeOrder({ itemId: 'ITM-0001', quantity: 2 });
    const receiptWrite = fileSystem.calls.findIndex(
      (call) => call.startsWith('write:') && call.includes('ORD-0001.md'),
    );
    const dataRename = fileSystem.calls.findIndex((call) => call.startsWith('rename:'));
    expect(receiptWrite).toBeGreaterThanOrEqual(0);
    expect(dataRename).toBeGreaterThan(receiptWrite);
    expect(order.id).toBe('ORD-0001');
    expect(service.listItems()[0]?.stock).toBe(3);
    expect(fileSystem.getFile(DATA_FILE)).toContain('ORD-0001');
    expect(fileSystem.getFile(receiptFile('ORD-0001'))).toBe(renderReceipt(order));
  });

  it('TC-102: two orders for the last unit', async () => {
    const { service, fileSystem } = await openService(stocked(1));
    fileSystem.setDelay(3);
    const results = await Promise.allSettled([
      service.placeOrder(ORDER_ONE),
      service.placeOrder(ORDER_ONE),
    ]);
    const fulfilled = results.filter((result) => result.status === 'fulfilled');
    const rejected = results.flatMap((result) =>
      result.status === 'rejected' ? [result.reason as unknown] : [],
    );
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]).toBeInstanceOf(InsufficientStockError);
    expect(service.listItems()[0]?.stock).toBe(0);
    expect(fileSystem.filePaths().filter((path) => path.endsWith('.md'))).toHaveLength(1);
  });

  it('TC-103: receipt write failure changes nothing', async () => {
    const { service, fileSystem } = await openService(stocked(5));
    const before = fileSystem.getFile(DATA_FILE);
    fileSystem.injectFault('write', { pathIncludes: 'ORD-0001.md' });
    await expect(service.placeOrder(ORDER_ONE)).rejects.toBeInstanceOf(StorageError);
    expect(service.listItems()[0]?.stock).toBe(5);
    await expect(service.getReceipt('ORD-0001')).rejects.toBeInstanceOf(OrderNotFoundError);
    expect(fileSystem.getFile(DATA_FILE)).toBe(before);
    expect(fileSystem.calls.some((call) => call.startsWith('rename:'))).toBe(false);
  });

  it('TC-104: data save failure after receipt', async () => {
    const { service, fileSystem, logger } = await openService(stocked(5));
    const before = fileSystem.getFile(DATA_FILE);
    fileSystem.injectFault('rename');
    await expect(service.placeOrder(ORDER_ONE)).rejects.toBeInstanceOf(StorageError);
    expect(fileSystem.hasFile(receiptFile('ORD-0001'))).toBe(false);
    expect(service.listItems()[0]?.stock).toBe(5);
    expect(fileSystem.getFile(DATA_FILE)).toBe(before);
    expect(logger.events).toEqual(['SAVE_FAILED']);
    await expect(service.getReceipt('ORD-0001')).rejects.toBeInstanceOf(OrderNotFoundError);
  });

  it('TC-105: next order overwrites a leftover orphan', async () => {
    const { service, fileSystem } = await openService(stocked(5));
    fileSystem.injectFault('rename');
    fileSystem.injectFault('remove');
    await expect(service.placeOrder(ORDER_ONE)).rejects.toBeInstanceOf(StorageError);
    expect(fileSystem.getFile(receiptFile('ORD-0001'))).toContain('ORD-0001');
    const order = await service.placeOrder({ itemId: 'ITM-0001', quantity: 2 });
    expect(order.id).toBe('ORD-0001');
    expect(fileSystem.getFile(receiptFile('ORD-0001'))).toContain('| Quantity | 2 |');
  });

  it('TC-106: receipt without an order is 404', async () => {
    const { service, fileSystem } = await openService(stocked(5));
    fileSystem.seedFile(receiptFile('ORD-0009'), 'hand made');
    await expect(service.getReceipt('ORD-0009')).rejects.toBeInstanceOf(OrderNotFoundError);
  });

  it('TC-107: missing receipt file is regenerated', async () => {
    const { service, fileSystem } = await openService(stocked(5));
    const order = await service.placeOrder(ORDER_ONE);
    const original = await service.getReceipt(order.id);
    await fileSystem.remove(receiptFile(order.id));
    const regenerated = await service.getReceipt(order.id);
    expect(regenerated).toBe(original);
    expect(regenerated).toBe(renderReceipt(order));
    expect(fileSystem.hasFile(receiptFile(order.id))).toBe(false);
  });

  it('TC-108: malformed and unknown IDs are the same', async () => {
    const { service } = await openService(stocked(5));
    const errors: unknown[] = [];
    for (const id of ['ORD-1', '../x', 'ORD-9999']) {
      errors.push(await service.getReceipt(id).catch((error: unknown) => error));
    }
    for (const error of errors) {
      expect(error).toBeInstanceOf(OrderNotFoundError);
      expect(error).toMatchObject({
        reason: 'ORDER_NOT_FOUND',
        message: 'The order was not found.',
      });
    }
  });

  it('TC-109: 50 simultaneous orders', async () => {
    const stock = 10;
    const { service, fileSystem } = await openService(stocked(stock));
    fileSystem.setDelay(1);
    const results = await Promise.allSettled(
      Array.from({ length: 50 }, () => service.placeOrder(ORDER_ONE)),
    );
    const succeeded = results.filter((result) => result.status === 'fulfilled').length;
    const failures = results.flatMap((result) =>
      result.status === 'rejected' ? [result.reason as unknown] : [],
    );
    expect(succeeded).toBe(stock);
    expect(failures).toHaveLength(50 - stock);
    for (const failure of failures) {
      expect(failure).toBeInstanceOf(InsufficientStockError);
    }
    expect(service.listItems()[0]?.stock).toBe(0);
  });

  it('TC-110: reads see a whole snapshot', async () => {
    const { service, fileSystem } = await openService(stocked(5));
    fileSystem.setDelay(5);
    const pending = service.placeOrder({ itemId: 'ITM-0001', quantity: 2 });
    await new Promise<void>((resolve) => setTimeout(resolve, 2));
    expect(service.searchItems('')[0]?.stock).toBe(5);
    await expect(service.getReceipt('ORD-0001')).rejects.toBeInstanceOf(OrderNotFoundError);
    await pending;
    expect(service.searchItems('')[0]?.stock).toBe(3);
    await expect(service.getReceipt('ORD-0001')).resolves.toContain('ORD-0001');
  });

  it('TC-111: rating persists and shows in search', async () => {
    const { service, fileSystem } = await openService(stocked(5));
    await service.addRating({ itemId: 'ITM-0001', value: 5 });
    await service.addRating({ itemId: 'ITM-0001', value: 4 });
    expect(service.searchItems('monstera')[0]?.averageRating).toBe(4.5);
    expect(fileSystem.getFile(DATA_FILE)).toContain('"value": 4');
    await expect(service.addRating({ itemId: 'ITM-0042', value: 3 })).rejects.toBeInstanceOf(
      ItemNotFoundError,
    );
  });

  it('TC-112: corrupt file at start does not crash', async () => {
    const fileSystem = new FakeFileSystem();
    fileSystem.seedFile(DATA_FILE, '{ not json');
    const { service } = await openService(undefined, fileSystem);
    expect(service.listItems()).toEqual([]);
    await service.addItem(NEW_ITEM);
    expect(service.listItems()).toHaveLength(1);
  });

  it('TC-113: failed save keeps snapshot and file', async () => {
    const { service, fileSystem } = await openService(stocked(5));
    const before = fileSystem.getFile(DATA_FILE);
    const itemsBefore = service.listItems();
    fileSystem.injectFault('rename');
    await expect(service.addItem(NEW_ITEM)).rejects.toBeInstanceOf(StorageError);
    expect(service.listItems()).toEqual(itemsBefore);
    expect(fileSystem.getFile(DATA_FILE)).toBe(before);
    fileSystem.injectFault('write');
    await expect(service.addRating({ itemId: 'ITM-0001', value: 3 })).rejects.toBeInstanceOf(
      StorageError,
    );
    expect(service.searchItems('')[0]?.averageRating).toBeUndefined();
    expect(fileSystem.getFile(DATA_FILE)).toBe(before);
  });

  it('TC-114: state check uses the latest snapshot', async () => {
    const { service, fileSystem } = await openService(stocked(3));
    fileSystem.setDelay(3);
    const first = service.placeOrder({ itemId: 'ITM-0001', quantity: 2 });
    const second = service.placeOrder({ itemId: 'ITM-0001', quantity: 2 });
    await expect(first).resolves.toMatchObject({ quantity: 2 });
    await expect(second).rejects.toBeInstanceOf(InsufficientStockError);
    await expect(service.placeOrder(ORDER_ONE)).resolves.toMatchObject({ id: 'ORD-0002' });
    expect(service.listItems()[0]?.stock).toBe(0);
  });
});
