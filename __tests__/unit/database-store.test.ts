import * as nodePath from 'node:path';
import { describe, expect, it } from 'vitest';
import { createDatabaseStore } from '../../src/database-store.js';
import { serialiseDatabase } from '../../src/database-parse.js';
import { StorageError } from '../../src/errors.js';
import { createReceiptStore } from '../../src/receipt-store.js';
import type { Database } from '../../src/types.js';
import { buildDatabase, buildItem, createRecordingLogger } from '../fixtures/builders.js';
import { createFixedClock } from '../fixtures/fixed-clock.js';
import { FakeFileSystem } from '../fixtures/fake-file-system.js';

const DATA_DIR = nodePath.join('data');
const DATA_FILE = nodePath.join(DATA_DIR, 'shop.json');
const TEMP_FILE = nodePath.join(DATA_DIR, 'shop.json.tmp');
const RECEIPTS_DIR = nodePath.join(DATA_DIR, 'receipts');
const BACKUP_1 = nodePath.join(DATA_DIR, 'shop.json.corrupt-20261216T093000000Z');
const BACKUP_2 = nodePath.join(DATA_DIR, 'shop.json.corrupt-20261216T093005000Z');

function setup(fileSystem = new FakeFileSystem()) {
  const clock = createFixedClock();
  const logger = createRecordingLogger();
  const receiptStore = createReceiptStore(fileSystem, RECEIPTS_DIR);
  const store = createDatabaseStore({
    fileSystem,
    clock,
    logger,
    receiptStore,
    dataDir: DATA_DIR,
  });
  return { fileSystem, clock, logger, store };
}

function savedDatabase(): Database {
  return buildDatabase({ items: [buildItem({ seq: 1 })] });
}

