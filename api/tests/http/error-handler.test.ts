import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import * as errors from '../../src/domain/errors.js';
import { errorHandler } from '../../src/http/error-handler.js';

const { DomainError, ...concreteErrors } = errors;

describe('errorHandler', () => {
  it.each(Object.entries(concreteErrors))(
    'gives %s its own HTTP status',
    async (_name, Failure) => {
      const failure = new Failure();
      const app = express();
      app.get('/', () => {
        throw failure;
      });
      app.use(errorHandler);

      const { status, body } = await request(app).get('/');

      expect(failure).toBeInstanceOf(DomainError);
      expect(status).toBeLessThan(500);
      expect(body.error.code).toBe(failure.code);
    },
  );
});
