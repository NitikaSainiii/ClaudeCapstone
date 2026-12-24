import { describe, expect, it } from 'vitest';
import { PayloadTooLargeError } from '../../src/errors.js';
import {
  MAX_BODY_BYTES,
  createRequestListener,
  isAllowedRequest,
  readBody,
  toHttpErrorResponse,
} from '../../src/http-adapter.js';
import type { IncomingLike, OutgoingLike } from '../../src/http-adapter.js';
import type { HttpRequest, HttpResponse } from '../../src/types.js';

const PORT = 3123;

interface Pull {
  pulled: number;
}

function chunked(sizes: readonly number[], pull: Pull = { pulled: 0 }): AsyncIterable<Uint8Array> {
  return {
    [Symbol.asyncIterator]() {
      let index = 0;
      return {
        next(): Promise<IteratorResult<Uint8Array>> {
          const size = sizes[index];
          index += 1;
          if (size === undefined) {
            return Promise.resolve({ done: true, value: undefined });
          }
          pull.pulled += 1;
          return Promise.resolve({ done: false, value: new Uint8Array(size).fill(97) });
        },
      };
    },
  };
}

function incoming(
  overrides: Partial<{
    method: string;
    url: string;
    headers: Record<string, string | string[] | undefined>;
    body: AsyncIterable<Uint8Array | string>;
    port: number | undefined;
  }> = {},
): IncomingLike {
  const body = overrides.body ?? chunked([]);
  return {
    method: overrides.method ?? 'GET',
    url: overrides.url ?? '/',
    headers: overrides.headers ?? { host: `127.0.0.1:${PORT}` },
    socket: { localPort: 'port' in overrides ? overrides.port : PORT },
    [Symbol.asyncIterator]: () => body[Symbol.asyncIterator](),
  };
}

class FakeOutgoing implements OutgoingLike {
  status = 0;
  headers: Record<string, string> = {};
  body: string | undefined;
  failWrites = 0;
  private resolveDone: () => void = () => undefined;
  readonly done = new Promise<void>((resolve) => {
    this.resolveDone = resolve;
  });

  writeHead(status: number, headers: Record<string, string>): void {
    if (this.failWrites > 0) {
      this.failWrites -= 1;
      throw new Error('write failed');
    }
    this.status = status;
    this.headers = headers;
  }

  end(body: string): void {
    this.body = body;
    this.resolveDone();
  }
}

const OK_RESPONSE: HttpResponse = {
  status: 200,
  headers: { 'Content-Type': 'text/plain' },
  body: 'ok',
};

async function serve(
  request: IncomingLike,
  handle: (request: HttpRequest) => Promise<HttpResponse> = () => Promise.resolve(OK_RESPONSE),
): Promise<FakeOutgoing> {
  const response = new FakeOutgoing();
  createRequestListener(handle)(request, response);
  await response.done;
  return response;
}

