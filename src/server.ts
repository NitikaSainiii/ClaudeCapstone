import * as http from 'node:http';
import * as path from 'node:path';
import process from 'node:process';
import { LISTEN_HOST, parseConfig } from './config.js';
import { createDatabaseStore } from './database-store.js';
import { createHandler } from './handlers.js';
import { createRequestListener } from './http-adapter.js';
import { createNodeFileSystem } from './node-file-system.js';
import { createReceiptStore } from './receipt-store.js';
import { createShopService } from './shop-service.js';
import { createSystemClock } from './system-clock.js';
import type { Logger } from './types.js';

const EXIT_FAILURE = 1;
const MESSAGE_PREFIX = 'leaf-and-pot';

const MESSAGES = {
  CONFIG_INVALID: 'CONFIG_INVALID',
  STARTUP_FAILED: 'STARTUP_FAILED',
  BIND_FAILED: 'BIND_FAILED',
  UNEXPECTED_ERROR: 'UNEXPECTED_ERROR',
  LISTENING: 'LISTENING',
  STOPPED: 'STOPPED',
} as const;

type Message = (typeof MESSAGES)[keyof typeof MESSAGES];

function writeLine(text: string): void {
  process.stderr.write(`${MESSAGE_PREFIX}: ${text}\n`);
}

function fail(message: Message): never {
  writeLine(message);
  process.exit(EXIT_FAILURE);
}

const logger: Logger = {
  log: (event) => {
    writeLine(event);
  },
};

function listen(server: http.Server, port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, LISTEN_HOST, () => {
      server.off('error', reject);
      resolve();
    });
  });
}

function closeServer(server: http.Server): Promise<void> {
  return new Promise((resolve) => {
    server.close(() => {
      resolve();
    });
    server.closeIdleConnections();
  });
}

async function main(): Promise<void> {
  let config;
  try {
    config = parseConfig(process.env, process.cwd());
  } catch {
    return fail(MESSAGES.CONFIG_INVALID);
  }

  const clock = createSystemClock();
  const fileSystem = createNodeFileSystem();
  const receiptsDir = path.join(config.dataDir, 'receipts');
  const receiptStore = createReceiptStore(fileSystem, receiptsDir);
  const databaseStore = createDatabaseStore({
    fileSystem,
    clock,
    logger,
    receiptStore,
    dataDir: config.dataDir,
  });

  let service;
  try {
    await fileSystem.mkdir(config.dataDir);
    await fileSystem.mkdir(receiptsDir);
    service = await createShopService({ databaseStore, receiptStore, clock });
  } catch {
    return fail(MESSAGES.STARTUP_FAILED);
  }

  const server = http.createServer(createRequestListener(createHandler({ service })));
  try {
    await listen(server, config.port);
  } catch {
    return fail(MESSAGES.BIND_FAILED);
  }
  writeLine(MESSAGES.LISTENING);

  let stopping = false;
  const shutdown = (): void => {
    if (stopping) {
      return;
    }
    stopping = true;
    closeServer(server)
      .then(() => service.drain())
      .then(() => {
        writeLine(MESSAGES.STOPPED);
        process.exit(0);
      })
      .catch(() => {
        fail(MESSAGES.UNEXPECTED_ERROR);
      });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

process.on('unhandledRejection', () => {
  fail(MESSAGES.UNEXPECTED_ERROR);
});
process.on('uncaughtException', () => {
  fail(MESSAGES.UNEXPECTED_ERROR);
});

main().catch(() => {
  fail(MESSAGES.UNEXPECTED_ERROR);
});
