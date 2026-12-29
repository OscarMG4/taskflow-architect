import { describe, expect, it } from 'vitest';
import { InvalidTokenError } from '../../src/domain/errors.js';
import { JwtTokenService } from '../../src/infrastructure/security/jwt-token-service.js';
import { ScryptPasswordHasher } from '../../src/infrastructure/security/scrypt-password-hasher.js';

const SECRET = 'a'.repeat(32);

describe('ScryptPasswordHasher', () => {
  const hasher = new ScryptPasswordHasher();

  it('accepts the right password and rejects any other', async () => {
    const hash = await hasher.hash('correct-password');

    expect(await hasher.verify('correct-password', hash)).toBe(true);
    expect(await hasher.verify('wrong-password', hash)).toBe(false);
  });

  it('salts, so equal passwords do not share a hash', async () => {
    expect(await hasher.hash('same')).not.toBe(await hasher.hash('same'));
  });
});

describe('JwtTokenService', () => {
  it('returns the user the token was issued for', async () => {
    const tokens = new JwtTokenService(SECRET, 60);
    expect(await tokens.verify(await tokens.issue('user-1'))).toBe('user-1');
  });

  it('rejects expired tokens', async () => {
    const expired = await new JwtTokenService(SECRET, -10).issue('user-1');
    await expect(new JwtTokenService(SECRET, 60).verify(expired)).rejects.toThrow(
      InvalidTokenError,
    );
  });

  it('rejects tokens signed with another secret', async () => {
    const forged = await new JwtTokenService('b'.repeat(32), 60).issue('user-1');
    await expect(new JwtTokenService(SECRET, 60).verify(forged)).rejects.toThrow(InvalidTokenError);
  });
});
