import type { RequestHandler, Response } from 'express';
import type { TokenService } from '../application/ports.js';
import { InvalidTokenError } from '../domain/errors.js';

export function authenticate(tokens: TokenService): RequestHandler {
  return async (req, res, next) => {
    const [scheme, token] = req.headers.authorization?.split(' ') ?? [];
    if (scheme?.toLowerCase() !== 'bearer' || !token) throw new InvalidTokenError();
    res.locals.userId = await tokens.verify(token);
    next();
  };
}

export function currentUserId(res: Response): string {
  return res.locals.userId as string;
}
