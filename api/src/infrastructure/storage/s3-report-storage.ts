import { GetObjectCommand, NoSuchKey, type S3Client } from '@aws-sdk/client-s3';
import type { ReportStorage } from '../../application/ports.js';
import type { Report } from '../../domain/report.js';

export class S3ReportStorage implements ReportStorage {
  constructor(
    private readonly client: S3Client,
    private readonly bucket: string,
  ) {}

  async read({ id, ownerId, format }: Report): Promise<string | null> {
    try {
      const object = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: `${ownerId}/${id}.${format}` }),
      );
      return (await object.Body?.transformToString()) ?? null;
    } catch (error) {
      if (error instanceof NoSuchKey) return null;
      throw error;
    }
  }
}
