import { randomUUID } from 'node:crypto';

export const REPORT_FORMATS = ['json', 'csv'] as const;
export type ReportFormat = (typeof REPORT_FORMATS)[number];

export interface Report {
  readonly id: string;
  readonly ownerId: string;
  readonly format: ReportFormat;
  readonly requestedAt: Date;
}

export interface ReportRequestedEvent {
  readonly id: string;
  readonly type: 'report.requested';
  readonly occurredAt: string;
  readonly report: {
    readonly id: string;
    readonly ownerId: string;
    readonly format: ReportFormat;
  };
}

export function reportRequested({
  id,
  ownerId,
  format,
  requestedAt,
}: Report): ReportRequestedEvent {
  return {
    id: randomUUID(),
    type: 'report.requested',
    occurredAt: requestedAt.toISOString(),
    report: { id, ownerId, format },
  };
}
