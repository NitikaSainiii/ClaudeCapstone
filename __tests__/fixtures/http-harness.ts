import * as http from 'node:http';
import * as path from 'node:path';
import { createDatabaseStore } from '../../src/database-store.js';
import { createHandler } from '../../src/handlers.js';
import { createRequestListener } from '../../src/http-adapter.js';
import type { RequestHandler } from '../../src/http-adapter.js';
import { parseTarget } from '../../src/router.js';
import { createNodeFileSystem } from '../../src/node-file-system.js';
import { createReceiptStore } from '../../src/receipt-store.js';
import { createShopService } from '../../src/shop-service.js';
import type { ShopService } from '../../src/shop-service.js';
import type { FileSystem, HttpRequest } from '../../src/types.js';
import { createRecordingLogger } from './builders.js';
import type { RecordingLogger } from './builders.js';
import { createFixedClock } from './fixed-clock.js';
import type { FixedClock } from './fixed-clock.js';

export const JSON_TYPE = 'application/json';

export interface TestApp {
  readonly handler: RequestHandler;
  readonly service: ShopService;
  readonly clock: FixedClock;
  readonly logger: RecordingLogger;
}

export async function createTestApp(fileSystem: FileSystem, dataDir: string): Promise<TestApp> {
  const clock = createFixedClock();
  const logger = createRecordingLogger();
  const receiptStore = createReceiptStore(fileSystem, path.join(dataDir, 'receipts'));
  const databaseStore = createDatabaseStore({
    fileSystem,
    clock,
    logger,
    receiptStore,
    dataDir,
  });
  const service = await createShopService({ databaseStore, receiptStore, clock });
  return { handler: createHandler({ service }), service, clock, logger };
}

export function createDiskTestApp(dataDir: string): Promise<TestApp> {
  return createTestApp(createNodeFileSystem({ sleep: () => Promise.resolve() }), dataDir);
}

export interface RequestOptions {
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: string | Uint8Array;
}

export function buildRequest(
  method: string,
  target: string,
  options: RequestOptions = {},
): HttpRequest {
  const { path: requestPath, query } = parseTarget(target);
  const body = options.body ?? '';
  return {
    method,
    path: requestPath,
    query,
    headers: options.headers ?? {},
    body: typeof body === 'string' ? new TextEncoder().encode(body) : body,
  };
}

export function jsonRequest(method: string, target: string, payload: unknown): HttpRequest {
  return buildRequest(method, target, {
    headers: { 'content-type': JSON_TYPE },
    body: JSON.stringify(payload),
  });
}

export interface RunningServer {
  readonly port: number;
  close(): Promise<void>;
}

export async function startServer(handler: RequestHandler): Promise<RunningServer> {
  const server = http.createServer(createRequestListener(handler));
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('unexpected address');
  }
  return {
    port: address.port,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => {
          resolve();
        });
      }),
  };
}

export interface CallResult {
  readonly status: number;
  readonly headers: http.IncomingHttpHeaders;
  readonly body: string;
}

export interface CallOptions {
  readonly method?: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: string;
}

export function call(port: number, target: string, options: CallOptions = {}): Promise<CallResult> {
  return new Promise((resolve, reject) => {
    const request = http.request(
      {
        host: '127.0.0.1',
        port,
        path: target,
        method: options.method ?? 'GET',
        headers: { ...options.headers },
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => {
          resolve({
            status: response.statusCode ?? 0,
            headers: response.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      },
    );
    request.on('error', reject);
    request.end(options.body);
  });
}

export function postJson(
  port: number,
  target: string,
  payload: unknown,
  headers: Readonly<Record<string, string>> = {},
): Promise<CallResult> {
  return call(port, target, {
    method: 'POST',
    headers: { 'Content-Type': JSON_TYPE, ...headers },
    body: JSON.stringify(payload),
  });
}
