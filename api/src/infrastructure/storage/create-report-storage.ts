import { S3Client } from '@aws-sdk/client-s3';
import type { ReportStorage } from '../../application/ports.js';
import type { Config } from '../../config.js';
import { FileReportStorage } from './file-report-storage.js';
import { S3ReportStorage } from './s3-report-storage.js';

export function createReportStorage(config: Config): ReportStorage {
  if (config.REPORTS_BUCKET) return new S3ReportStorage(new S3Client(), config.REPORTS_BUCKET);
  if (config.REPORTS_DIR) return new FileReportStorage(config.REPORTS_DIR);
  throw new Error('No report storage configured');
}
