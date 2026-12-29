import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { loadConfig } from '../../src/config.js';

const env = {
  DB_HOST: 'db',
  DB_NAME: 'taskflow',
  DB_USER: 'taskflow',
  DB_PASSWORD: 'x',
  RABBITMQ_HOST: 'rabbitmq',
  RABBITMQ_USER: 'taskflow',
  RABBITMQ_PASSWORD: 'x',
  REPORTS_DIR: '/data/reports',
  JWT_SECRET: 'a'.repeat(32),
};

it('applies defaults', () => {
  expect(loadConfig(env)).toMatchObject({ PORT: 3000, DB_PORT: 5432, JWT_TTL_SECONDS: 3600 });
});

it('names the variable that is missing or weak', () => {
  expect(() => loadConfig({ ...env, DB_HOST: undefined })).toThrow(/DB_HOST/);
  expect(() => loadConfig({ ...env, JWT_SECRET: 'short' })).toThrow(/JWT_SECRET/);
});

it('needs exactly one place to read reports from', () => {
  expect(() => loadConfig({ ...env, REPORTS_BUCKET: 'reports' })).toThrow(/REPORTS_BUCKET/);
  expect(() => loadConfig({ ...env, REPORTS_DIR: undefined })).toThrow(/REPORTS_BUCKET/);
});

it('reads secrets from files', () => {
  const dir = mkdtempSync(join(tmpdir(), 'taskflow-'));
  try {
    writeFileSync(join(dir, 'password'), 'from-file\n');
    const config = loadConfig({
      ...env,
      DB_PASSWORD: undefined,
      DB_PASSWORD_FILE: join(dir, 'password'),
    });
    expect(config.DB_PASSWORD).toBe('from-file');
  } finally {
    rmSync(dir, { recursive: true });
  }
});
