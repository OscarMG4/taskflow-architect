import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { DomainError } from '../domain/errors.js';

const STATUS_BY_CODE: Record<string, number> = {
  TASK_NOT_FOUND: 404,
  TASK_CONFLICT: 409,
  EMAIL_ALREADY_REGISTERED: 409,
  INVALID_CREDENTIALS: 401,
  INVALID_TOKEN: 401,
};

export const notFound: RequestHandler = (_req, res) => {
  res.status(404).json({ error: { code: 'ROUTE_NOT_FOUND', message: 'Route not found' } });
};

/** The only place where errors become HTTP responses. The domain knows nothing about status codes. */
export const errorHandler: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) return next(error);

  if (error instanceof ZodError) {
    const details = error.issues.map(({ path, message }) => ({ field: path.join('.'), message }));
    res
      .status(400)
      .json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid request', details } });
    return;
  }

  const status = error instanceof DomainError ? STATUS_BY_CODE[error.code] : undefined;
  if (status) {
    res.status(status).json({ error: { code: error.code, message: error.message } });
    return;
  }

  // Errors raised by Express itself, such as malformed JSON or a body that is too large.
  if (error?.expose === true && error.status >= 400 && error.status < 500) {
    res
      .status(error.status)
      .json({ error: { code: 'BAD_REQUEST', message: 'Malformed or oversized request' } });
    return;
  }

  console.error(`${req.method} ${req.path} failed`, error);
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Unexpected error' } });
};
