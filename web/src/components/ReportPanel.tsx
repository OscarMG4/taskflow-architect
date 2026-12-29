import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { ApiClient } from '../api/client';
import { ApiError } from '../api/errors';
import { REPORT_FORMATS, type ReportFormat } from '../api/types';
import { ErrorMessage } from './ErrorMessage';

const POLL_INTERVAL_MS = 1000;
const MAX_POLLS = 20;

function saveFile(name: string, content: string) {
  const url = URL.createObjectURL(new Blob([content]));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export function ReportPanel({ api }: { api: ApiClient }) {
  const [format, setFormat] = useState<ReportFormat>('json');
  const request = useMutation({ mutationFn: api.requestReport });
  const report = request.data;

  const file = useQuery({
    queryKey: ['report', report?.id],
    queryFn: ({ signal }) => api.downloadReport(report?.id ?? '', signal),
    enabled: report !== undefined,
    staleTime: Number.POSITIVE_INFINITY,
    retry: (failures, error) =>
      failures < MAX_POLLS &&
      error instanceof ApiError &&
      ['REPORT_NOT_READY', 'UNAVAILABLE'].includes(error.code),
    retryDelay: POLL_INTERVAL_MS,
  });
  const isGenerating = request.isPending || file.isFetching;

  return (
    <section className="card">
      <h2>Reporte</h2>
      <div className="report-controls">
        <label className="inline">
          Formato
          <select
            value={format}
            onChange={(event) => setFormat(event.target.value as ReportFormat)}
          >
            {REPORT_FORMATS.map((option) => (
              <option key={option} value={option}>
                {option.toUpperCase()}
              </option>
            ))}
          </select>
        </label>
        <button type="button" disabled={isGenerating} onClick={() => request.mutate(format)}>
          Generar reporte
        </button>
      </div>

      {isGenerating && <p role="status">Generando el reporte…</p>}
      <ErrorMessage error={request.error} />
      {!isGenerating && <ErrorMessage error={file.error} onRetry={() => file.refetch()} />}
      {report && file.data && (
        <>
          <pre>{file.data}</pre>
          <button
            type="button"
            className="secondary"
            onClick={() => saveFile(`reporte-${report.id}.${report.format}`, file.data)}
          >
            Descargar {report.format.toUpperCase()}
          </button>
        </>
      )}
    </section>
  );
}
