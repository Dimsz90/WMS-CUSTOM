import { Router } from 'express';
import { DocumentQuerySchema, UuidParamSchema } from '@wms/shared';
import {
  downloadDocument,
  listDocuments,
  uploadDocument,
  uploadDocumentMiddleware,
} from '../controllers/files.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

const router = Router();

router.use(authenticate);

router.get('/', validateRequest({ query: DocumentQuerySchema }), listDocuments);
router.post('/upload', uploadDocumentMiddleware.single('file'), uploadDocument);
router.get('/:id', validateRequest({ params: UuidParamSchema }), downloadDocument);

export default router;
