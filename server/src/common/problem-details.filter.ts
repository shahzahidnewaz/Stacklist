import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { ProblemException, type ProblemDetails } from './problem-details.exception';

const TYPE_BASE = 'https://stacklist.local/errors/';

/**
 * Turns every error into the RFC 9457 body the SRS 5.3 contract requires, including
 * the `code` member and the request id (NFR-OPS-02).
 */
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemDetailsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const requestId = (request as Request & { id?: string }).id;

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let body: ProblemDetails;

    if (exception instanceof ProblemException) {
      status = exception.getStatus();
      body = exception.getResponse() as ProblemDetails;
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      body = this.fromHttpException(exception, status);
    } else {
      // Never leak internals to the client (NFR-SEC-06).
      this.logger.error(
        `Unhandled error on ${request.method} ${request.url}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
      body = {
        type: `${TYPE_BASE}internal`,
        title: 'Something went wrong',
        status,
        code: 'INTERNAL_ERROR',
        detail: 'The request could not be completed.',
      };
    }

    body.requestId = requestId;

    // FR-AUTH-04 requires Retry-After on a lockout response.
    const retryAfter = body.retryAfter;
    if (typeof retryAfter === 'number') {
      response.setHeader('Retry-After', String(retryAfter));
    }

    response.status(status).type('application/problem+json').json(body);
  }

  private fromHttpException(exception: HttpException, status: number): ProblemDetails {
    const payload = exception.getResponse();
    const { title, code, detail } = this.describe(status);

    if (typeof payload === 'object' && payload !== null) {
      const record = payload as Record<string, unknown>;
      const messages = Array.isArray(record.message) ? record.message : undefined;
      return {
        type: `${TYPE_BASE}${code.toLowerCase().replace(/_/g, '-')}`,
        title,
        status,
        code,
        detail: messages ? messages.join('; ') : (record.message as string | undefined) ?? detail,
        ...(messages ? { errors: messages } : {}),
      };
    }

    return {
      type: `${TYPE_BASE}${code.toLowerCase().replace(/_/g, '-')}`,
      title,
      status,
      code,
      detail: typeof payload === 'string' ? payload : detail,
    };
  }

  private describe(status: number): { title: string; code: string; detail: string } {
    switch (status) {
      case HttpStatus.BAD_REQUEST:
        return {
          title: 'The request is not valid',
          code: 'VALIDATION_FAILED',
          detail: 'One or more fields are invalid.',
        };
      case HttpStatus.UNAUTHORIZED:
        return { title: 'Not signed in', code: 'UNAUTHENTICATED', detail: 'Sign in to continue.' };
      case HttpStatus.FORBIDDEN:
        return {
          title: 'Not allowed',
          code: 'FORBIDDEN_ROLE',
          detail: 'You do not have permission for this action.',
        };
      case HttpStatus.NOT_FOUND:
        return { title: 'Not found', code: 'NOT_FOUND', detail: 'The resource does not exist.' };
      case HttpStatus.CONFLICT:
        return { title: 'Conflict', code: 'CONFLICT', detail: 'The request conflicts with the current state.' };
      case HttpStatus.TOO_MANY_REQUESTS:
        return { title: 'Too many requests', code: 'RATE_LIMITED', detail: 'Slow down and try again.' };
      default:
        return { title: 'Something went wrong', code: 'INTERNAL_ERROR', detail: 'The request could not be completed.' };
    }
  }
}
