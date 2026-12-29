import { Router } from 'express';
import type { ReportService } from '../application/report-service.js';
import { currentUserId } from './authenticate.js';
import { reportParams, requestReportBody } from './schemas.js';

export function reportRoutes(reports: ReportService): Router {
  const router = Router();

  router.post('/', async (req, res) => {
    const { format } = requestReportBody.parse(req.body ?? {});
    const { id, requestedAt } = await reports.request(currentUserId(res), format);
    res.status(202).location(`/reports/${id}`).json({ id, format, requestedAt });
  });

  router.get('/:id', async (req, res) => {
    const { id } = reportParams.parse(req.params);
    const { report, content } = await reports.download(id, currentUserId(res));
    res.attachment(`report-${id}.${report.format}`).send(content);
  });

  return router;
}