describe('http adapter', () => {
  it('TC-143: body over 10,240 bytes gives 413', async () => {
    const pull: Pull = { pulled: 0 };
    let handled = false;
    const response = await serve(
      incoming({
        method: 'POST',
        url: '/api/items',
        headers: { host: `127.0.0.1:${PORT}` },
        body: chunked([5000, 5000, 241, 1000, 1000, 1000], pull),
      }),
      () => {
        handled = true;
        return Promise.resolve(OK_RESPONSE);
      },
    );
    expect(response.status).toBe(413);
    expect(JSON.parse(response.body ?? '')).toEqual({
      error: { reason: 'PAYLOAD_TOO_LARGE', message: 'The request body is larger than 10 KB.' },
    });
    expect(response.headers['Content-Type']).toBe('application/json; charset=utf-8');
    expect(response.headers['Connection']).toBe('close');
    expect(handled).toBe(false);
    expect(pull.pulled).toBe(3);
    await expect(readBody(chunked([10241]))).rejects.toBeInstanceOf(PayloadTooLargeError);

    const early = await serve(
      incoming({
        method: 'POST',
        url: '/api/items',
        headers: { host: `127.0.0.1:${PORT}`, 'content-length': '10241' },
        body: { [Symbol.asyncIterator]: () => ({ next: () => Promise.reject(new Error('read')) }) },
      }),
    );
    expect(early.status).toBe(413);
  });

  it('TC-144: body of exactly 10,240 bytes accepted', async () => {
    const seen: HttpRequest[] = [];
    const response = await serve(
      incoming({
        method: 'POST',
        url: '/api/items?x=1',
        headers: { host: `localhost:${PORT}`, 'content-length': '10240', 'x-multi': ['a', 'b'] },
        body: chunked([4096, 4096, 2048]),
      }),
      (request) => {
        seen.push(request);
        return Promise.resolve(OK_RESPONSE);
      },
    );
    expect(response.status).toBe(200);
    expect(response.body).toBe('ok');
    expect(seen[0]?.body).toHaveLength(MAX_BODY_BYTES);
    expect(seen[0]?.path).toBe('/api/items');
    expect(seen[0]?.query.get('x')).toBe('1');
    expect(seen[0]?.headers['x-multi']).toBe('a, b');
    const text = await readBody(
      (async function* () {
        yield 'abc';
        yield new Uint8Array([100]);
      })(),
    );
    expect(Buffer.from(text).toString()).toBe('abcd');
  });

  it('TC-145: Host allow-list', async () => {
    const hosts: readonly [string | undefined, number][] = [
      [`127.0.0.1:${PORT}`, 200],
      [`localhost:${PORT}`, 200],
      ['evil.test', 404],
      [`evil.test:${PORT}`, 404],
      ['127.0.0.1:1', 404],
      ['127.0.0.1', 404],
      [undefined, 404],
    ];
    for (const [host, status] of hosts) {
      const headers: Record<string, string | undefined> = host === undefined ? {} : { host };
      const response = await serve(incoming({ headers }));
      expect(response.status).toBe(status);
      if (status === 404) {
        expect(response.body).toContain('The page was not found.');
        expect(response.headers['Content-Type']).toBe('text/html; charset=utf-8');
      }
    }
    const unknownPort = await serve(incoming({ port: undefined }));
    expect(unknownPort.status).toBe(404);
    const apiPath = await serve(incoming({ url: '/api/items', headers: { host: 'evil.test' } }));
    expect(JSON.parse(apiPath.body ?? '')).toEqual({
      error: { reason: 'ROUTE_NOT_FOUND', message: 'The page was not found.' },
    });
  });

  it('TC-146: foreign Origin rejected on writes', async () => {
    const origins: readonly [string | undefined, number][] = [
      ['http://evil.test', 404],
      ['null', 404],
      [`http://127.0.0.1:${PORT}`, 200],
      [undefined, 200],
    ];
    for (const target of ['/api/items', '/api/orders', '/api/ratings']) {
      for (const [origin, status] of origins) {
        const headers: Record<string, string | undefined> = { host: `127.0.0.1:${PORT}` };
        if (origin !== undefined) {
          headers['origin'] = origin;
        }
        const response = await serve(incoming({ method: 'POST', url: target, headers }));
        expect(response.status).toBe(status);
        expect(Object.keys(response.headers).some((name) => /^access-control-/i.test(name))).toBe(
          false,
        );
      }
    }
    expect(
      isAllowedRequest('GET', { host: `localhost:${PORT}`, origin: 'http://x.test' }, PORT),
    ).toBe(true);
    expect(
      isAllowedRequest(
        'POST',
        { host: `localhost:${PORT}`, origin: `http://localhost:${PORT}` },
        PORT,
      ),
    ).toBe(true);
  });

  it('TC-147: any throw becomes a uniform response', async () => {
    const response = await serve(incoming({ url: '/api/items' }), () => {
      throw new Error('C:\\secret\\path stack trace');
    });
    expect(response.status).toBe(500);
    expect(JSON.parse(response.body ?? '')).toEqual({
      error: { reason: 'STORAGE_FAILURE', message: 'The data could not be saved.' },
    });
    expect(response.body).not.toContain('secret');

    const rejected = await serve(incoming({ url: '/' }), () => Promise.reject(new Error('x')));
    expect(rejected.status).toBe(500);
    expect(rejected.body).toContain('The data could not be saved.');

    const flaky = new FakeOutgoing();
    flaky.failWrites = 1;
    createRequestListener(() => Promise.resolve(OK_RESPONSE))(incoming(), flaky);
    await flaky.done;
    expect(flaky.status).toBe(500);

    const noUrl: IncomingLike = {
      headers: { host: `127.0.0.1:${PORT}` },
      socket: { localPort: PORT },
      [Symbol.asyncIterator]: () => chunked([])[Symbol.asyncIterator](),
    };
    const plain = await serve(noUrl);
    expect(plain.status).toBe(200);
    expect(toHttpErrorResponse(undefined, '/x').status).toBe(500);
  });
});
