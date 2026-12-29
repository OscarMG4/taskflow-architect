import { NoSuchKey, type S3Client } from '@aws-sdk/client-s3';
import { expect, it, vi } from 'vitest';
import type { Report } from '../../src/domain/report.js';
import { S3ReportStorage } from '../../src/infrastructure/storage/s3-report-storage.js';

const report: Report = { id: 'report', ownerId: 'owner', format: 'csv', requestedAt: new Date() };

function storageWith(send: () => Promise<unknown>) {
  const client = { send: vi.fn(send) };
  return { client, storage: new S3ReportStorage(client as unknown as S3Client, 'reports') };
}

it('reads the report from where the worker stores it', async () => {
  const { client, storage } = storageWith(async () => ({
    Body: { transformToString: async () => 'content' },
  }));
  expect(await storage.read(report)).toBe('content');
  expect(client.send).toHaveBeenCalledWith(
    expect.objectContaining({ input: { Bucket: 'reports', Key: 'owner/report.csv' } }),
  );
});

it('tells a missing report from a real failure', async () => {
  const missing = storageWith(async () => {
    throw new NoSuchKey({ message: 'missing', $metadata: {} });
  });
  const failing = storageWith(async () => {
    throw new Error('access denied');
  });
  expect(await missing.storage.read(report)).toBeNull();
  await expect(failing.storage.read(report)).rejects.toThrow('access denied');
});
