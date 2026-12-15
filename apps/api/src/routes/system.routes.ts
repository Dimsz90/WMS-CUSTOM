import { Router } from 'express';
import { AuditLogQuerySchema } from '@wms/shared';
import {
  getDashboardSummary,
  getNotifications,
  getOperationalReports,
  importMasterCsv,
  listAuditLogs,
} from '../controllers/system.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

const router = Router();

router.use(authenticate);

router.get('/dashboard/summary', getDashboardSummary);
router.get('/audit-logs', requirePermission('rbac:read'), validateRequest({ query: AuditLogQuerySchema }), listAuditLogs);
router.get('/notifications', getNotifications);
router.get('/reports/operational', requirePermission('inventory:read'), getOperationalReports);
router.post('/import/:entity', requirePermission('master.item:create'), importMasterCsv);

export default router;
