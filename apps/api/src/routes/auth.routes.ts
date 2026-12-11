import { Router } from 'express';
import { LoginSchema } from '@wms/shared';
import { getMe, login } from '../controllers/auth.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

const router = Router();

router.post('/login', validateRequest({ body: LoginSchema }), login);
router.get('/me', authenticate, getMe);

export default router;
