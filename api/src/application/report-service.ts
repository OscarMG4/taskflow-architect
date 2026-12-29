import { randomUUID } from 'node:crypto';
import { ReportNotFoundError, ReportNotReadyError } from '../domain/errors.js';
import { type Report, type ReportFormat, reportRequested } from '../domain/report.js';
import type { Clock, ReportRepository, ReportStorage } from './ports.js';

export class ReportService {
  constructor(
    private readonly reports: ReportRepository,
    private readonly storage: ReportStorage,
    private readonly clock: Clock,
  ) {}

  async request(ownerId: string, format: ReportFormat): Promise<Report> {
    const report = { id: randomUUID(), ownerId, format, requestedAt: this.clock() };
    await this.reports.add(report, reportRequested(report));
    return report;
  }

  async download(id: string, ownerId: string): Promise<{ report: Report; content: string }> {
    const report = await this.reports.find(id, ownerId);
    if (!report) throw new ReportNotFoundError();
    const content = await this.storage.read(report);
    if (content === null) throw new ReportNotReadyError();
    return { report, content };
  }
}
