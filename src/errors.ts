import type { ErrorReason, InternalErrorReason, ValidationField, ValidationRule } from './types.js';

export type FixedReason = Exclude<ErrorReason, 'VALIDATION_FAILED'>;

export const FIXED_MESSAGES: Readonly<Record<FixedReason, string>> = {
  INVALID_JSON: 'The request body must be valid JSON.',
  UNSUPPORTED_MEDIA_TYPE: 'API writes must use JSON.',
  ITEM_NOT_FOUND: 'The item was not found.',
  ORDER_NOT_FOUND: 'The order was not found.',
  ROUTE_NOT_FOUND: 'The page was not found.',
  DUPLICATE_NAME: 'An item with this name already exists.',
  INSUFFICIENT_STOCK: 'Not enough stock for this order.',
  PAYLOAD_TOO_LARGE: 'The request body is larger than 10 KB.',
  STORAGE_FAILURE: 'The data could not be saved.',
};

export const RULE_PHRASES: Readonly<Record<ValidationRule, string>> = {
  is_required: 'is required',
  must_be_text: 'must be text',
  max_80_characters: 'must be at most 80 characters',
  max_40_characters: 'must be at most 40 characters',
  max_500_characters: 'must be at most 500 characters',
  no_control_characters: 'must not contain control characters',
  must_be_plain_decimal_0_to_1000:
    'must be a plain decimal with at most 2 decimal places between 0.00 and 1000.00',
  must_be_whole_number_0_to_10000: 'must be a whole number from 0 to 10000',
  must_be_whole_number_1_to_20: 'must be a whole number from 1 to 20',
  must_be_whole_number_1_to_5: 'must be a whole number from 1 to 5',
};

export function validationMessage(field: ValidationField, rule: ValidationRule): string {
  return `The field ${field} ${RULE_PHRASES[rule]}.`;
}

export class AppError extends Error {
  readonly reason: ErrorReason | InternalErrorReason;

  constructor(reason: ErrorReason | InternalErrorReason, message: string, cause?: unknown) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = new.target.name;
    this.reason = reason;
  }
}

export class ValidationError extends AppError {
  readonly field: ValidationField;
  readonly rule: ValidationRule;

  constructor(field: ValidationField, rule: ValidationRule, cause?: unknown) {
    super('VALIDATION_FAILED', validationMessage(field, rule), cause);
    this.field = field;
    this.rule = rule;
  }
}

export class DuplicateNameError extends AppError {
  constructor(cause?: unknown) {
    super('DUPLICATE_NAME', FIXED_MESSAGES.DUPLICATE_NAME, cause);
  }
}

export class InsufficientStockError extends AppError {
  constructor(cause?: unknown) {
    super('INSUFFICIENT_STOCK', FIXED_MESSAGES.INSUFFICIENT_STOCK, cause);
  }
}

export class ItemNotFoundError extends AppError {
  constructor(cause?: unknown) {
    super('ITEM_NOT_FOUND', FIXED_MESSAGES.ITEM_NOT_FOUND, cause);
  }
}

export class OrderNotFoundError extends AppError {
  constructor(cause?: unknown) {
    super('ORDER_NOT_FOUND', FIXED_MESSAGES.ORDER_NOT_FOUND, cause);
  }
}

export class PayloadTooLargeError extends AppError {
  constructor(cause?: unknown) {
    super('PAYLOAD_TOO_LARGE', FIXED_MESSAGES.PAYLOAD_TOO_LARGE, cause);
  }
}

export class InvalidBodyError extends AppError {
  constructor(cause?: unknown) {
    super('INVALID_JSON', FIXED_MESSAGES.INVALID_JSON, cause);
  }
}

export class UnsupportedMediaError extends AppError {
  constructor(cause?: unknown) {
    super('UNSUPPORTED_MEDIA_TYPE', FIXED_MESSAGES.UNSUPPORTED_MEDIA_TYPE, cause);
  }
}

export class RouteNotFoundError extends AppError {
  constructor(cause?: unknown) {
    super('ROUTE_NOT_FOUND', FIXED_MESSAGES.ROUTE_NOT_FOUND, cause);
  }
}

export class StorageError extends AppError {
  constructor(cause?: unknown) {
    super('STORAGE_FAILURE', FIXED_MESSAGES.STORAGE_FAILURE, cause);
  }
}

export class CorruptDataError extends AppError {
  constructor(cause?: unknown) {
    super('CORRUPT_DATA', 'The data file is not valid.', cause);
  }
}

export class ConfigError extends AppError {
  constructor(cause?: unknown) {
    super('INVALID_CONFIG', 'The configuration is not valid.', cause);
  }
}
