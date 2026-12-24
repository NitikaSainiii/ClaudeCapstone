import * as fsPromises from 'node:fs/promises';
import { StorageError } from './errors.js';
import type { FileSystem } from './types.js';

export interface LowLevelOperations {
  readFile(path: string): Promise<string>;
  writeFile(path: string, data: string): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  copyFile(from: string, to: string): Promise<void>;
  mkdirRecursive(path: string): Promise<void>;
  readdir(path: string): Promise<string[]>;
  removeForce(path: string): Promise<void>;
}

export interface NodeFileSystemOptions {
  readonly operations?: LowLevelOperations;
  readonly sleep?: (milliseconds: number) => Promise<void>;
  readonly maxRenameAttempts?: number;
}

export const DEFAULT_RENAME_ATTEMPTS = 5;
const RENAME_DELAY_MILLISECONDS = 25;
const TRANSIENT_RENAME_CODES: ReadonlySet<string> = new Set(['EPERM', 'EBUSY', 'EACCES']);

const defaultOperations: LowLevelOperations = {
  readFile: (path) => fsPromises.readFile(path, 'utf8'),
  writeFile: (path, data) => fsPromises.writeFile(path, data, 'utf8'),
  rename: (from, to) => fsPromises.rename(from, to),
  copyFile: (from, to) => fsPromises.copyFile(from, to),
  mkdirRecursive: async (path) => {
    await fsPromises.mkdir(path, { recursive: true });
  },
  readdir: (path) => fsPromises.readdir(path),
  removeForce: (path) => fsPromises.rm(path, { force: true }),
};

function defaultSleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function errorCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return typeof error.code === 'string' ? error.code : undefined;
  }
  return undefined;
}

async function guard<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    throw new StorageError(error);
  }
}

export function createNodeFileSystem(options: NodeFileSystemOptions = {}): FileSystem {
  const operations = options.operations ?? defaultOperations;
  const sleep = options.sleep ?? defaultSleep;
  const maxAttempts = options.maxRenameAttempts ?? DEFAULT_RENAME_ATTEMPTS;

  async function renameWithRetry(from: string, to: string): Promise<void> {
    let attempt = 1;
    for (;;) {
      try {
        await operations.rename(from, to);
        return;
      } catch (error) {
        const code = errorCode(error);
        const transient = code !== undefined && TRANSIENT_RENAME_CODES.has(code);
        if (!transient || attempt >= maxAttempts) {
          throw new StorageError(error);
        }
        await sleep(RENAME_DELAY_MILLISECONDS * attempt);
        attempt += 1;
      }
    }
  }

  return {
    async readFile(path) {
      try {
        return await operations.readFile(path);
      } catch (error) {
        if (errorCode(error) === 'ENOENT') {
          return undefined;
        }
        throw new StorageError(error);
      }
    },
    writeFile: (path, data) => guard(() => operations.writeFile(path, data)),
    rename: renameWithRetry,
    copyFile: (from, to) => guard(() => operations.copyFile(from, to)),
    mkdir: (path) => guard(() => operations.mkdirRecursive(path)),
    async list(directory) {
      try {
        return await operations.readdir(directory);
      } catch (error) {
        if (errorCode(error) === 'ENOENT') {
          return [];
        }
        throw new StorageError(error);
      }
    },
    remove: (path) => guard(() => operations.removeForce(path)),
  };
}
