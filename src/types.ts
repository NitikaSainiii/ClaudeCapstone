export type Cents = number;

export interface Item {
  readonly seq: number;
  readonly name: string;
  readonly category: string;
  readonly priceCents: Cents;
  readonly stock: number;
  readonly description?: string;
  readonly createdAt: string;
}

export interface Order {
  readonly id: string;
  readonly itemId: string;
  readonly itemName: string;
  readonly description?: string;
  readonly quantity: number;
  readonly unitPriceCents: Cents;
  readonly totalCents: Cents;
  readonly createdAt: string;
}

export interface Rating {
  readonly itemId: string;
  readonly value: number;
  readonly createdAt: string;
}

export interface Database {
  readonly version: 1;
  readonly nextItemSeq: number;
  readonly nextOrderSeq: number;
  readonly items: readonly Item[];
  readonly orders: readonly Order[];
  readonly ratings: readonly Rating[];
}

export interface LoadResult {
  readonly database: Database;
  readonly corrupt: boolean;
}

export type NewItemInput = Readonly<Record<string, unknown>>;
export type OrderInput = Readonly<Record<string, unknown>>;
export type RatingInput = Readonly<Record<string, unknown>>;

export interface ValidItem {
  readonly name: string;
  readonly category: string;
  readonly priceCents: Cents;
  readonly stock: number;
  readonly description?: string;
}

export interface ValidOrderRequest {
  readonly itemId: string;
  readonly quantity: number;
}

export interface ValidRating {
  readonly itemId: string;
  readonly value: number;
}

export interface SearchResult extends Item {
  readonly averageRating?: number;
}

/**
 * File access used by the storage modules.
 * - `readFile` resolves `undefined` when the file does not exist; any other failure rejects.
 * - `list` resolves the file names inside a directory, and an empty list when it does not exist.
 * - `remove` resolves when the file is already absent.
 */
export interface FileSystem {
  readFile(path: string): Promise<string | undefined>;
  writeFile(path: string, data: string): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  copyFile(from: string, to: string): Promise<void>;
  mkdir(path: string): Promise<void>;
  list(directory: string): Promise<readonly string[]>;
  remove(path: string): Promise<void>;
}

export interface Clock {
  now(): Date;
}

export type LogEvent = 'SAVE_FAILED' | 'LOAD_UNREADABLE' | 'BACKUP_FAILED' | 'CORRUPT_DATA_FILE';

export interface Logger {
  log(event: LogEvent): void;
}

export interface Config {
  readonly port: number;
  readonly dataDir: string;
}

export interface HttpRequest {
  readonly method: string;
  readonly path: string;
  readonly query: URLSearchParams;
  readonly headers: Readonly<Record<string, string | undefined>>;
  readonly body: Uint8Array;
}

export interface HttpResponse {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
}

export type ErrorReason =
  | 'VALIDATION_FAILED'
  | 'INVALID_JSON'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'ITEM_NOT_FOUND'
  | 'ORDER_NOT_FOUND'
  | 'ROUTE_NOT_FOUND'
  | 'DUPLICATE_NAME'
  | 'INSUFFICIENT_STOCK'
  | 'PAYLOAD_TOO_LARGE'
  | 'STORAGE_FAILURE';

export type InternalErrorReason = 'CORRUPT_DATA' | 'INVALID_CONFIG';

export type ValidationField =
  'name' | 'category' | 'description' | 'price' | 'stock' | 'itemId' | 'quantity' | 'value';

export type ValidationRule =
  | 'is_required'
  | 'must_be_text'
  | 'max_80_characters'
  | 'max_40_characters'
  | 'max_500_characters'
  | 'no_control_characters'
  | 'must_be_plain_decimal_0_to_1000'
  | 'must_be_whole_number_0_to_10000'
  | 'must_be_whole_number_1_to_20'
  | 'must_be_whole_number_1_to_5';

export interface ErrorBody {
  readonly error: {
    readonly reason: ErrorReason;
    readonly message: string;
    readonly field?: ValidationField;
    readonly rule?: ValidationRule;
  };
}
