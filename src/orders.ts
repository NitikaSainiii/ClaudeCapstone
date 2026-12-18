import { InsufficientStockError, ItemNotFoundError } from './errors.js';
import { findItemById } from './ratings.js';
import { formatOrderId } from './validation.js';
import type { Clock, Database, Item, Order, ValidOrderRequest } from './types.js';

export interface PlaceOrderResult {
  readonly database: Database;
  readonly order: Order;
}

export function placeOrder(
  database: Database,
  request: ValidOrderRequest,
  clock: Clock,
): PlaceOrderResult {
  const item = findItemById(database, request.itemId);
  if (item === undefined) {
    throw new ItemNotFoundError();
  }
  if (request.quantity > item.stock) {
    throw new InsufficientStockError();
  }
  const base = {
    id: formatOrderId(database.nextOrderSeq),
    itemId: request.itemId,
    itemName: item.name,
    quantity: request.quantity,
    unitPriceCents: item.priceCents,
    totalCents: item.priceCents * request.quantity,
    createdAt: clock.now().toISOString(),
  };
  const order: Order =
    item.description === undefined ? base : { ...base, description: item.description };
  const updated: Item = { ...item, stock: item.stock - request.quantity };
  return {
    database: {
      ...database,
      nextOrderSeq: database.nextOrderSeq + 1,
      items: database.items.map((existing) => (existing === item ? updated : existing)),
      orders: [...database.orders, order],
    },
    order,
  };
}
