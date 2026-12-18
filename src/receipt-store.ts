import * as nodePath from 'node:path';
import { OrderNotFoundError, StorageError } from './errors.js';
import type { FileSystem } from './types.js';
import { isOrderId } from './validation.js';

export interface ReceiptStore {
  write(orderId: string, text: string): Promise<void>;
  read(orderId: string): Promise<string | undefined>;
  remove(orderId: string): Promise<void>;
  highestNumber(): Promise<number>;
}

export interface PathApi {
  join(...segments: string[]): string;
  resolve(...segments: string[]): string;
  relative(from: string, to: string): string;
  isAbsolute(path: string): boolean;
}

const RECEIPT_FILE = /^ORD-([0-9]{4,12})\.md$/;

export function isContained(pathApi: PathApi, directory: string, target: string): boolean {
  const relative = pathApi.relative(pathApi.resolve(directory), pathApi.resolve(target));
  return relative !== '' && !relative.startsWith('..') && !pathApi.isAbsolute(relative);
}

async function wrapped<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    throw error instanceof StorageError ? error : new StorageError(error);
  }
}

export function createReceiptStore(
  fileSystem: FileSystem,
  receiptsDir: string,
  pathApi: PathApi = nodePath,
): ReceiptStore {
  function receiptPath(orderId: string): string {
    if (!isOrderId(orderId)) {
      throw new OrderNotFoundError();
    }
    const target = pathApi.join(receiptsDir, `${orderId}.md`);
    if (!isContained(pathApi, receiptsDir, target)) {
      throw new OrderNotFoundError();
    }
    return target;
  }

  return {
    async write(orderId, text) {
      const target = receiptPath(orderId);
      await wrapped(async () => {
        await fileSystem.mkdir(receiptsDir);
        await fileSystem.writeFile(target, text);
      });
    },
    async read(orderId) {
      const target = receiptPath(orderId);
      return await wrapped(() => fileSystem.readFile(target));
    },
    async remove(orderId) {
      const target = receiptPath(orderId);
      try {
        await fileSystem.remove(target);
      } catch {
        return;
      }
    },
    async highestNumber() {
      const names = await wrapped(() => fileSystem.list(receiptsDir));
      let highest = 0;
      for (const name of names) {
        const match = RECEIPT_FILE.exec(name);
        const digits = match?.[1];
        if (digits !== undefined) {
          highest = Math.max(highest, Number(digits));
        }
      }
      return highest;
    },
  };
}
