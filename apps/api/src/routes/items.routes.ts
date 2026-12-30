import { Router } from 'express';
import {
  CreateItemSchema,
  ItemQuerySchema,
  SaveItemUomConversionsSchema,
  UpdateItemSchema,
  UuidParamSchema,
} from '@wms/shared';
import {
  createItem,
  deactivateItem,
  getItemById,
  listItems,
  listItemUomConversions,
  saveItemUomConversions,
  updateItem,
} from '../controllers/items.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { requirePermission } from '../middlewares/rbac.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

const router = Router();

router.use(authenticate);

router.get('/', requirePermission('master.item:read'), validateRequest({ query: ItemQuerySchema }), listItems);
router.get('/:id', requirePermission('master.item:read'), validateRequest({ params: UuidParamSchema }), getItemById);
router.post('/', requirePermission('master.item:create'), validateRequest({ body: CreateItemSchema }), createItem);
router.put(
  '/:id',
  requirePermission('master.item:update'),
  validateRequest({ params: UuidParamSchema, body: UpdateItemSchema }),
  updateItem,
);
router.delete(
  '/:id',
  requirePermission('master.item:delete'),
  validateRequest({ params: UuidParamSchema }),
  deactivateItem,
);
router.get(
  '/:id/uoms',
  requirePermission('master.item:read'),
  validateRequest({ params: UuidParamSchema }),
  listItemUomConversions,
);
router.put(
  '/:id/uoms',
  requirePermission('master.item:update'),
  validateRequest({ params: UuidParamSchema, body: SaveItemUomConversionsSchema }),
  saveItemUomConversions,
);

export default router;
