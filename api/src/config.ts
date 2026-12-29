import { readFileSync } from 'node:fs';
import { z } from 'zod';

const schema = z
  .object({
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    DB_HOST: z.string().min(1),
    DB_PORT: z.coerce.number().int().default(5432),
    DB_NAME: z.string().min(1),
    DB_USER: z.string().min(1),
    DB_PASSWORD: z.string().min(1),
    DB_CA_FILE: z.string().optional(),
    RABBITMQ_HOST: z.string().min(1),
    RABBITMQ_PORT: z.coerce.number().int().default(5672),
    RABBITMQ_USER: z.string().min(1),
    RABBITMQ_PASSWORD: z.string().min(1),
    RABBITMQ_TLS: z.stringbool().default(false),
    REPORTS_DIR: z.string().min(1).optional(),
    REPORTS_BUCKET: z.string().min(1).optional(),
    JWT_SECRET: z.string().min(32),
    JWT_TTL_SECONDS: z.coerce.number().int().positive().default(3600),
  })
  .refine((config) => !config.REPORTS_DIR !== !config.REPORTS_BUCKET, {
    error: 'Set either REPORTS_DIR or REPORTS_BUCKET',
  });

export type Config = z.infer<typeof schema>;

function readSecret(env: NodeJS.ProcessEnv, name: string): string | undefined {
  const file = env[`${name}_FILE`];
  return file ? readFileSync(file, 'utf8').trim() : env[name];
}

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const result = schema.safeParse({
    ...env,
    DB_PASSWORD: readSecret(env, 'DB_PASSWORD'),
    RABBITMQ_PASSWORD: readSecret(env, 'RABBITMQ_PASSWORD'),
    JWT_SECRET: readSecret(env, 'JWT_SECRET'),
  });
  if (!result.success) throw new Error(`Invalid configuration:\n${z.prettifyError(result.error)}`);
  return result.data;
}
