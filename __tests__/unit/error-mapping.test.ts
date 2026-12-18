import { describe, expect, it } from 'vitest';
import {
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
  AppError,
} from '../../src/errors.js';
import { toErrorResponse } from '../../src/error-mapping.js';

describe('error mapping', () => {
  it('TC-3: status and reason per error class', () => {
    const cases: [Error, number, string][] = [
      [new ValidationError('price', 'must_be_plain_decimal_0_to_1000'), 400, 'VALIDATION_FAILED'],
      [new InvalidBodyError(), 400, 'INVALID_JSON'],
      [new UnsupportedMediaError(), 400, 'UNSUPPORTED_MEDIA_TYPE'],
      [new ItemNotFoundError(), 404, 'ITEM_NOT_FOUND'],
      [new OrderNotFoundError(), 404, 'ORDER_NOT_FOUND'],
      [new RouteNotFoundError(), 404, 'ROUTE_NOT_FOUND'],
      [new DuplicateNameError(), 409, 'DUPLICATE_NAME'],
      [new InsufficientStockError(), 409, 'INSUFFICIENT_STOCK'],
      [new PayloadTooLargeError(), 413, 'PAYLOAD_TOO_LARGE'],
      [new StorageError(), 500, 'STORAGE_FAILURE'],
    ];
    for (const [error, status, reason] of cases) {
      const response = toErrorResponse(error);
      expect(response.status).toBe(status);
      expect(response.body.error.reason).toBe(reason);
    }
    const validation = toErrorResponse(
      new ValidationError('price', 'must_be_plain_decimal_0_to_1000'),
    );
    expect(validation.body).toEqual({
      error: {
        reason: 'VALIDATION_FAILED',
        message:
          'The field price must be a plain decimal with at most 2 decimal places between 0.00 and 1000.00.',
        field: 'price',
        rule: 'must_be_plain_decimal_0_to_1000',
      },
    });
    expect(Object.keys(toErrorResponse(new DuplicateNameError()).body.error)).toEqual([
      'reason',
      'message',
    ]);
    for (const internal of [new CorruptDataError(), new ConfigError()]) {
      expect(toErrorResponse(internal).status).toBe(500);
      expect(toErrorResponse(internal).body.error.reason).toBe('STORAGE_FAILURE');
    }
    const generic = new AppError('VALIDATION_FAILED', 'raw <script>');
    expect(toErrorResponse(generic).body.error).toEqual({
      reason: 'STORAGE_FAILURE',
      message: FIXED_MESSAGES.STORAGE_FAILURE,
    });
  });

  it('TC-4: validation body has no raw input', () => {
    const cause = new Error('<script>');
    const response = toErrorResponse(new ValidationError('name', 'no_control_characters', cause));
    const text = JSON.stringify(response.body);
    expect(text).not.toContain('<script>');
    expect(response.body.error).toEqual({
      reason: 'VALIDATION_FAILED',
      message: 'The field name must not contain control characters.',
      field: 'name',
      rule: 'no_control_characters',
    });
  });

  it('TC-5: unknown error maps to 500', () => {
    const error = new Error('ENOENT /home/x/data/shop.json', { cause: new Error('inner') });
    const response = toErrorResponse(error);
    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      error: { reason: 'STORAGE_FAILURE', message: 'The data could not be saved.' },
    });
    expect(JSON.stringify(response)).not.toContain('/home/x');
    expect(JSON.stringify(response)).not.toContain('inner');
    expect(toErrorResponse('plain string').status).toBe(500);
    expect(toErrorResponse(undefined).status).toBe(500);
  });

  it('TC-6: fixed messages for each reason', () => {
    const expected: [Error, string][] = [
      [new InvalidBodyError(), 'The request body must be valid JSON.'],
      [new UnsupportedMediaError(), 'API writes must use JSON.'],
      [new ItemNotFoundError(), 'The item was not found.'],
      [new OrderNotFoundError(), 'The order was not found.'],
      [new RouteNotFoundError(), 'The page was not found.'],
      [new DuplicateNameError(), 'An item with this name already exists.'],
      [new InsufficientStockError(), 'Not enough stock for this order.'],
      [new PayloadTooLargeError(), 'The request body is larger than 10 KB.'],
      [new StorageError(), 'The data could not be saved.'],
    ];
    for (const [error, message] of expected) {
      expect(toErrorResponse(error).body.error.message).toBe(message);
    }
  });
});
