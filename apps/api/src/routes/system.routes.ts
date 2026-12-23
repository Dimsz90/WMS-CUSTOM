import { Router } from 'express';
import { AuditLogQuerySchema } from '@wms/shared';
import {
  getDashboardLayout,
  getDashboardSummary,
  getMyTasks,
  getNotifications,
  getOperationalReports,
  getReportCenter,
  getSystemSettings,
  importMasterCsv,
  listAuditLogs,
  saveDashboardLayout,
  updateSystemSettings,
} from '../controllers/system.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

const router = Router();

router.use(authenticate);

router.get('/dashboard/summary', getDashboardSummary);
router.get('/dashboard/layout', getDashboardLayout);
router.put('/dashboard/layout', saveDashboardLayout);
router.get('/audit-logs', requirePermission('rbac:read'), validateRequest({ query: AuditLogQuerySchema }), listAuditLogs);
router.get('/notifications', getNotifications);
router.get('/my-tasks', getMyTasks);
router.get('/system/settings', getSystemSettings);
router.put('/system/settings', updateSystemSettings);
router.get('/reports/operational', requirePermission('inventory:read'), getOperationalReports);
router.get('/reports/center', requirePermission('inventory:read'), getReportCenter);
router.post('/import/:entity', requirePermission('master.item:create'), importMasterCsv);

export default router;
