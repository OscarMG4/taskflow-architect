import pg from 'pg';
import type { UserRepository } from '../../application/ports.js';
import { EmailAlreadyRegisteredError } from '../../domain/errors.js';
import type { User } from '../../domain/user.js';

export class PostgresUserRepository implements UserRepository {
  constructor(private readonly pool: pg.Pool) {}

  async add(user: User): Promise<void> {
    try {
      await this.pool.query('INSERT INTO users (id, email, password_hash) VALUES ($1, $2, $3)', [
        user.id,
        user.email,
        user.passwordHash,
      ]);
    } catch (error) {
      if (error instanceof pg.DatabaseError && error.constraint === 'users_email_unique') {
        throw new EmailAlreadyRegisteredError();
      }
      throw error;
    }
  }

  async findByEmail(email: string): Promise<User | null> {
    const { rows } = await this.pool.query<User>(
      'SELECT id, email, password_hash AS "passwordHash" FROM users WHERE email = $1',
      [email],
    );
    return rows[0] ?? null;
  }
}
