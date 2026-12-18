import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { serialiseDatabase } from '../../src/database-parse.js';
import { createDatabaseStore } from '../../src/database-store.js';
import { StorageError } from '../../src/errors.js';
import { createNodeFileSystem } from '../../src/node-file-system.js';
import { createReceiptStore } from '../../src/receipt-store.js';
import type { FileSystem } from '../../src/types.js';
import { buildDatabase, buildItem, createRecordingLogger } from '../fixtures/builders.js';
import { createFixedClock } from '../fixtures/fixed-clock.js';

describe('database store (temp directory)', () => {
  let root = '';
  let dataDir = '';

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'leaf-db-'));
    dataDir = path.join(root, 'data');
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  function openStore(
    clock = createFixedClock(),
    fileSystem: FileSystem = createNodeFileSystem({ sleep: () => Promise.resolve() }),
  ) {
    const logger = createRecordingLogger();
    const receiptStore = createReceiptStore(fileSystem, path.join(dataDir, 'receipts'));
    const store = createDatabaseStore({ fileSystem, clock, logger, receiptStore, dataDir });
    return { store, logger };
  }

  it('TC-63: saved data survives a new store instance', async () => {
    const database = buildDatabase({ items: [buildItem({ seq: 1, description: 'Big leaves' })] });
    await openStore().store.save(database);
    const reloaded = await openStore().store.load();
    expect(reloaded).toEqual({ database, corrupt: false });
  });

  it('TC-64: missing file and absent directory', async () => {
    const { store } = openStore();
    const loaded = await store.load();
    expect(loaded.corrupt).toBe(false);
    expect(loaded.database.items).toEqual([]);
    await expect(fs.stat(dataDir)).rejects.toMatchObject({ code: 'ENOENT' });
    await store.save(buildDatabase({ items: [buildItem({ seq: 1 })] }));
    expect(await fs.readdir(dataDir)).toEqual(['shop.json']);
  });

  it('TC-65: two corrupt starts keep two backups', async () => {
    const dataFile = path.join(dataDir, 'shop.json');
    await fs.mkdir(dataDir, { recursive: true });
    await fs.writeFile(dataFile, 'first corrupt bytes', 'utf8');
    const clock = createFixedClock();

    const first = openStore(clock);
    expect((await first.store.load()).corrupt).toBe(true);
    await first.store.save(buildDatabase({ items: [buildItem({ seq: 1 })] }));

    await fs.writeFile(dataFile, 'second corrupt bytes', 'utf8');
    clock.advance(7000);
    const second = openStore(clock);
    expect((await second.store.load()).corrupt).toBe(true);
    await second.store.save(buildDatabase({ items: [buildItem({ seq: 1 })] }));

    const backups = (await fs.readdir(dataDir)).filter((name) => name.includes('.corrupt-'));
    expect(backups).toHaveLength(2);
    for (const name of backups) {
      expect(name.includes(':')).toBe(false);
    }
    expect(backups.sort()).toEqual([
      'shop.json.corrupt-20261216T093000000Z',
      'shop.json.corrupt-20261216T093007000Z',
    ]);
    const firstBackup = await fs.readFile(path.join(dataDir, backups[0] ?? ''), 'utf8');
    expect(firstBackup).toBe('first corrupt bytes');
    const secondBackup = await fs.readFile(path.join(dataDir, backups[1] ?? ''), 'utf8');
    expect(secondBackup).toBe('second corrupt bytes');
  });

  it('TC-66: failed rename on disk keeps old file', async () => {
    const real = createNodeFileSystem({ sleep: () => Promise.resolve() });
    const failingRename: FileSystem = {
      readFile: (target) => real.readFile(target),
      writeFile: (target, data) => real.writeFile(target, data),
      rename: () => Promise.reject(new StorageError()),
      copyFile: (from, to) => real.copyFile(from, to),
      mkdir: (target) => real.mkdir(target),
      list: (target) => real.list(target),
      remove: (target) => real.remove(target),
    };
    const original = buildDatabase({ items: [buildItem({ seq: 1, stock: 5 })] });
    await openStore().store.save(original);
    const dataFile = path.join(dataDir, 'shop.json');
    const before = await fs.readFile(dataFile, 'utf8');
    expect(before).toBe(serialiseDatabase(original));

    const { store, logger } = openStore(createFixedClock(), failingRename);
    await store.load();
    await expect(
      store.save(buildDatabase({ items: [buildItem({ seq: 1, stock: 1 })] })),
    ).rejects.toBeInstanceOf(StorageError);
    expect(await fs.readFile(dataFile, 'utf8')).toBe(before);
    expect(logger.events).toEqual(['SAVE_FAILED']);
  });
});
