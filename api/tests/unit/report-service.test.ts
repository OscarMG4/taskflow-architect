import { expect, it } from 'vitest';
import { ReportService } from '../../src/application/report-service.js';
import { InMemoryReportRepository } from '../support/in-memory-repositories.js';

it('asks the worker for the report it has just stored', async () => {
  const repository = new InMemoryReportRepository();
  const service = new ReportService(
    repository,
    { read: async () => null },
    () => new Date('2026-01-01T09:00:00Z'),
  );

  const { id } = await service.request('ana', 'csv');

  expect(repository.events).toMatchObject([
    { type: 'report.requested', report: { id, ownerId: 'ana', format: 'csv' } },
  ]);
});
