import { jwtVerify, SignJWT } from 'jose';
import type { TokenService } from '../../application/ports.js';
import { InvalidTokenError } from '../../domain/errors.js';

const ALGORITHM = 'HS256';
const ISSUER = 'taskflow-api';

export class JwtTokenService implements TokenService {
  private readonly key: Uint8Array;

  constructor(
    secret: string,
    private readonly ttlSeconds: number,
  ) {
    this.key = new TextEncoder().encode(secret);
  }

  issue(userId: string): Promise<string> {
    return new SignJWT()
      .setProtectedHeader({ alg: ALGORITHM })
      .setSubject(userId)
      .setIssuer(ISSUER)
      .setIssuedAt()
      .setExpirationTime(`${this.ttlSeconds}s`)
      .sign(this.key);
  }

  async verify(token: string): Promise<string> {
    try {
      const { payload } = await jwtVerify<{ sub: string }>(token, this.key, {
        algorithms: [ALGORITHM],
        issuer: ISSUER,
        requiredClaims: ['sub', 'exp'],
      });
      return payload.sub;
    } catch {
      throw new InvalidTokenError();
    }
  }
}
