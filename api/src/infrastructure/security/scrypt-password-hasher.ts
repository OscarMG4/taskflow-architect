import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { PasswordHasher } from '../../application/ports.js';

const derive = promisify<string, Buffer, number, Buffer>(scrypt);
const KEY_LENGTH = 64;

/** Uses scrypt from Node itself, which avoids a native dependency such as bcrypt. */
export class ScryptPasswordHasher implements PasswordHasher {
  async hash(password: string): Promise<string> {
    const salt = randomBytes(16);
    const key = await derive(password, salt, KEY_LENGTH);
    return `${salt.toString('hex')}:${key.toString('hex')}`;
  }

  async verify(password: string, hash: string): Promise<boolean> {
    const [salt, key] = hash.split(':');
    if (!salt || !key) throw new Error('Malformed password hash');
    const candidate = await derive(password, Buffer.from(salt, 'hex'), KEY_LENGTH);
    return timingSafeEqual(candidate, Buffer.from(key, 'hex'));
  }
}
