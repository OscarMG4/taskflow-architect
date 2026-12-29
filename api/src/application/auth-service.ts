import { randomUUID } from 'node:crypto';
import { InvalidCredentialsError } from '../domain/errors.js';
import type { PasswordHasher, TokenService, UserRepository } from './ports.js';

export interface Credentials {
  readonly email: string;
  readonly password: string;
}

export class AuthService {
  constructor(
    private readonly users: UserRepository,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenService,
  ) {}

  async register({ email, password }: Credentials): Promise<{ id: string; email: string }> {
    const user = { id: randomUUID(), email, passwordHash: await this.hasher.hash(password) };
    await this.users.add(user);
    return { id: user.id, email: user.email };
  }

  async login({ email, password }: Credentials): Promise<string> {
    const user = await this.users.findByEmail(email);
    if (!user) {
      // same work as a real check, so the response time does not reveal which emails exist
      await this.hasher.hash(password);
      throw new InvalidCredentialsError();
    }
    if (!(await this.hasher.verify(password, user.passwordHash))) {
      throw new InvalidCredentialsError();
    }
    return this.tokens.issue(user.id);
  }
}
