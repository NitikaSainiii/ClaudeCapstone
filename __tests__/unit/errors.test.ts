import { describe, expect, it } from 'vitest';
import {
  AppError,
  ConfigError,
  CorruptDataError,
  DuplicateNameError,
  FIXED_MESSAGES,
  InsufficientStockError,
  InvalidBodyError,
  ItemNotFoundError,
  OrderNotFoundError,
  PayloadTooLargeError,
  RouteNotFoundError,
  StorageError,
  UnsupportedMediaError,
  ValidationError,
} from '../../src/errors.js';

const LEAKY_CAUSE = new Error('ENOENT /home/x/data/shop.json <script>');

function everyError(cause: unknown): AppError[] {
  return [
    new ValidationError('name', 'is_required', cause),
    new DuplicateNameError(cause),
    new InsufficientStockError(cause),
    new ItemNotFoundError(cause),
    new OrderNotFoundError(cause),
    new PayloadTooLargeError(cause),
    new InvalidBodyError(cause),
    new UnsupportedMediaError(cause),
    new RouteNotFoundError(cause),
    new StorageError(cause),
    new CorruptDataError(cause),
    new ConfigError(cause),
  ];
}

describe('errors', () => {
  it('TC-1: each error has fixed message and reason', () => {
    const expected = [
      ['VALIDATION_FAILED', 'The field name is required.'],
      ['DUPLICATE_NAME', FIXED_MESSAGES.DUPLICATE_NAME],
      ['INSUFFICIENT_STOCK', FIXED_MESSAGES.INSUFFICIENT_STOCK],
      ['ITEM_NOT_FOUND', FIXED_MESSAGES.ITEM_NOT_FOUND],
      ['ORDER_NOT_FOUND', FIXED_MESSAGES.ORDER_NOT_FOUND],
      ['PAYLOAD_TOO_LARGE', FIXED_MESSAGES.PAYLOAD_TOO_LARGE],
      ['INVALID_JSON', FIXED_MESSAGES.INVALID_JSON],
      ['UNSUPPORTED_MEDIA_TYPE', FIXED_MESSAGES.UNSUPPORTED_MEDIA_TYPE],
      ['ROUTE_NOT_FOUND', FIXED_MESSAGES.ROUTE_NOT_FOUND],
      ['STORAGE_FAILURE', FIXED_MESSAGES.STORAGE_FAILURE],
      ['CORRUPT_DATA', 'The data file is not valid.'],
      ['INVALID_CONFIG', 'The configuration is not valid.'],
    ];
    const withCause = everyError(LEAKY_CAUSE);
    const withoutCause = everyError(undefined);
    withCause.forEach((error, index) => {
      expect([error.reason, error.message]).toEqual(expected[index]);
      expect(error.cause).toBe(LEAKY_CAUSE);
      expect(error).toBeInstanceOf(Error);
      expect(withoutCause[index]?.message).toBe(error.message);
      expect(withoutCause[index]?.cause).toBeUndefined();
    });
  });

  it('TC-2: messages never contain paths or input', () => {
    for (const error of everyError(LEAKY_CAUSE)) {
      const serialised = JSON.stringify(error);
      for (const text of [error.message, serialised, error.name]) {
        expect(text).not.toContain('/home/x');
        expect(text).not.toContain('shop.json');
        expect(text).not.toContain('<script>');
        expect(text).not.toContain('ENOENT');
        expect(text).not.toContain(' at ');
      }
      expect(serialised).not.toContain('cause');
    }
  });
});
