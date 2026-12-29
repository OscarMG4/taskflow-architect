import { expect, it } from 'vitest';
import { AuthService } from '../../src/application/auth-service.js';
import { InvalidCredentialsError } from '../../src/domain/errors.js';
import { InMemoryUserRepository } from '../support/in-memory-repositories.js';

it('does the same password work whether or not the email exists', async () => {
  let derivations = 0;
  const auth = new AuthService(
    new InMemoryUserRepository(),
    {
      hash: async () => {
        derivations += 1;
        return 'hash';
      },
      verify: async () => {
        derivations += 1;
        return false;
      },
    },
    { issue: async () => 'token', verify: async () => 'user-1' },
  );
  await auth.register({ email: 'ana@example.com', password: 'correct-password' });

  const failedLoginCost = async (email: string) => {
    derivations = 0;
    await expect(auth.login({ email, password: 'wrong-password' })).rejects.toThrow(
      InvalidCredentialsError,
    );
    return derivations;
  };

  expect(await failedLoginCost('ana@example.com')).toBe(1);
  expect(await failedLoginCost('nobody@example.com')).toBe(1);
});
