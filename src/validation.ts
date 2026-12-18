import { ValidationError } from './errors.js';
import { parsePriceToCents } from './money.js';
import type {
  NewItemInput,
  OrderInput,
  RatingInput,
  ValidationField,
  ValidationRule,
  ValidItem,
  ValidOrderRequest,
  ValidRating,
} from './types.js';

export const NAME_MAX = 80;
export const CATEGORY_MAX = 40;
export const DESCRIPTION_MAX = 500;
export const STOCK_MAX = 10000;
export const QUANTITY_MIN = 1;
export const QUANTITY_MAX = 20;
export const RATING_MIN = 1;
export const RATING_MAX = 5;

const WHOLE_NUMBER_PATTERN = /^[0-9]{1,9}$/;
const ITEM_ID_PATTERN = /^ITM-[0-9]{4,12}$/;
const ORDER_ID_PATTERN = /^ORD-[0-9]{4,12}$/;
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
const ID_MIN_DIGITS = 4;

export function foldName(text: string): string {
  return text.trim().normalize('NFC').toLowerCase();
}

export function isItemId(text: string): boolean {
  return ITEM_ID_PATTERN.test(text);
}

export function isOrderId(text: string): boolean {
  return ORDER_ID_PATTERN.test(text);
}

export function formatItemId(seq: number): string {
  return `ITM-${String(seq).padStart(ID_MIN_DIGITS, '0')}`;
}

export function formatOrderId(seq: number): string {
  return `ORD-${String(seq).padStart(ID_MIN_DIGITS, '0')}`;
}

function hasControlCharacter(text: string): boolean {
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) {
      return true;
    }
  }
  return false;
}

function ownValue(source: Readonly<Record<string, unknown>>, key: string): unknown {
  return Object.hasOwn(source, key) ? source[key] : undefined;
}

function readText(
  field: ValidationField,
  raw: unknown,
  max: number,
  maxRule: ValidationRule,
): string {
  if (raw === undefined) {
    throw new ValidationError(field, 'is_required');
  }
  if (typeof raw !== 'string') {
    throw new ValidationError(field, 'must_be_text');
  }
  if (hasControlCharacter(raw) || LONE_SURROGATE.test(raw)) {
    throw new ValidationError(field, 'no_control_characters');
  }
  const trimmed = raw.trim();
  if (trimmed === '') {
    throw new ValidationError(field, 'is_required');
  }
  if ([...trimmed].length > max) {
    throw new ValidationError(field, maxRule);
  }
  return trimmed;
}

export function validateName(raw: unknown): string {
  return readText('name', raw, NAME_MAX, 'max_80_characters');
}

export function validateCategory(raw: unknown): string {
  return readText('category', raw, CATEGORY_MAX, 'max_40_characters');
}

export function validateDescription(raw: unknown): string | undefined {
  if (raw === undefined || raw === null) {
    return undefined;
  }
  if (typeof raw !== 'string') {
    throw new ValidationError('description', 'must_be_text');
  }
  if (raw.trim() === '' && !hasControlCharacter(raw)) {
    return undefined;
  }
  return readText('description', raw, DESCRIPTION_MAX, 'max_500_characters');
}

export function validatePrice(raw: unknown): number {
  const cents = typeof raw === 'string' ? parsePriceToCents(raw) : undefined;
  if (cents === undefined) {
    throw new ValidationError('price', 'must_be_plain_decimal_0_to_1000');
  }
  return cents;
}

function parseWholeNumber(raw: unknown, min: number, max: number): number | undefined {
  let value: number;
  if (typeof raw === 'number') {
    value = raw;
  } else if (typeof raw === 'string' && WHOLE_NUMBER_PATTERN.test(raw)) {
    value = Number(raw);
  } else {
    return undefined;
  }
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    return undefined;
  }
  return value === 0 ? 0 : value;
}

export function validateStock(raw: unknown): number {
  const value = parseWholeNumber(raw, 0, STOCK_MAX);
  if (value === undefined) {
    throw new ValidationError('stock', 'must_be_whole_number_0_to_10000');
  }
  return value;
}

export function validateQuantity(raw: unknown): number {
  const value = parseWholeNumber(raw, QUANTITY_MIN, QUANTITY_MAX);
  if (value === undefined) {
    throw new ValidationError('quantity', 'must_be_whole_number_1_to_20');
  }
  return value;
}

export function validateRatingValue(raw: unknown): number {
  const value = parseWholeNumber(raw, RATING_MIN, RATING_MAX);
  if (value === undefined) {
    throw new ValidationError('value', 'must_be_whole_number_1_to_5');
  }
  return value;
}

function validateItemIdText(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new ValidationError('itemId', 'must_be_text');
  }
  return raw;
}

export function validateNewItem(input: NewItemInput): ValidItem {
  const name = validateName(ownValue(input, 'name'));
  const category = validateCategory(ownValue(input, 'category'));
  const priceCents = validatePrice(ownValue(input, 'price'));
  const stock = validateStock(ownValue(input, 'stock'));
  const description = validateDescription(ownValue(input, 'description'));
  if (description === undefined) {
    return { name, category, priceCents, stock };
  }
  return { name, category, priceCents, stock, description };
}

export function validateOrderInput(input: OrderInput): ValidOrderRequest {
  const itemId = validateItemIdText(ownValue(input, 'itemId'));
  const quantity = validateQuantity(ownValue(input, 'quantity'));
  return { itemId, quantity };
}

export function validateRatingInput(input: RatingInput): ValidRating {
  const itemId = validateItemIdText(ownValue(input, 'itemId'));
  const value = validateRatingValue(ownValue(input, 'value'));
  return { itemId, value };
}
