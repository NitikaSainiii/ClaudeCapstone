import type { IncomingHttpHeaders } from 'node:http';
import { PayloadTooLargeError, RouteNotFoundError } from './errors.js';
import { toErrorResponse } from './error-mapping.js';
import { htmlHeaders, jsonHeaders } from './headers.js';
import { renderErrorPage } from './pages.js';
import { parseTarget } from './router.js';
import type { HttpRequest, HttpResponse } from './types.js';

export const MAX_BODY_BYTES = 10240;

const JSON_PATH_PREFIXES = ['/api/', '/receipts/'];
const LOOPBACK_NAMES = ['127.0.0.1', 'localhost'];

export type RequestHandler = (request: HttpRequest) => Promise<HttpResponse>;

export interface IncomingLike extends AsyncIterable<Uint8Array | string> {
  readonly method?: string | undefined;
  readonly url?: string | undefined;
  readonly headers: IncomingHttpHeaders;
  readonly socket: { readonly localPort?: number | undefined };
}

export interface OutgoingLike {
  writeHead(status: number, headers: Record<string, string>): unknown;
  end(body: string): unknown;
}

export function toHttpErrorResponse(error: unknown, path: string): HttpResponse {
  const { status, body } = toErrorResponse(error);
  const extra: Record<string, string> =
    error instanceof PayloadTooLargeError ? { Connection: 'close' } : {};
  const asJson = JSON_PATH_PREFIXES.some((prefix) => path.startsWith(prefix));
  if (asJson) {
    return { status, headers: { ...jsonHeaders(), ...extra }, body: JSON.stringify(body) };
  }
  return {
    status,
    headers: { ...htmlHeaders(), ...extra },
    body: renderErrorPage(body.error.message),
  };
}

export async function readBody(
  stream: AsyncIterable<Uint8Array | string>,
  limit: number = MAX_BODY_BYTES,
): Promise<Uint8Array> {
  const chunks: Buffer[] = [];
  let total = 0;
  const iterator = stream[Symbol.asyncIterator]();
  for (;;) {
    const step = await iterator.next();
    if (step.done === true) {
      return Buffer.concat(chunks);
    }
    const chunk =
      typeof step.value === 'string' ? Buffer.from(step.value) : Buffer.from(step.value);
    total += chunk.length;
    if (total > limit) {
      throw new PayloadTooLargeError();
    }
    chunks.push(chunk);
  }
}

function headerValue(headers: IncomingHttpHeaders, name: string): string | undefined {
  const value = headers[name];
  return Array.isArray(value) ? value.join(', ') : value;
}

export function isAllowedRequest(
  method: string,
  headers: Readonly<Record<string, string | undefined>>,
  port: number | undefined,
): boolean {
  const host = headers['host'];
  if (host === undefined || port === undefined) {
    return false;
  }
  const allowedHosts = LOOPBACK_NAMES.map((name) => `${name}:${port}`);
  if (!allowedHosts.includes(host)) {
    return false;
  }
  const origin = headers['origin'];
  return method === 'GET' || origin === undefined || origin === `http://${host}`;
}

function normaliseHeaders(headers: IncomingHttpHeaders): Record<string, string | undefined> {
  return Object.fromEntries(
    Object.keys(headers).map((name) => [name, headerValue(headers, name)] as const),
  );
}

async function respond(request: IncomingLike, handle: RequestHandler): Promise<HttpResponse> {
  const target = parseTarget(request.url ?? '/');
  try {
    const method = request.method ?? 'GET';
    const headers = normaliseHeaders(request.headers);
    if (!isAllowedRequest(method, headers, request.socket.localPort)) {
      throw new RouteNotFoundError();
    }
    const declared = Number(headers['content-length'] ?? 0);
    if (declared > MAX_BODY_BYTES) {
      throw new PayloadTooLargeError();
    }
    const body = await readBody(request);
    return await handle({ method, path: target.path, query: target.query, headers, body });
  } catch (error) {
    return toHttpErrorResponse(error, target.path);
  }
}

function send(response: OutgoingLike, result: HttpResponse): void {
  response.writeHead(result.status, { ...result.headers });
  response.end(result.body);
}

export function createRequestListener(
  handle: RequestHandler,
): (request: IncomingLike, response: OutgoingLike) => void {
  return (request, response) => {
    respond(request, handle)
      .then((result) => {
        send(response, result);
      })
      .catch(() => {
        send(response, toHttpErrorResponse(undefined, '/api/'));
      });
  };
}
