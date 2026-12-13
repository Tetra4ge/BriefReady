import type { ApiV2ErrorCode } from "@briefready/contracts/v2";

export const STATUS: Record<ApiV2ErrorCode, number> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  PAYLOAD_TOO_LARGE: 413,
  UNSUPPORTED_FILE: 415,
  VALIDATION_FAILED: 422,
  INVALID_TRANSITION: 422,
  RATE_LIMITED: 429,
  INTERNAL: 500,
};

export class AppError extends Error {
  constructor(
    readonly code: ApiV2ErrorCode,
    message: string,
    readonly extra: { details?: unknown; retryAfterSeconds?: number } = {},
  ) {
    super(message);
  }
}

// a function declaration, so that TypeScript treats a call to it as the end of the branch
export function fail(...args: ConstructorParameters<typeof AppError>): never {
  throw new AppError(...args);
}

/** Also used when row-level security hides a row: existence is never revealed. */
export const found = <T>(value: T | undefined | null | false): T =>
  value || fail("NOT_FOUND", "Not found");

export const stale = () =>
  fail("CONFLICT", "Someone else changed this. Reload and try again.");
