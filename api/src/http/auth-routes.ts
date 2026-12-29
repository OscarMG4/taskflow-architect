import { Router } from 'express';
import type { AuthService } from '../application/auth-service.js';
import { loginBody, registerBody } from './schemas.js';

export function authRoutes(auth: AuthService): Router {
  const router = Router();

  router.post('/register', async (req, res) => {
    res.status(201).json(await auth.register(registerBody.parse(req.body)));
  });

  router.post('/login', async (req, res) => {
    res.json({ token: await auth.login(loginBody.parse(req.body)) });
  });

  return router;
}