describe('database store (fake file system)', () => {
  it('TC-53: missing file starts empty without backup', async () => {
    const { store, fileSystem, logger } = setup();
    const result = await store.load();
    expect(result.corrupt).toBe(false);
    expect(result.database.items).toEqual([]);
    expect(result.database.nextOrderSeq).toBe(1);
    expect(fileSystem.filePaths()).toEqual([]);
    expect(fileSystem.calls.some((call) => call.startsWith('write:'))).toBe(false);
    expect(fileSystem.calls.some((call) => call.startsWith('copy:'))).toBe(false);
    expect(logger.events).toEqual([]);
  });

  it('TC-53: a valid file loads unchanged', async () => {
    const database = savedDatabase();
    const fileSystem = new FakeFileSystem();
    fileSystem.seedFile(DATA_FILE, serialiseDatabase(database));
    const { store } = setup(fileSystem);
    await expect(store.load()).resolves.toEqual({ database, corrupt: false });
  });

  it('TC-54: corrupt file starts empty and is backed up', async () => {
    const fileSystem = new FakeFileSystem();
    fileSystem.seedFile(DATA_FILE, '{broken');
    const { store } = setup(fileSystem);
    const result = await store.load();
    expect(result.corrupt).toBe(true);
    expect(result.database.items).toEqual([]);
    expect(fileSystem.hasFile(BACKUP_1)).toBe(false);
    await store.save(savedDatabase());
    expect(fileSystem.getFile(BACKUP_1)).toBe('{broken');
    expect(BACKUP_1.includes(':')).toBe(false);
    expect(fileSystem.getFile(DATA_FILE)).toBe(serialiseDatabase(savedDatabase()));
    const copyIndex = fileSystem.calls.findIndex((call) => call.startsWith('copy:'));
    const renameIndex = fileSystem.calls.findIndex((call) => call.startsWith('rename:'));
    expect(copyIndex).toBeGreaterThanOrEqual(0);
    expect(copyIndex).toBeLessThan(renameIndex);
    await store.save(savedDatabase());
    expect(fileSystem.calls.filter((call) => call.startsWith('copy:'))).toHaveLength(1);
  });

  it('TC-205: corrupt file logs only the closed CORRUPT_DATA_FILE code at load', async () => {
    const fileSystem = new FakeFileSystem();
    fileSystem.seedFile(DATA_FILE, '{broken secret /path/token');
    const { store, logger } = setup(fileSystem);
    const result = await store.load();
    expect(result.corrupt).toBe(true);
    expect(logger.events).toEqual(['CORRUPT_DATA_FILE']);
  });

  it('TC-205: valid and missing data files log nothing at load', async () => {
    const valid = new FakeFileSystem();
    valid.seedFile(DATA_FILE, serialiseDatabase(savedDatabase()));
    const first = setup(valid);
    await first.store.load();
    expect(first.logger.events).toEqual([]);
    const second = setup(new FakeFileSystem());
    await second.store.load();
    expect(second.logger.events).toEqual([]);
  });

  it('TC-55: second corrupt start keeps the first backup', async () => {
    const fileSystem = new FakeFileSystem();
    fileSystem.seedFile(DATA_FILE, 'first corruption');
    fileSystem.seedFile(BACKUP_1, 'earlier backup');
    const { store, clock } = setup(fileSystem);
    clock.advance(5000);
    await store.load();
    await store.save(savedDatabase());
    expect(fileSystem.getFile(BACKUP_1)).toBe('earlier backup');
    expect(fileSystem.getFile(BACKUP_2)).toBe('first corruption');
  });

  it('TC-56: failed backup aborts the save', async () => {
    const fileSystem = new FakeFileSystem();
    fileSystem.seedFile(DATA_FILE, '{broken');
    const { store, logger } = setup(fileSystem);
    await store.load();
    fileSystem.injectFault('copy');
    await expect(store.save(savedDatabase())).rejects.toBeInstanceOf(StorageError);
    expect(fileSystem.getFile(DATA_FILE)).toBe('{broken');
    expect(fileSystem.calls.some((call) => call.startsWith('write:'))).toBe(false);
    expect(logger.events).toEqual(['CORRUPT_DATA_FILE', 'BACKUP_FAILED']);
    await store.save(savedDatabase());
    expect(fileSystem.getFile(BACKUP_1)).toBe('{broken');
    expect(fileSystem.getFile(DATA_FILE)).toBe(serialiseDatabase(savedDatabase()));
  });

  it('TC-57: unreadable file is not treated as corrupt', async () => {
    const fileSystem = new FakeFileSystem();
    fileSystem.seedFile(DATA_FILE, serialiseDatabase(savedDatabase()));
    fileSystem.injectFault('read', { error: new Error('EACCES') });
    const { store, logger } = setup(fileSystem);
    await expect(store.load()).rejects.toBeInstanceOf(StorageError);
    expect(logger.events).toEqual(['LOAD_UNREADABLE']);
    expect(fileSystem.calls.some((call) => /^(write|copy|rename):/.test(call))).toBe(false);
    expect(fileSystem.filePaths()).toEqual([DATA_FILE]);
  });

  it('TC-57: a failing receipts listing on load is a StorageError', async () => {
    const fileSystem = new FakeFileSystem();
    fileSystem.injectFault('list');
    const { store, logger } = setup(fileSystem);
    await expect(store.load()).rejects.toBeInstanceOf(StorageError);
    expect(logger.events).toEqual(['LOAD_UNREADABLE']);
  });

  it('TC-57: a StorageError from the file system is passed through', async () => {
    const fileSystem = new FakeFileSystem();
    const original = new StorageError();
    fileSystem.injectFault('read', { error: original });
    const { store } = setup(fileSystem);
    await expect(store.load()).rejects.toBe(original);
  });

  it('TC-58: order counter respects existing receipts', async () => {
    const missing = new FakeFileSystem();
    missing.seedFile(nodePath.join(RECEIPTS_DIR, 'ORD-0003.md'), 'x');
    const first = await setup(missing).store.load();
    expect(first.database.nextOrderSeq).toBe(4);
    expect(first.corrupt).toBe(false);

    const corrupt = new FakeFileSystem();
    corrupt.seedFile(DATA_FILE, 'garbage');
    corrupt.seedFile(nodePath.join(RECEIPTS_DIR, 'ORD-0003.md'), 'x');
    const second = await setup(corrupt).store.load();
    expect(second.database.nextOrderSeq).toBe(4);
    expect(second.corrupt).toBe(true);
  });

  it('TC-59: failed rename leaves the data file identical', async () => {
    const fileSystem = new FakeFileSystem();
    const before = serialiseDatabase(savedDatabase());
    fileSystem.seedFile(DATA_FILE, before);
    const { store, logger } = setup(fileSystem);
    await store.load();
    fileSystem.injectFault('rename');
    const next = buildDatabase({ items: [buildItem({ seq: 1, stock: 1 })] });
    await expect(store.save(next)).rejects.toBeInstanceOf(StorageError);
    expect(fileSystem.getFile(DATA_FILE)).toBe(before);
    expect(logger.events).toEqual(['SAVE_FAILED']);
  });

  it('TC-60: failed temp write leaves the data file identical', async () => {
    const fileSystem = new FakeFileSystem();
    const before = serialiseDatabase(savedDatabase());
    fileSystem.seedFile(DATA_FILE, before);
    const { store, logger } = setup(fileSystem);
    await store.load();
    fileSystem.injectFault('write');
    await expect(store.save(buildDatabase())).rejects.toBeInstanceOf(StorageError);
    expect(fileSystem.getFile(DATA_FILE)).toBe(before);
    expect(fileSystem.calls.some((call) => call.startsWith('rename:'))).toBe(false);
    expect(logger.events).toEqual(['SAVE_FAILED']);
  });

  it('TC-61: directory created before first write', async () => {
    const fileSystem = new FakeFileSystem({ strictDirectories: true });
    const { store } = setup(fileSystem);
    await store.load();
    await store.save(savedDatabase());
    expect(fileSystem.hasDirectory(DATA_DIR)).toBe(true);
    const mkdirIndex = fileSystem.calls.indexOf(`mkdir:${DATA_DIR}`);
    const writeIndex = fileSystem.calls.findIndex((call) => call.startsWith('write:'));
    expect(mkdirIndex).toBeGreaterThanOrEqual(0);
    expect(mkdirIndex).toBeLessThan(writeIndex);
    expect(fileSystem.getFile(DATA_FILE)).toBe(serialiseDatabase(savedDatabase()));
    expect(fileSystem.hasFile(TEMP_FILE)).toBe(false);
  });

  it('TC-62: logger receives only closed codes', async () => {
    const allowed = ['SAVE_FAILED', 'LOAD_UNREADABLE', 'BACKUP_FAILED', 'CORRUPT_DATA_FILE'];
    const scenarios: (() => Promise<string[]>)[] = [
      async () => {
        const fileSystem = new FakeFileSystem();
        fileSystem.seedFile(DATA_FILE, 'x');
        fileSystem.injectFault('read', { error: new Error('secret /path/token') });
        const { store, logger } = setup(fileSystem);
        await store.load().catch(() => undefined);
        return logger.events;
      },
      async () => {
        const fileSystem = new FakeFileSystem();
        fileSystem.seedFile(DATA_FILE, 'x');
        const { store, logger } = setup(fileSystem);
        await store.load();
        fileSystem.injectFault('copy', { error: new Error('secret /path/token') });
        await store.save(buildDatabase()).catch(() => undefined);
        return logger.events;
      },
      async () => {
        const fileSystem = new FakeFileSystem();
        const { store, logger } = setup(fileSystem);
        await store.load();
        fileSystem.injectFault('mkdir', { error: new Error('secret /path/token') });
        await store.save(buildDatabase()).catch(() => undefined);
        return logger.events;
      },
    ];
    for (const scenario of scenarios) {
      const events = await scenario();
      expect(events.length).toBeGreaterThan(0);
      for (const event of events) {
        expect(allowed).toContain(event);
      }
    }
  });
});
