import { describe, expect, it } from 'vitest';
import { parseTarget, resolveRoute } from '../../src/router.js';
import type { Route } from '../../src/router.js';

function route(method: string, target: string): Route {
  const { path, query } = parseTarget(target);
  return resolveRoute({ method, path, query });
}

describe('router', () => {
  it('TC-139: route table R1 to R7', () => {
    expect(route('GET', '/')).toEqual({ kind: 'add-item-page' });
    expect(route('GET', '/search?q=mon')).toEqual({ kind: 'search-page', query: 'mon' });
    expect(route('GET', '/assets/client.js')).toEqual({ kind: 'client-script' });
    expect(route('POST', '/api/items')).toEqual({ kind: 'create-item' });
    expect(route('POST', '/api/orders')).toEqual({ kind: 'create-order' });
    expect(route('GET', '/receipts/ORD-0001')).toEqual({ kind: 'receipt', orderId: 'ORD-0001' });
    expect(route('POST', '/api/ratings')).toEqual({ kind: 'create-rating' });
    expect(route('GET', '/receipts/ORD-123456789012')).toEqual({
      kind: 'receipt',
      orderId: 'ORD-123456789012',
    });
  });

  it('TC-140: unknown routes and bad encoding', () => {
    const unknown: Route = { kind: 'route-not-found' };
    expect(route('DELETE', '/')).toEqual(unknown);
    expect(route('GET', '/nope')).toEqual(unknown);
    expect(route('GET', '/receipts/%E0%A4%A')).toEqual(unknown);
    expect(route('GET', '/%E0%A4%A')).toEqual(unknown);
    expect(route('GET', '/api/items')).toEqual(unknown);
    expect(route('POST', '/')).toEqual(unknown);
    expect(route('POST', '/api/other')).toEqual(unknown);
    expect(route('PUT', '/api/items')).toEqual(unknown);
    expect(route('GET', '/receipts/')).toEqual(unknown);
    expect(route('GET', '')).toEqual(unknown);
  });

  it('TC-141: receipt IDs follow the same 404', () => {
    const missing: Route = { kind: 'order-not-found' };
    expect(route('GET', '/receipts/..')).toEqual(missing);
    expect(route('GET', '/receipts/%2e%2e')).toEqual(missing);
    expect(route('GET', '/receipts/ORD-1')).toEqual(missing);
    expect(route('GET', '/receipts/..%2Fshop.json')).toEqual(missing);
    expect(route('GET', '/receipts/ORD-0001/../x')).toEqual(missing);
    expect(route('GET', '/receipts/ORD-0001%00')).toEqual(missing);
    expect(route('GET', '/receipts/ord-0001')).toEqual(missing);
    expect(route('GET', '/receipts/ORD-9999')).toEqual({ kind: 'receipt', orderId: 'ORD-9999' });
  });

  it('TC-142: query parsing', () => {
    expect(route('GET', '/search?q=mon&q=x')).toEqual({ kind: 'search-page', query: 'mon' });
    expect(route('GET', '/search')).toEqual({ kind: 'search-page', query: '' });
    expect(route('GET', '/search?q=%')).toEqual({ kind: 'search-page', query: '%' });
    expect(route('GET', '/search?q=a%20b+c')).toEqual({ kind: 'search-page', query: 'a b c' });
    expect(route('GET', '/?q=ignored')).toEqual({ kind: 'add-item-page' });
    expect(parseTarget('/search?q=a').path).toBe('/search');
    expect(parseTarget('/search').query.has('q')).toBe(false);
  });
});
