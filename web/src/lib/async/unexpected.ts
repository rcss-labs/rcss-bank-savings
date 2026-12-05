import { ApiError } from '../api/errors';

/** Anything that is not an ApiError is a bug; log it and surface a generic error to the screen. */
export function unexpected(error: unknown): ApiError {
  console.error(error);
  return new ApiError(0, 'unknown', String(error));
}
