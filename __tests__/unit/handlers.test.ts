import { describe, expect, it } from 'vitest';
import { CONTENT_SECURITY_POLICY } from '../../src/headers.js';
import type { HttpResponse } from '../../src/types.js';
import { FakeFileSystem } from '../fixtures/fake-file-system.js';
import { FIXED_TIME } from '../fixtures/fixed-clock.js';
import { buildRequest, createTestApp, jsonRequest } from '../fixtures/http-harness.js';
import type { TestApp } from '../fixtures/http-harness.js';

const DATA_DIR = '/shop-data';
const MONSTERA = { name: 'Monstera', category: 'Indoor', price: '12.50', stock: 5 };

async function setup(): Promise<{ app: TestApp; fileSystem: FakeFileSystem }> {
  const fileSystem = new FakeFileSystem();
  return { app: await createTestApp(fileSystem, DATA_DIR), fileSystem };
}

function parse(response: HttpResponse): Record<string, unknown> {
  return JSON.parse(response.body) as Record<string, unknown>;
}

describe('handlers', () => {
  it('TC-148: POST /api/items success', async () => {
    const { app } = await setup();
    const response = await app.handler(
      jsonRequest('POST', '/api/items', { ...MONSTERA, seq: 99, extra: 'x', id: 'ITM-9999' }),
    );
    expect(response.status).toBe(201);
    expect(response.headers['Content-Type']).toBe('application/json; charset=utf-8');
    expect(parse(response)).toEqual({
      item: {
        id: 'ITM-0001',
        name: 'Monstera',
        category: 'Indoor',
        priceCents: 1250,
        price: '$12.50',
        stock: 5,
        description: null,
        createdAt: FIXED_TIME,
      },
    });
    const described = await app.handler(
      jsonRequest('POST', '/api/items', { ...MONSTERA, name: 'Fern', description: 'Green' }),
    );
    expect(described.status).toBe(201);
    expect(JSON.stringify(parse(described))).toContain('"description":"Green"');
    expect(app.service.listItems()).toHaveLength(2);
  });

  it('TC-149: non-JSON content type rejected first', async () => {
    const { app } = await setup();
    await app.handler(jsonRequest('POST', '/api/items', MONSTERA));
    const payloads: readonly [string, unknown][] = [
      ['/api/items', { ...MONSTERA, name: 'Other' }],
      ['/api/orders', { itemId: 'ITM-0001', quantity: 1 }],
      ['/api/ratings', { itemId: 'ITM-0001', value: 5 }],
    ];
    const types: readonly (string | undefined)[] = [
      'text/plain',
      'application/x-www-form-urlencoded',
      'multipart/form-data; boundary=x',
      'application/jsonx',
      '',
      undefined,
    ];
    for (const [target, payload] of payloads) {
      for (const type of types) {
        const headers: Record<string, string> = type === undefined ? {} : { 'content-type': type };
        const response = await app.handler(
          buildRequest('POST', target, { headers, body: JSON.stringify(payload) }),
        );
        expect(response.status).toBe(400);
        expect(parse(response)).toEqual({
          error: { reason: 'UNSUPPORTED_MEDIA_TYPE', message: 'API writes must use JSON.' },
        });
      }
    }
    expect(app.service.listItems()).toHaveLength(1);
    expect(app.service.listItems()[0]?.stock).toBe(5);
    expect(app.service.searchItems('')[0]?.averageRating).toBeUndefined();
  });

  it('TC-150: invalid JSON or non-object body', async () => {
    const { app } = await setup();
    const bodies: (string | Uint8Array)[] = [
      '{',
      '[]',
      '"x"',
      'null',
      '42',
      '',
      new Uint8Array([0xff, 0xfe]),
    ];
    for (const body of bodies) {
      const response = await app.handler(
        buildRequest('POST', '/api/items', {
          headers: { 'content-type': 'application/json' },
          body,
        }),
      );
      expect(response.status).toBe(400);
      expect(parse(response)).toEqual({
        error: { reason: 'INVALID_JSON', message: 'The request body must be valid JSON.' },
      });
    }
  });

  it('TC-151: JSON content type with charset accepted', async () => {
    const { app } = await setup();
    const types = ['application/json; charset=utf-8', 'Application/JSON', ' application/json '];
    let count = 0;
    for (const type of types) {
      count += 1;
      const response = await app.handler(
        buildRequest('POST', '/api/items', {
          headers: { 'content-type': type },
          body: JSON.stringify({ ...MONSTERA, name: `Plant ${count}` }),
        }),
      );
      expect(response.status).toBe(201);
    }
  });

  it('TC-152: POST /api/orders success', async () => {
    const { app, fileSystem } = await setup();
    await app.handler(jsonRequest('POST', '/api/items', MONSTERA));
    const response = await app.handler(
      jsonRequest('POST', '/api/orders', { itemId: 'ITM-0001', quantity: 2 }),
    );
    expect(response.status).toBe(201);
    expect(parse(response)).toEqual({
      order: {
        id: 'ORD-0001',
        itemId: 'ITM-0001',
        itemName: 'Monstera',
        quantity: 2,
        unitPriceCents: 1250,
        totalCents: 2500,
        total: '$25.00',
        createdAt: FIXED_TIME,
      },
      receiptUrl: '/receipts/ORD-0001',
    });
    expect(app.service.listItems()[0]?.stock).toBe(3);
    expect(fileSystem.filePaths().some((file) => file.endsWith('ORD-0001.md'))).toBe(true);
  });

  it('TC-153: order failures', async () => {
    const { app } = await setup();
    await app.handler(jsonRequest('POST', '/api/items', MONSTERA));
    await app.handler(jsonRequest('POST', '/api/items', { ...MONSTERA, name: 'Gone', stock: 0 }));
    const cases: readonly [unknown, number, string, string][] = [
      [
        { itemId: 'ITM-0001', quantity: 6 },
        409,
        'INSUFFICIENT_STOCK',
        'Not enough stock for this order.',
      ],
      [
        { itemId: 'ITM-0002', quantity: 1 },
        409,
        'INSUFFICIENT_STOCK',
        'Not enough stock for this order.',
      ],
      [{ itemId: 'ITM-0099', quantity: 1 }, 404, 'ITEM_NOT_FOUND', 'The item was not found.'],
      [{ itemId: 'nope', quantity: 1 }, 404, 'ITEM_NOT_FOUND', 'The item was not found.'],
      [
        { itemId: 'ITM-0001', quantity: 0 },
        400,
        'VALIDATION_FAILED',
        'The field quantity must be a whole number from 1 to 20.',
      ],
      [{ itemId: 5, quantity: 1 }, 400, 'VALIDATION_FAILED', 'The field itemId must be text.'],
    ];
    for (const [payload, status, reason, message] of cases) {
      const response = await app.handler(jsonRequest('POST', '/api/orders', payload));
      expect(response.status).toBe(status);
      const error = parse(response)['error'] as Record<string, unknown>;
      expect(error['reason']).toBe(reason);
      expect(error['message']).toBe(message);
    }
    expect(app.service.listItems().find((item) => item.seq === 1)?.stock).toBe(5);
  });

  it('TC-154: duplicate item over the handler', async () => {
    const { app } = await setup();
    await app.handler(jsonRequest('POST', '/api/items', MONSTERA));
    const response = await app.handler(
      jsonRequest('POST', '/api/items', { ...MONSTERA, name: ' monstera ' }),
    );
    expect(response.status).toBe(409);
    expect(parse(response)).toEqual({
      error: { reason: 'DUPLICATE_NAME', message: 'An item with this name already exists.' },
    });
    expect(app.service.listItems()).toHaveLength(1);
  });

  it('TC-155: page routes', async () => {
    const { app } = await setup();
    await app.handler(jsonRequest('POST', '/api/items', MONSTERA));
    await app.handler(
      jsonRequest('POST', '/api/items', { ...MONSTERA, name: 'Cactus', category: 'Desert' }),
    );
    const home = await app.handler(buildRequest('GET', '/'));
    expect(home.status).toBe(200);
    expect(home.headers['Content-Type']).toBe('text/html; charset=utf-8');
    expect(home.body).toContain('add-item-form');
    expect(home.body).toContain('<td>Monstera</td>');
    expect(home.body).toContain('<td>Cactus</td>');
    const search = await app.handler(buildRequest('GET', '/search?q=mon'));
    expect(search.status).toBe(200);
    expect(search.body).toContain('<td>Monstera</td>');
    expect(search.body).not.toContain('<td>Cactus</td>');
    expect(search.body).toContain('value="mon"');
    const none = await app.handler(buildRequest('GET', '/search?q=zzz'));
    expect(none.body).toContain('No plants found');
    const script = await app.handler(buildRequest('GET', '/assets/client.js'));
    expect(script.status).toBe(200);
    expect(script.headers['Content-Type']).toBe('application/javascript; charset=utf-8');
    expect(script.headers['X-Content-Type-Options']).toBe('nosniff');
    expect(script.body).toContain('fetch(url');
  });

  it('TC-156: GET /receipts returns plain text', async () => {
    const { app } = await setup();
    await app.handler(jsonRequest('POST', '/api/items', MONSTERA));
    await app.handler(jsonRequest('POST', '/api/orders', { itemId: 'ITM-0001', quantity: 2 }));
    const response = await app.handler(buildRequest('GET', '/receipts/ORD-0001'));
    expect(response.status).toBe(200);
    expect(response.headers['Content-Type']).toBe('text/plain; charset=utf-8');
    expect(response.headers['X-Content-Type-Options']).toBe('nosniff');
    expect(response.headers['Content-Disposition']).toBeUndefined();
    expect(response.body).toBe(await app.service.getReceipt('ORD-0001'));
    expect(response.body).toContain('| Total | $25.00 |');
  });

  it('TC-157: receipt 404 bodies are identical', async () => {
    const { app, fileSystem } = await setup();
    fileSystem.seedFile('/shop-data/receipts/ORD-0007.md', 'stray');
    const targets = [
      '/receipts/ORD-9999',
      '/receipts/ORD-0007',
      '/receipts/..',
      '/receipts/%2e%2e',
      '/receipts/..%2Fshop.json',
      '/receipts/ORD-1',
    ];
    const responses = await Promise.all(
      targets.map((target) => app.handler(buildRequest('GET', target))),
    );
    for (const response of responses) {
      expect(response.status).toBe(404);
      expect(response.body).toBe(responses[0]?.body);
      expect(response.headers).toEqual(responses[0]?.headers);
    }
    expect(parse(responses[0] as HttpResponse)).toEqual({
      error: { reason: 'ORDER_NOT_FOUND', message: 'The order was not found.' },
    });
  });

  it('TC-158: POST /api/ratings', async () => {
    const { app } = await setup();
    await app.handler(jsonRequest('POST', '/api/items', MONSTERA));
    const first = await app.handler(
      jsonRequest('POST', '/api/ratings', { itemId: 'ITM-0001', value: 5 }),
    );
    expect(first.status).toBe(201);
    const second = await app.handler(
      jsonRequest('POST', '/api/ratings', { itemId: 'ITM-0001', value: '4' }),
    );
    expect(second.status).toBe(201);
    expect(parse(second)).toEqual({
      rating: { itemId: 'ITM-0001', value: 4, createdAt: FIXED_TIME },
      averageRating: '4.5',
    });
    const invalid = await app.handler(
      jsonRequest('POST', '/api/ratings', { itemId: 'ITM-0001', value: 6 }),
    );
    expect(invalid.status).toBe(400);
    expect(parse(invalid)).toEqual({
      error: {
        reason: 'VALIDATION_FAILED',
        message: 'The field value must be a whole number from 1 to 5.',
        field: 'value',
        rule: 'must_be_whole_number_1_to_5',
      },
    });
    const unknown = await app.handler(
      jsonRequest('POST', '/api/ratings', { itemId: 'ITM-0042', value: 3 }),
    );
    expect(unknown.status).toBe(404);
    expect(app.service.searchItems('')[0]?.averageRating).toBe(4.5);

    await app.handler(jsonRequest('POST', '/api/items', { ...MONSTERA, name: 'Fern', stock: 0 }));
    expect(app.service.searchItems('Fern')).toHaveLength(0);
    const hidden = await app.handler(
      jsonRequest('POST', '/api/ratings', { itemId: 'ITM-0002', value: 5 }),
    );
    expect(hidden.status).toBe(201);
    expect(parse(hidden)).toEqual({
      rating: { itemId: 'ITM-0002', value: 5, createdAt: FIXED_TIME },
      averageRating: '5.0',
    });
  });

  it('TC-159: every HTML response has CSP and nosniff', async () => {
    const { app } = await setup();
    await app.handler(jsonRequest('POST', '/api/items', MONSTERA));
    const expected =
      "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; " +
      "form-action 'self'; base-uri 'none'; frame-ancestors 'none'";
    expect(CONTENT_SECURITY_POLICY).toBe(expected);
    const targets = ['/', '/search', '/search?q=mon', '/search?q=zzz', '/nope', '/%E0%A4%A'];
    for (const target of targets) {
      const response = await app.handler(buildRequest('GET', target));
      expect(response.headers['Content-Type']).toBe('text/html; charset=utf-8');
      expect(response.headers['Content-Security-Policy']).toBe(expected);
      expect(response.headers['X-Content-Type-Options']).toBe('nosniff');
    }
    const post = await app.handler(buildRequest('POST', '/'));
    expect(post.headers['Content-Security-Policy']).toBe(expected);
  });

  it('TC-160: storage failure body is fixed', async () => {
    const { app, fileSystem } = await setup();
    await app.handler(jsonRequest('POST', '/api/items', MONSTERA));
    fileSystem.injectFault('write', { error: new Error('C:\\secret\\shop.json'), times: 10 });
    const response = await app.handler(
      jsonRequest('POST', '/api/items', { ...MONSTERA, name: 'Fern' }),
    );
    expect(response.status).toBe(500);
    expect(parse(response)).toEqual({
      error: { reason: 'STORAGE_FAILURE', message: 'The data could not be saved.' },
    });
    expect(response.body).not.toContain('secret');
    expect(app.logger.events).toContain('SAVE_FAILED');
    expect(app.service.listItems()).toHaveLength(1);
  });

  it('TC-161: script name never echoed', async () => {
    const { app } = await setup();
    const response = await app.handler(
      jsonRequest('POST', '/api/items', {
        ...MONSTERA,
        name: '<script>alert(1)</script>',
        price: '1e2',
      }),
    );
    expect(response.status).toBe(400);
    expect(response.body).not.toContain('script');
    expect(response.body).not.toContain('alert');
    const path = await app.handler(buildRequest('GET', '/%3Cscript%3Ealert(1)%3C%2Fscript%3E'));
    expect(path.status).toBe(404);
    expect(path.body).not.toContain('<script');
    expect(path.body).not.toContain('alert');
    const api = await app.handler(buildRequest('GET', '/api/%3Cscript%3E'));
    expect(api.body).not.toContain('script');
  });
});
