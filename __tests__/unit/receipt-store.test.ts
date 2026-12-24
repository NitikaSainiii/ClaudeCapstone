import * as nodePath from 'node:path';
import { describe, expect, it } from 'vitest';
import { OrderNotFoundError, StorageError } from '../../src/errors.js';
import { createReceiptStore, isContained } from '../../src/receipt-store.js';
import { FakeFileSystem } from '../fixtures/fake-file-system.js';

const POSIX_DIR = '/data/receipts';
const WIN_DIR = 'C:\\data\\receipts';

describe('receipt store', () => {
  it('TC-48: unsafe IDs rejected before any path is built', async () => {
    const unsafe = [
      '..',
      '../x',
      '/etc/passwd',
      'C:\\x',
      '%2e%2e',
      'ORD-0001/..',
      'ORD-0001\\..',
      'ORD-1',
      '',
    ];
    const cases = [
      { api: nodePath.posix, dir: POSIX_DIR },
      { api: nodePath.win32, dir: WIN_DIR },
    ];
    for (const { api, dir } of cases) {
      const fileSystem = new FakeFileSystem();
      const store = createReceiptStore(fileSystem, dir, api);
      for (const id of unsafe) {
        await expect(store.write(id, 'x')).rejects.toBeInstanceOf(OrderNotFoundError);
        await expect(store.read(id)).rejects.toBeInstanceOf(OrderNotFoundError);
        await expect(store.remove(id)).rejects.toBeInstanceOf(OrderNotFoundError);
      }
      expect(fileSystem.calls).toEqual([]);
    }
  });

  it('TC-48: containment check rejects escaping and absolute targets', () => {
    expect(isContained(nodePath.posix, POSIX_DIR, '/data/receipts/ORD-0001.md')).toBe(true);
    expect(isContained(nodePath.posix, POSIX_DIR, '/data/receipts/../secret')).toBe(false);
    expect(isContained(nodePath.posix, POSIX_DIR, '/etc/passwd')).toBe(false);
    expect(isContained(nodePath.posix, POSIX_DIR, POSIX_DIR)).toBe(false);
    expect(isContained(nodePath.win32, WIN_DIR, 'C:\\data\\receipts\\ORD-0001.md')).toBe(true);
    expect(isContained(nodePath.win32, WIN_DIR, 'C:\\data\\receipts\\..\\x')).toBe(false);
    expect(isContained(nodePath.win32, WIN_DIR, 'D:\\other\\ORD-0001.md')).toBe(false);
  });

  it('TC-48: a receipts directory that cannot contain its own file is rejected', async () => {
    const fileSystem = new FakeFileSystem();
    const hostile = {
      ...nodePath.posix,
      relative: () => '../outside',
    };
    const store = createReceiptStore(fileSystem, POSIX_DIR, hostile);
    await expect(store.write('ORD-0001', 'x')).rejects.toBeInstanceOf(OrderNotFoundError);
    expect(fileSystem.calls).toEqual([]);
  });

  it('TC-49: write goes to data/receipts and overwrites', async () => {
    const fileSystem = new FakeFileSystem({ strictDirectories: true });
    const store = createReceiptStore(fileSystem, POSIX_DIR, nodePath.posix);
    await store.write('ORD-0001', 'first');
    expect(fileSystem.hasDirectory(POSIX_DIR)).toBe(true);
    expect(fileSystem.getFile('/data/receipts/ORD-0001.md')).toBe('first');
    await store.write('ORD-0001', 'second');
    expect(fileSystem.getFile('/data/receipts/ORD-0001.md')).toBe('second');
    expect(fileSystem.filePaths()).toEqual(['/data/receipts/ORD-0001.md']);
  });

  it('TC-49: a write failure is a StorageError with the cause', async () => {
    const fileSystem = new FakeFileSystem();
    const failure = new Error('disk full');
    fileSystem.injectFault('write', { error: failure });
    const store = createReceiptStore(fileSystem, POSIX_DIR, nodePath.posix);
    const error = await store.write('ORD-0001', 'x').catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(StorageError);
    expect((error as StorageError).cause).toBe(failure);
  });

  it('TC-49: an existing StorageError is passed through unchanged', async () => {
    const fileSystem = new FakeFileSystem();
    const original = new StorageError();
    fileSystem.injectFault('write', { error: original });
    const store = createReceiptStore(fileSystem, POSIX_DIR, nodePath.posix);
    await expect(store.write('ORD-0001', 'x')).rejects.toBe(original);
  });

  it('TC-50: read returns text or not found', async () => {
    const fileSystem = new FakeFileSystem();
    fileSystem.seedFile('/data/receipts/ORD-0001.md', 'receipt text');
    const store = createReceiptStore(fileSystem, POSIX_DIR, nodePath.posix);
    await expect(store.read('ORD-0001')).resolves.toBe('receipt text');
    await expect(store.read('ORD-0002')).resolves.toBeUndefined();
  });

  it('TC-50: a read failure is a StorageError', async () => {
    const fileSystem = new FakeFileSystem();
    fileSystem.injectFault('read');
    const store = createReceiptStore(fileSystem, POSIX_DIR, nodePath.posix);
    await expect(store.read('ORD-0001')).rejects.toBeInstanceOf(StorageError);
  });

  it('TC-51: highest receipt number from names only', async () => {
    const fileSystem = new FakeFileSystem();
    for (const name of ['ORD-0003.md', 'ORD-0001.md', 'notes.md', 'ORD-3.md', 'ORD-0002.txt']) {
      fileSystem.seedFile(`/data/receipts/${name}`, 'x');
    }
    const store = createReceiptStore(fileSystem, POSIX_DIR, nodePath.posix);
    await expect(store.highestNumber()).resolves.toBe(3);
    const empty = createReceiptStore(new FakeFileSystem(), POSIX_DIR, nodePath.posix);
    await expect(empty.highestNumber()).resolves.toBe(0);
  });

  it('TC-51: a listing failure is a StorageError', async () => {
    const fileSystem = new FakeFileSystem();
    fileSystem.injectFault('list');
    const store = createReceiptStore(fileSystem, POSIX_DIR, nodePath.posix);
    await expect(store.highestNumber()).rejects.toBeInstanceOf(StorageError);
  });

  it('TC-52: remove is best effort', async () => {
    const fileSystem = new FakeFileSystem();
    fileSystem.seedFile('/data/receipts/ORD-0001.md', 'x');
    const store = createReceiptStore(fileSystem, POSIX_DIR, nodePath.posix);
    fileSystem.injectFault('remove');
    await expect(store.remove('ORD-0001')).resolves.toBeUndefined();
    expect(fileSystem.hasFile('/data/receipts/ORD-0001.md')).toBe(true);
    await store.remove('ORD-0001');
    expect(fileSystem.hasFile('/data/receipts/ORD-0001.md')).toBe(false);
  });

  it('works with the default path module', async () => {
    const fileSystem = new FakeFileSystem();
    const store = createReceiptStore(fileSystem, nodePath.join('data', 'receipts'));
    await store.write('ORD-0007', 'x');
    expect(fileSystem.filePaths()).toHaveLength(1);
  });
});
