import { CLIENT_SCRIPT_PATH } from './client-script.js';
import type { HttpRequest } from './types.js';
import { isOrderId } from './validation.js';

export type Route =
  | { readonly kind: 'add-item-page' }
  | { readonly kind: 'search-page'; readonly query: string }
  | { readonly kind: 'client-script' }
  | { readonly kind: 'create-item' }
  | { readonly kind: 'create-order' }
  | { readonly kind: 'create-rating' }
  | { readonly kind: 'receipt'; readonly orderId: string }
  | { readonly kind: 'order-not-found' }
  | { readonly kind: 'route-not-found' };

export interface RequestTarget {
  readonly path: string;
  readonly query: URLSearchParams;
}

const RECEIPT_PREFIX = '/receipts/';
const NOT_FOUND: Route = { kind: 'route-not-found' };

export function parseTarget(target: string): RequestTarget {
  const index = target.indexOf('?');
  if (index === -1) {
    return { path: target, query: new URLSearchParams() };
  }
  return { path: target.slice(0, index), query: new URLSearchParams(target.slice(index + 1)) };
}

function decodePath(path: string): string | undefined {
  try {
    return decodeURIComponent(path);
  } catch {
    return undefined;
  }
}

function receiptRoute(decodedPath: string): Route {
  const rest = decodedPath.slice(RECEIPT_PREFIX.length);
  return isOrderId(rest) ? { kind: 'receipt', orderId: rest } : { kind: 'order-not-found' };
}

function getRoute(request: Pick<HttpRequest, 'query'>, path: string): Route {
  if (path === '/') {
    return { kind: 'add-item-page' };
  }
  if (path === '/search') {
    return { kind: 'search-page', query: request.query.get('q') ?? '' };
  }
  if (path === CLIENT_SCRIPT_PATH) {
    return { kind: 'client-script' };
  }
  if (path.startsWith(RECEIPT_PREFIX) && path.length > RECEIPT_PREFIX.length) {
    return receiptRoute(path);
  }
  return NOT_FOUND;
}

function postRoute(path: string): Route {
  switch (path) {
    case '/api/items':
      return { kind: 'create-item' };
    case '/api/orders':
      return { kind: 'create-order' };
    case '/api/ratings':
      return { kind: 'create-rating' };
    default:
      return NOT_FOUND;
  }
}

export function resolveRoute(request: Pick<HttpRequest, 'method' | 'path' | 'query'>): Route {
  const path = decodePath(request.path);
  if (path === undefined) {
    return NOT_FOUND;
  }
  if (request.method === 'GET') {
    return getRoute(request, path);
  }
  if (request.method === 'POST') {
    return postRoute(path);
  }
  return NOT_FOUND;
}
