import { addItem as addItemToDatabase, listItems, searchItems } from './items.js';
import { OrderNotFoundError } from './errors.js';
import { placeOrder } from './orders.js';
import { addRating as addRatingToDatabase, averageRating, summarizeRatings } from './ratings.js';
import { renderReceipt } from './receipt.js';
import type { ReceiptStore } from './receipt-store.js';
import type { DatabaseStore } from './database-store.js';
import type {
  Clock,
  Database,
  Item,
  NewItemInput,
  Order,
  OrderInput,
  Rating,
  RatingInput,
  SearchResult,
} from './types.js';
import { validateNewItem, validateOrderInput, validateRatingInput } from './validation.js';
import { createWriteQueue } from './write-queue.js';
import type { WriteQueue } from './write-queue.js';

export interface AddRatingResult {
  readonly rating: Rating;
  readonly averageRating: number | undefined;
}

export interface ShopService {
  addItem(input: NewItemInput): Promise<Item>;
  placeOrder(input: OrderInput): Promise<Order>;
  addRating(input: RatingInput): Promise<AddRatingResult>;
  listItems(): readonly Item[];
  searchItems(query: string): readonly SearchResult[];
  getReceipt(orderId: string): Promise<string>;
  drain(): Promise<void>;
}

export interface ShopServiceDependencies {
  readonly databaseStore: DatabaseStore;
  readonly receiptStore: ReceiptStore;
  readonly clock: Clock;
  readonly queue?: WriteQueue;
}

export async function createShopService(
  dependencies: ShopServiceDependencies,
): Promise<ShopService> {
  const { databaseStore, receiptStore, clock } = dependencies;
  const queue = dependencies.queue ?? createWriteQueue();
  let snapshot: Database = (await databaseStore.load()).database;

  async function commit<T>(
    change: (current: Database) => { readonly database: Database; readonly result: T },
    beforeSave?: (result: T) => Promise<void>,
    afterFailedSave?: (result: T) => Promise<void>,
  ): Promise<T> {
    return await queue.enqueue(async () => {
      const { database, result } = change(snapshot);
      await beforeSave?.(result);
      try {
        await databaseStore.save(database);
      } catch (error) {
        await afterFailedSave?.(result);
        throw error;
      }
      snapshot = database;
      return result;
    });
  }

  return {
    async addItem(input) {
      const valid = validateNewItem(input);
      return await commit((current) => {
        const { database, item } = addItemToDatabase(current, valid, clock);
        return { database, result: item };
      });
    },
    async placeOrder(input) {
      const valid = validateOrderInput(input);
      return await commit(
        (current) => {
          const { database, order } = placeOrder(current, valid, clock);
          return { database, result: order };
        },
        (order) => receiptStore.write(order.id, renderReceipt(order)),
        (order) => receiptStore.remove(order.id),
      );
    },
    async addRating(input) {
      const valid = validateRatingInput(input);
      return await commit((current) => {
        const database = addRatingToDatabase(current, valid, clock);
        const rating = database.ratings[database.ratings.length - 1] as Rating;
        const summary = summarizeRatings(database.ratings).get(rating.itemId);
        return { database, result: { rating, averageRating: averageRating(summary) } };
      });
    },
    listItems() {
      return listItems(snapshot);
    },
    searchItems(query) {
      return searchItems(snapshot, query);
    },
    async getReceipt(orderId) {
      const current = snapshot;
      const order = current.orders.find((candidate) => candidate.id === orderId);
      if (order === undefined) {
        throw new OrderNotFoundError();
      }
      return (await receiptStore.read(order.id)) ?? renderReceipt(order);
    },
    async drain() {
      await queue.drain();
    },
  };
}
