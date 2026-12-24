import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { StorageError } from '../../src/errors.js';
import { createNodeFileSystem } from '../../src/node-file-system.js';

describe('node file system adapter (temp directory)', () => {
  let root = '';

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'leaf-fs-'));
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it('TC-42: real file operations over a temp directory', async () => {
    const adapter = createNodeFileSystem();
    const nested = path.join(root, 'a', 'b');
    await adapter.mkdir(nested);
    await adapter.mkdir(nested);
    const first = path.join(nested, 'one.txt');
    await adapter.writeFile(first, 'hello');
    await expect(adapter.readFile(first)).resolves.toBe('hello');
    await expect(adapter.readFile(path.join(nested, 'missing.txt'))).resolves.toBeUndefined();

    const second = path.join(nested, 'two.txt');
    await adapter.copyFile(first, second);
    await expect(adapter.readFile(second)).resolves.toBe('hello');

    const third = path.join(nested, 'three.txt');
    await adapter.rename(second, third);
    await expect(adapter.readFile(second)).resolves.toBeUndefined();
    await adapter.writeFile(first, 'replaced');
    await adapter.rename(first, third);
    await expect(adapter.readFile(third)).resolves.toBe('replaced');

    await expect(adapter.list(nested)).resolves.toEqual(['three.txt']);
    await expect(adapter.list(path.join(root, 'nope'))).resolves.toEqual([]);

    await adapter.remove(third);
    await expect(adapter.list(nested)).resolves.toEqual([]);
    await expect(adapter.remove(third)).resolves.toBeUndefined();
  });

  it('TC-42: failures other than not-found are StorageError', async () => {
    const adapter = createNodeFileSystem();
    await expect(adapter.readFile(root)).rejects.toBeInstanceOf(StorageError);
    const plainFile = path.join(root, 'file.txt');
    await adapter.writeFile(plainFile, 'x');
    await expect(adapter.list(plainFile)).rejects.toBeInstanceOf(StorageError);
    await expect(adapter.copyFile(path.join(root, 'none'), plainFile)).rejects.toBeInstanceOf(
      StorageError,
    );
  });

  it('TC-43: failed rename leaves the target intact', async () => {
    const adapter = createNodeFileSystem({ sleep: () => Promise.resolve() });
    const target = path.join(root, 'shop.json');
    await adapter.writeFile(target, 'original bytes');
    await expect(adapter.rename(path.join(root, 'missing.tmp'), target)).rejects.toBeInstanceOf(
      StorageError,
    );
    expect(await fs.readFile(target, 'utf8')).toBe('original bytes');
    expect(await fs.readdir(root)).toEqual(['shop.json']);
  });
});
