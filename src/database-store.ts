import * as nodePath from 'node:path';
import { emptyDatabase, parseDatabaseText, serialiseDatabase } from './database-parse.js';
import { StorageError } from './errors.js';
import type { ReceiptStore } from './receipt-store.js';
import type { Clock, Database, FileSystem, LoadResult, Logger } from './types.js';

export interface DatabaseStore {
  load(): Promise<LoadResult>;
  save(database: Database): Promise<void>;
}

export interface DatabaseStoreDependencies {
  readonly fileSystem: FileSystem;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly receiptStore: ReceiptStore;
  readonly dataDir: string;
}

const DATA_FILE = 'shop.json';
const TEMP_FILE = 'shop.json.tmp';
const BACKUP_PREFIX = 'shop.json.corrupt-';

function backupSuffix(date: Date): string {
  return date.toISOString().replace(/[-:.]/g, '');
}

export function createDatabaseStore(dependencies: DatabaseStoreDependencies): DatabaseStore {
  const { fileSystem, clock, logger, receiptStore, dataDir } = dependencies;
  const dataPath = nodePath.join(dataDir, DATA_FILE);
  const tempPath = nodePath.join(dataDir, TEMP_FILE);
  let backupPending = false;

  async function readText(): Promise<string | undefined> {
    try {
      return await fileSystem.readFile(dataPath);
    } catch (error) {
      logger.log('LOAD_UNREADABLE');
      throw error instanceof StorageError ? error : new StorageError(error);
    }
  }

  async function startingDatabase(): Promise<Database> {
    try {
      return emptyDatabase((await receiptStore.highestNumber()) + 1);
    } catch (error) {
      logger.log('LOAD_UNREADABLE');
      throw error instanceof StorageError ? error : new StorageError(error);
    }
  }

  async function backupCorruptFile(): Promise<void> {
    const backupPath = nodePath.join(dataDir, `${BACKUP_PREFIX}${backupSuffix(clock.now())}`);
    try {
      await fileSystem.copyFile(dataPath, backupPath);
    } catch (error) {
      logger.log('BACKUP_FAILED');
      throw new StorageError(error);
    }
    backupPending = false;
  }

  async function writeAtomically(database: Database): Promise<void> {
    try {
      await fileSystem.mkdir(dataDir);
      await fileSystem.writeFile(tempPath, serialiseDatabase(database));
      await fileSystem.rename(tempPath, dataPath);
    } catch (error) {
      logger.log('SAVE_FAILED');
      throw error instanceof StorageError ? error : new StorageError(error);
    }
  }

  return {
    async load() {
      const text = await readText();
      if (text !== undefined) {
        try {
          return { database: parseDatabaseText(text), corrupt: false };
        } catch {
          backupPending = true;
          logger.log('CORRUPT_DATA_FILE');
          return { database: await startingDatabase(), corrupt: true };
        }
      }
      return { database: await startingDatabase(), corrupt: false };
    },
    async save(database) {
      if (backupPending) {
        await backupCorruptFile();
      }
      await writeAtomically(database);
    },
  };
}
