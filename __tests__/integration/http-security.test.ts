import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CONTENT_SECURITY_POLICY } from '../../src/headers.js';
import { call, createDiskTestApp, postJson, startServer } from '../fixtures/http-harness.js';
import type { CallResult, RunningServer } from '../fixtures/http-harness.js';

const MONSTERA = { name: 'Monstera', category: 'Indoor', price: '12.50', stock: 5 };
const XSS = '<img src=x onerror=alert(1)>';

describe('HTTP security', () => {
  let root = '';
  let dataDir = '';
  let server: RunningServer;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'leaf-security-'));
    dataDir = path.join(root, 'data');
    const app = await createDiskTestApp(dataDir);
    server = await startServer(app.handler);
  });

  afterEach(async () => {
    await server.close();
    await fs.rm(root, { recursive: true, force: true });
  });

  function errorOf(result: CallResult): Record<string, unknown> {
    return (JSON.parse(result.body) as { error: Record<string, unknown> }).error;
  }

  async function itemCount(): Promise<number> {
    const html = (await call(server.port, '/')).body;
    return html.includes('No plants yet') ? 0 : (html.match(/<tr><td>/g) ?? []).length;
  }

  it('TC-172: CSP and nosniff on every HTML response', async () => {
    await postJson(server.port, '/api/items', MONSTERA);
    const results = [
      await call(server.port, '/'),
      await call(server.port, '/search'),
      await call(server.port, '/search?q=zzz'),
      await call(server.port, '/nope'),
      await call(server.port, '/%E0%A4%A'),
      await call(server.port, '/', { method: 'POST' }),
      await call(server.port, '/', { headers: { Host: 'evil.test' } }),
    ];
    for (const result of results) {
      expect(result.headers['content-type']).toBe('text/html; charset=utf-8');
      expect(result.headers['content-security-policy']).toBe(CONTENT_SECURITY_POLICY);
      expect(result.headers['content-security-policy']).toContain("connect-src 'self'");
      expect(result.headers['content-security-policy']).toContain("frame-ancestors 'none'");
      expect(result.headers['x-content-type-options']).toBe('nosniff');
    }
    expect(results.map((result) => result.status)).toEqual([200, 200, 200, 404, 404, 404, 404]);
  });

  it('TC-173: stored XSS name is escaped', async () => {
    const created = await postJson(server.port, '/api/items', {
      ...MONSTERA,
      name: XSS,
      category: XSS,
      description: XSS,
    });
    expect(created.status).toBe(201);
    for (const target of ['/', '/search', '/search?q=img']) {
      const html = (await call(server.port, target)).body;
      expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
      expect(html).not.toContain('<img');
    }
    const echoed = (await call(server.port, `/search?q=${encodeURIComponent(XSS)}`)).body;
    expect(echoed).not.toContain('<img');
    expect(echoed).toContain('value="&lt;img src=x onerror=alert(1)&gt;"');
  });

  it('TC-174: body limit and media type', async () => {
    const big = JSON.stringify({ ...MONSTERA, description: 'd'.repeat(10300) });
    const tooLarge = await call(server.port, '/api/items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: big,
    });
    expect(tooLarge.status).toBe(413);
    expect(errorOf(tooLarge)['reason']).toBe('PAYLOAD_TOO_LARGE');
    const text = await call(server.port, '/api/items', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(MONSTERA),
    });
    expect(text.status).toBe(400);
    expect(errorOf(text)['reason']).toBe('UNSUPPORTED_MEDIA_TYPE');
    const form = await call(server.port, '/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'itemId=ITM-0001&quantity=1',
    });
    expect(errorOf(form)['reason']).toBe('UNSUPPORTED_MEDIA_TYPE');
    expect(await itemCount()).toBe(0);
  });

  it('TC-175: no leaks in error bodies', async () => {
    const validation = await postJson(server.port, '/api/items', {
      ...MONSTERA,
      name: '<script>alert(1)</script>',
      price: '1e2',
    });
    expect(validation.status).toBe(400);
    expect(validation.body).not.toContain('script');
    expect(validation.body).not.toContain('alert');

    await fs.writeFile(dataDir, 'not a directory');
    const storage = await postJson(server.port, '/api/items', MONSTERA);
    expect(storage.status).toBe(500);
    expect(errorOf(storage)).toEqual({
      reason: 'STORAGE_FAILURE',
      message: 'The data could not be saved.',
    });
    for (const text of [storage.body, validation.body]) {
      expect(text).not.toContain(root);
      expect(text).not.toContain(os.tmpdir());
      expect(text).not.toMatch(/\bat\s.+\(/);
      expect(text).not.toContain('ENOTDIR');
      expect(text).not.toContain('EEXIST');
    }
  });

  it('TC-176: foreign Host or Origin rejected', async () => {
    const foreignHost = await postJson(server.port, '/api/items', MONSTERA, { Host: 'evil.test' });
    expect(foreignHost.status).toBe(404);
    expect(errorOf(foreignHost)['reason']).toBe('ROUTE_NOT_FOUND');
    const foreignOrigin = await postJson(server.port, '/api/items', MONSTERA, {
      Origin: 'http://evil.test',
    });
    expect(foreignOrigin.status).toBe(404);
    const rebinding = await postJson(server.port, '/api/items', MONSTERA, {
      Host: `evil.test:${server.port}`,
    });
    expect(rebinding.status).toBe(404);
    expect(foreignOrigin.headers['access-control-allow-origin']).toBeUndefined();
    expect(await itemCount()).toBe(0);
    const sameOrigin = await postJson(server.port, '/api/items', MONSTERA, {
      Origin: `http://127.0.0.1:${server.port}`,
    });
    expect(sameOrigin.status).toBe(201);
    const localhost = await postJson(
      server.port,
      '/api/items',
      { ...MONSTERA, name: 'Fern' },
      {
        Host: `localhost:${server.port}`,
        Origin: `http://localhost:${server.port}`,
      },
    );
    expect(localhost.status).toBe(201);
  });

  it('TC-177: receipt path traversal rejected', async () => {
    await postJson(server.port, '/api/items', MONSTERA);
    await postJson(server.port, '/api/orders', { itemId: 'ITM-0001', quantity: 1 });
    await fs.writeFile(path.join(dataDir, 'secret.md'), 'TOP-SECRET-CONTENT');
    const targets = [
      '/receipts/..%2f..%2fpackage.json',
      '/receipts/%2e%2e',
      '/receipts/..',
      '/receipts/ORD-0001/../x',
      '/receipts/..%5cshop.json',
      '/receipts/%2e%2e%2fsecret',
      '/receipts/ORD-0001%2F..%2F..%2Fsecret.md',
      '/receipts/%E0%A4%A',
    ];
    for (const target of targets) {
      const result = await call(server.port, target);
      expect(result.status).toBe(404);
      expect(['ORDER_NOT_FOUND', 'ROUTE_NOT_FOUND']).toContain(errorOf(result)['reason']);
      expect(result.body).not.toContain('TOP-SECRET');
      expect(result.body).not.toContain('Monstera');
    }
  });

  it('TC-178: uniform error shape everywhere', async () => {
    await postJson(server.port, '/api/items', MONSTERA);
    const results: CallResult[] = [
      await postJson(server.port, '/api/items', { ...MONSTERA, price: 'x' }),
      await call(server.port, '/api/nope'),
      await postJson(server.port, '/api/orders', { itemId: 'ITM-0001', quantity: 9 }),
      await call(server.port, '/api/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: 'x'.repeat(10241),
      }),
      await call(server.port, '/api/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{',
      }),
    ];
    await fs.rm(dataDir, { recursive: true, force: true });
    await fs.writeFile(dataDir, 'blocker');
    results.push(await postJson(server.port, '/api/items', { ...MONSTERA, name: 'Fern' }));
    expect(results.map((result) => result.status)).toEqual([400, 404, 409, 413, 400, 500]);
    for (const result of results) {
      expect(result.headers['content-type']).toBe('application/json; charset=utf-8');
      const error = errorOf(result);
      expect(typeof error['reason']).toBe('string');
      expect(typeof error['message']).toBe('string');
      const keys = Object.keys(error).sort();
      expect(keys).toEqual(
        error['reason'] === 'VALIDATION_FAILED'
          ? ['field', 'message', 'reason', 'rule']
          : ['message', 'reason'],
      );
    }
  });
});
