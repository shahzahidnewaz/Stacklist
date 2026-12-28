import { HttpException, HttpStatus } from '@nestjs/common';

/**
 * RFC 9457 Problem Details, with the `code` field the SRS 5.3 error catalogue adds.
 * Every error response in the API goes through this shape.
 */
export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  code: string;
  detail?: string;
  requestId?: string;
  [key: string]: unknown;
}

export interface ProblemOptions {
  /** SRS error catalogue code, e.g. INVALID_CREDENTIALS. */
  code: string;
  title: string;
  detail?: string;
  /** Extra members, e.g. `current` and `changedSince` on a version conflict. */
  extra?: Record<string, unknown>;
}

const TYPE_BASE = 'https://stacklist.local/errors/';

export class ProblemException extends HttpException {
  readonly code: string;

  constructor(status: number, options: ProblemOptions) {
    const body: ProblemDetails = {
      type: `${TYPE_BASE}${slug(options.code)}`,
      title: options.title,
      status,
      code: options.code,
      ...(options.detail ? { detail: options.detail } : {}),
      ...options.extra,
    };

    super(body, status);
    this.code = options.code;
  }
}

function slug(code: string): string {
  return code.toLowerCase().replace(/_/g, '-');
}

// --- Shorthand constructors for the codes this milestone uses ----------------

export const problems = {
  validation(detail: string, extra?: Record<string, unknown>) {
    return new ProblemException(HttpStatus.BAD_REQUEST, {
      code: 'VALIDATION_FAILED',
      title: 'The request is not valid',
      detail,
      extra,
    });
  },

  currentPasswordWrong() {
    return new ProblemException(HttpStatus.BAD_REQUEST, {
      code: 'CURRENT_PASSWORD_WRONG',
      title: 'The current password is wrong',
      detail: 'The current password you entered does not match this account.',
    });
  },

  /** FR-AUTH-01: unknown email and wrong password must be indistinguishable. */
  invalidCredentials() {
    return new ProblemException(HttpStatus.UNAUTHORIZED, {
      code: 'INVALID_CREDENTIALS',
      title: 'Email or password is wrong',
      detail: 'The email or password is incorrect.',
    });
  },

  unauthenticated(detail = 'A valid access token is required.') {
    return new ProblemException(HttpStatus.UNAUTHORIZED, {
      code: 'UNAUTHENTICATED',
      title: 'Not signed in',
      detail,
    });
  },

  forbiddenRole(detail?: string) {
    return new ProblemException(HttpStatus.FORBIDDEN, {
      code: 'FORBIDDEN_ROLE',
      title: 'Your role does not allow this action',
      detail,
    });
  },

  notAuthor(detail?: string) {
    return new ProblemException(HttpStatus.FORBIDDEN, {
      code: 'NOT_AUTHOR',
      title: 'Only the author may do this',
      detail,
    });
  },

  /** BR-03: non-members get 404, never 403, so membership cannot be probed. */
  notFound(detail = 'The requested resource does not exist.') {
    return new ProblemException(HttpStatus.NOT_FOUND, {
      code: 'NOT_FOUND',
      title: 'Not found',
      detail,
    });
  },

  temporarilyLocked(retryAfterSeconds: number) {
    return new ProblemException(HttpStatus.TOO_MANY_REQUESTS, {
      code: 'TEMPORARILY_LOCKED',
      title: 'Too many failed sign-in attempts',
      detail: `Try again in ${retryAfterSeconds} seconds.`,
      extra: { retryAfter: retryAfterSeconds },
    });
  },

  rateLimited(retryAfterSeconds: number) {
    return new ProblemException(HttpStatus.TOO_MANY_REQUESTS, {
      code: 'RATE_LIMITED',
      title: 'Too many requests',
      detail: `Slow down and try again in ${retryAfterSeconds} seconds.`,
      extra: { retryAfter: retryAfterSeconds },
    });
  },
};
