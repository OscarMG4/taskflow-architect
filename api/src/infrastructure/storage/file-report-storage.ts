import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ReportStorage } from '../../application/ports.js';
import type { Report } from '../../domain/report.js';

export class FileReportStorage implements ReportStorage {
  constructor(private readonly directory: string) {}

  async read({ id, ownerId, format }: Report): Promise<string | null> {
    try {
      return await readFile(join(this.directory, ownerId, `${id}.${format}`), 'utf8');
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null;
      throw error;
    }
  }
}
