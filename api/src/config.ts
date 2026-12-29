import { readFileSync } from 'node:fs';
import { z } from 'zod';

const schema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DB_HOST: z.string().min(1),
  DB_PORT: z.coerce.number().int().default(5432),
  DB_NAME: z.string().min(1),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string().min(1),
  JWT_SECRET: z.string().min(32),
  JWT_TTL_SECONDS: z.coerce.number().int().positive().default(3600),
});

export type Config = z.infer<typeof schema>;

/** Secrets can come from `NAME` or from a file in `NAME_FILE`, as Docker secrets do. */
function readSecret(env: NodeJS.ProcessEnv, name: string): string | undefined {
  const file = env[`${name}_FILE`];
  return file ? readFileSync(file, 'utf8').trim() : env[name];
}

/** Fails at startup if anything is missing, instead of on the first request that needs it. */
export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const result = schema.safeParse({
    ...env,
    DB_PASSWORD: readSecret(env, 'DB_PASSWORD'),
    JWT_SECRET: readSecret(env, 'JWT_SECRET'),
  });
  if (!result.success) throw new Error(`Invalid configuration:\n${z.prettifyError(result.error)}`);
  return result.data;
}
