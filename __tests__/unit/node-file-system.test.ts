import { describe, expect, it } from 'vitest';
import { StorageError } from '../../src/errors.js';
import {
  DEFAULT_RENAME_ATTEMPTS,
  createNodeFileSystem,
  type LowLevelOperations,
} from '../../src/node-file-system.js';
import { createSystemClock } from '../../src/system-clock.js';
import { errorWithCode } from '../fixtures/fake-file-system.js';

function operations(overrides: Partial<LowLevelOperations> = {}): LowLevelOperations {
  const unused = (): Promise<never> => Promise.reject(new Error('unused'));
  return {
    readFile: unused,
    writeFile: unused,
    rename: unused,
    copyFile: unused,
    mkdirRecursive: unused,
    readdir: unused,
    removeForce: unused,
    ...overrides,
  };
}

async function causeOf(action: Promise<unknown>): Promise<unknown> {
  try {
    await action;
  } catch (error) {
    expect(error).toBeInstanceOf(StorageError);
    return (error as StorageError).cause;
  }
  throw new Error('expected a rejection');
}

describe('node file system adapter (unit)', () => {
  it('TC-39: not found is distinct from other failures', async () => {
    const codes = ['EACCES', 'EISDIR'];
    const missing = createNodeFileSystem({
      operations: operations({ readFile: () => Promise.reject(errorWithCode('ENOENT')) }),
    });
    await expect(missing.readFile('x')).resolves.toBeUndefined();
    for (const code of codes) {
      const failure = errorWithCode(code);
      const adapter = createNodeFileSystem({
        operations: operations({ readFile: () => Promise.reject(failure) }),
      });
      expect(await causeOf(adapter.readFile('x'))).toBe(failure);
    }
    const plain = new Error('no code');
    const noCode = createNodeFileSystem({
      operations: operations({ readFile: () => Promise.reject(plain) }),
    });
    expect(await causeOf(noCode.readFile('x'))).toBe(plain);
    const nonObject = createNodeFileSystem({
      operations: operations({ readFile: () => Promise.reject('text') }),
    });
    expect(await causeOf(nonObject.readFile('x'))).toBe('text');
    const numericCode = createNodeFileSystem({
      operations: operations({ readFile: () => Promise.reject({ code: 2 }) }),
    });
    await expect(numericCode.readFile('x')).rejects.toBeInstanceOf(StorageError);
  });

  it('TC-39: list, remove and other operations follow the contract', async () => {
    const missingDir = createNodeFileSystem({
      operations: operations({ readdir: () => Promise.reject(errorWithCode('ENOENT')) }),
    });
    await expect(missingDir.list('d')).resolves.toEqual([]);
    const denied = errorWithCode('EACCES');
    const failing = createNodeFileSystem({
      operations: operations({
        readdir: () => Promise.reject(denied),
        writeFile: () => Promise.reject(denied),
        copyFile: () => Promise.reject(denied),
        mkdirRecursive: () => Promise.reject(denied),
        removeForce: () => Promise.reject(denied),
      }),
    });
    expect(await causeOf(failing.list('d'))).toBe(denied);
    expect(await causeOf(failing.writeFile('a', 'b'))).toBe(denied);
    expect(await causeOf(failing.copyFile('a', 'b'))).toBe(denied);
    expect(await causeOf(failing.mkdir('a'))).toBe(denied);
    expect(await causeOf(failing.remove('a'))).toBe(denied);
    const working = createNodeFileSystem({
      operations: operations({
        readFile: () => Promise.resolve('text'),
        readdir: () => Promise.resolve(['a.md']),
        writeFile: () => Promise.resolve(),
        copyFile: () => Promise.resolve(),
        mkdirRecursive: () => Promise.resolve(),
        removeForce: () => Promise.resolve(),
      }),
    });
    await expect(working.readFile('a')).resolves.toBe('text');
    await expect(working.list('d')).resolves.toEqual(['a.md']);
    await expect(working.writeFile('a', 'b')).resolves.toBeUndefined();
    await expect(working.copyFile('a', 'b')).resolves.toBeUndefined();
    await expect(working.mkdir('a')).resolves.toBeUndefined();
    await expect(working.remove('a')).resolves.toBeUndefined();
  });

  it('TC-40: rename retries on transient errors', async () => {
    let attempts = 0;
    const sleeps: number[] = [];
    const calls: string[] = [];
    const adapter = createNodeFileSystem({
      operations: operations({
        rename: (from, to) => {
          attempts += 1;
          calls.push(`rename ${from} ${to}`);
          return attempts <= 2 ? Promise.reject(errorWithCode('EPERM')) : Promise.resolve();
        },
        removeForce: () => {
          calls.push('remove');
          return Promise.resolve();
        },
      }),
      sleep: (milliseconds) => {
        sleeps.push(milliseconds);
        return Promise.resolve();
      },
    });
    await expect(adapter.rename('tmp', 'target')).resolves.toBeUndefined();
    expect(attempts).toBe(3);
    expect(sleeps).toHaveLength(2);
    expect(calls).not.toContain('remove');
  });

  it('TC-40: EBUSY and EACCES are also transient', async () => {
    for (const code of ['EBUSY', 'EACCES']) {
      let attempts = 0;
      const adapter = createNodeFileSystem({
        operations: operations({
          rename: () => {
            attempts += 1;
            return attempts === 1 ? Promise.reject(errorWithCode(code)) : Promise.resolve();
          },
        }),
        sleep: () => Promise.resolve(),
      });
      await expect(adapter.rename('a', 'b')).resolves.toBeUndefined();
      expect(attempts).toBe(2);
    }
  });

  it('TC-41: rename gives up after bounded retries', async () => {
    let attempts = 0;
    const calls: string[] = [];
    const failure = errorWithCode('EBUSY');
    const adapter = createNodeFileSystem({
      operations: operations({
        rename: () => {
          attempts += 1;
          return Promise.reject(failure);
        },
        removeForce: () => {
          calls.push('remove');
          return Promise.resolve();
        },
        writeFile: () => {
          calls.push('write');
          return Promise.resolve();
        },
      }),
      sleep: () => Promise.resolve(),
    });
    expect(await causeOf(adapter.rename('tmp', 'target'))).toBe(failure);
    expect(attempts).toBe(DEFAULT_RENAME_ATTEMPTS);
    expect(calls).toEqual([]);
  });

  it('TC-41: a non-transient rename error is not retried and the limit is configurable', async () => {
    let attempts = 0;
    const immediate = createNodeFileSystem({
      operations: operations({
        rename: () => {
          attempts += 1;
          return Promise.reject(errorWithCode('ENOENT'));
        },
      }),
      sleep: () => Promise.resolve(),
    });
    await expect(immediate.rename('a', 'b')).rejects.toBeInstanceOf(StorageError);
    expect(attempts).toBe(1);

    attempts = 0;
    const limited = createNodeFileSystem({
      operations: operations({
        rename: () => {
          attempts += 1;
          return Promise.reject(errorWithCode('EPERM'));
        },
      }),
      sleep: () => Promise.resolve(),
      maxRenameAttempts: 2,
    });
    await expect(limited.rename('a', 'b')).rejects.toBeInstanceOf(StorageError);
    expect(attempts).toBe(2);
  });

  it('uses real timers by default for the retry delay', async () => {
    let attempts = 0;
    const adapter = createNodeFileSystem({
      operations: operations({
        rename: () => {
          attempts += 1;
          return attempts === 1 ? Promise.reject(errorWithCode('EPERM')) : Promise.resolve();
        },
      }),
    });
    await expect(adapter.rename('a', 'b')).resolves.toBeUndefined();
    expect(attempts).toBe(2);
  });
});

describe('system clock', () => {
  it('returns the current time', () => {
    const before = Date.now();
    const value = createSystemClock().now().getTime();
    expect(value).toBeGreaterThanOrEqual(before);
    expect(value).toBeLessThanOrEqual(Date.now());
  });
});
