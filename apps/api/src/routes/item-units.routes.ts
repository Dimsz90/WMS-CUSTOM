import { Router } from 'express';
import {
  CreateItemUnitSchema,
  ItemUnitQuerySchema,
  UpdateItemUnitSchema,
  UuidParamSchema,
} from '@wms/shared';
import {
  createItemUnit,
  getItemUnitById,
  listItemUnits,
  updateItemUnit,
} from '../controllers/item-units.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

const router = Router();

router.use(authenticate);

router.get('/', requirePermission('master.item:read'), validateRequest({ query: ItemUnitQuerySchema }), listItemUnits);
router.get('/:id', requirePermission('master.item:read'), validateRequest({ params: UuidParamSchema }), getItemUnitById);
router.post('/', requirePermission('master.item:create'), validateRequest({ body: CreateItemUnitSchema }), createItemUnit);
router.put(
  '/:id',
  requirePermission('master.item:update'),
  validateRequest({ params: UuidParamSchema, body: UpdateItemUnitSchema }),
  updateItemUnit,
);

export default router;
