import {
  InvalidBodyError,
  OrderNotFoundError,
  RouteNotFoundError,
  UnsupportedMediaError,
} from './errors.js';
import { htmlHeaders, jsonHeaders, textHeaders } from './headers.js';
import { CLIENT_SCRIPT } from './client-script.js';
import { toHttpErrorResponse } from './http-adapter.js';
import type { RequestHandler } from './http-adapter.js';
import { formatCents } from './money.js';
import { renderAddItemPage, renderSearchPage } from './pages.js';
import { formatAverage } from './ratings.js';
import { resolveRoute } from './router.js';
import type { Route } from './router.js';
import type { ShopService } from './shop-service.js';
import type { HttpRequest, HttpResponse, Item, Order } from './types.js';
import { formatItemId } from './validation.js';

export interface HandlerDependencies {
  readonly service: ShopService;
}

const JSON_MEDIA_TYPE = 'application/json';
const CREATED = 201;
const OK = 200;

function jsonResponse(status: number, payload: unknown): HttpResponse {
  return { status, headers: jsonHeaders(), body: JSON.stringify(payload) };
}

function htmlResponse(body: string): HttpResponse {
  return { status: OK, headers: htmlHeaders(), body };
}

function mediaType(request: HttpRequest): string {
  const header = request.headers['content-type'] ?? '';
  return (header.split(';')[0] ?? '').trim().toLowerCase();
}

function parseJsonObject(request: HttpRequest): Readonly<Record<string, unknown>> {
  if (mediaType(request) !== JSON_MEDIA_TYPE) {
    throw new UnsupportedMediaError();
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(request.body));
  } catch (error) {
    throw new InvalidBodyError(error);
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new InvalidBodyError();
  }
  return parsed as Readonly<Record<string, unknown>>;
}

function itemPayload(item: Item): Record<string, unknown> {
  return {
    id: formatItemId(item.seq),
    name: item.name,
    category: item.category,
    priceCents: item.priceCents,
    price: formatCents(item.priceCents),
    stock: item.stock,
    description: item.description ?? null,
    createdAt: item.createdAt,
  };
}

function orderPayload(order: Order): Record<string, unknown> {
  return {
    id: order.id,
    itemId: order.itemId,
    itemName: order.itemName,
    quantity: order.quantity,
    unitPriceCents: order.unitPriceCents,
    totalCents: order.totalCents,
    total: formatCents(order.totalCents),
    createdAt: order.createdAt,
  };
}

function handleAddItemPage(service: ShopService): HttpResponse {
  return htmlResponse(renderAddItemPage(service.listItems()));
}

function handleSearchPage(service: ShopService, query: string): HttpResponse {
  return htmlResponse(renderSearchPage(query, service.searchItems(query)));
}

function handleClientScript(): HttpResponse {
  return {
    status: OK,
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
    },
    body: CLIENT_SCRIPT,
  };
}

async function handleCreateItem(service: ShopService, request: HttpRequest): Promise<HttpResponse> {
  const item = await service.addItem(parseJsonObject(request));
  return jsonResponse(CREATED, { item: itemPayload(item) });
}

async function handleCreateOrder(
  service: ShopService,
  request: HttpRequest,
): Promise<HttpResponse> {
  const order = await service.placeOrder(parseJsonObject(request));
  return jsonResponse(CREATED, {
    order: orderPayload(order),
    receiptUrl: `/receipts/${order.id}`,
  });
}

async function handleCreateRating(
  service: ShopService,
  request: HttpRequest,
): Promise<HttpResponse> {
  const { rating, averageRating } = await service.addRating(parseJsonObject(request));
  return jsonResponse(CREATED, {
    rating: { itemId: rating.itemId, value: rating.value, createdAt: rating.createdAt },
    averageRating: formatAverage(averageRating),
  });
}

async function handleReceipt(service: ShopService, orderId: string): Promise<HttpResponse> {
  return { status: OK, headers: textHeaders(), body: await service.getReceipt(orderId) };
}

async function dispatch(
  service: ShopService,
  route: Route,
  request: HttpRequest,
): Promise<HttpResponse> {
  switch (route.kind) {
    case 'add-item-page':
      return handleAddItemPage(service);
    case 'search-page':
      return handleSearchPage(service, route.query);
    case 'client-script':
      return handleClientScript();
    case 'create-item':
      return await handleCreateItem(service, request);
    case 'create-order':
      return await handleCreateOrder(service, request);
    case 'create-rating':
      return await handleCreateRating(service, request);
    case 'receipt':
      return await handleReceipt(service, route.orderId);
    case 'order-not-found':
      throw new OrderNotFoundError();
    case 'route-not-found':
      throw new RouteNotFoundError();
    default: {
      const unreachable: never = route;
      return unreachable;
    }
  }
}

export function createHandler(dependencies: HandlerDependencies): RequestHandler {
  const { service } = dependencies;
  return async (request) => {
    try {
      return await dispatch(service, resolveRoute(request), request);
    } catch (error) {
      return toHttpErrorResponse(error, request.path);
    }
  };
}
