import { AppError, FIXED_MESSAGES, ValidationError, type FixedReason } from './errors.js';
import type { ErrorBody, ErrorReason } from './types.js';

export interface ErrorResponse {
  readonly status: number;
  readonly body: ErrorBody;
}

function statusFor(reason: ErrorReason): number {
  switch (reason) {
    case 'VALIDATION_FAILED':
    case 'INVALID_JSON':
    case 'UNSUPPORTED_MEDIA_TYPE':
      return 400;
    case 'ITEM_NOT_FOUND':
    case 'ORDER_NOT_FOUND':
    case 'ROUTE_NOT_FOUND':
      return 404;
    case 'DUPLICATE_NAME':
    case 'INSUFFICIENT_STOCK':
      return 409;
    case 'PAYLOAD_TOO_LARGE':
      return 413;
    case 'STORAGE_FAILURE':
      return 500;
    default: {
      const unreachable: never = reason;
      return unreachable;
    }
  }
}

function fixedResponse(reason: FixedReason): ErrorResponse {
  return {
    status: statusFor(reason),
    body: { error: { reason, message: FIXED_MESSAGES[reason] } },
  };
}

export function toErrorResponse(error: unknown): ErrorResponse {
  if (error instanceof ValidationError) {
    return {
      status: statusFor('VALIDATION_FAILED'),
      body: {
        error: {
          reason: 'VALIDATION_FAILED',
          message: error.message,
          field: error.field,
          rule: error.rule,
        },
      },
    };
  }
  if (error instanceof AppError) {
    switch (error.reason) {
      case 'INVALID_JSON':
      case 'UNSUPPORTED_MEDIA_TYPE':
      case 'ITEM_NOT_FOUND':
      case 'ORDER_NOT_FOUND':
      case 'ROUTE_NOT_FOUND':
      case 'DUPLICATE_NAME':
      case 'INSUFFICIENT_STOCK':
      case 'PAYLOAD_TOO_LARGE':
      case 'STORAGE_FAILURE':
        return fixedResponse(error.reason);
      case 'VALIDATION_FAILED':
      case 'CORRUPT_DATA':
      case 'INVALID_CONFIG':
        return fixedResponse('STORAGE_FAILURE');
      default: {
        const unreachable: never = error.reason;
        return unreachable;
      }
    }
  }
  return fixedResponse('STORAGE_FAILURE');
}
