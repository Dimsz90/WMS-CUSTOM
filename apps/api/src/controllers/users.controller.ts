import bcrypt from 'bcryptjs';
import { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { CreateUserInput, PaginationQuery, UpdateUserInput } from '@wms/shared';
import {
  getUserCustomerScope,
  getUserCustomerScopesBatch,
  setUserCustomerScope,
} from '../lib/barrack-settings';
import { prisma } from '../lib/prisma';
import { AppError } from '../middlewares/error.middleware';
import { buildPaginationMeta, sendSuccess } from '../utils/response';
import { ensureBarrackPicRole } from './roles.controller';

const USER_SAFE_SELECT = {
  id: true,
  username: true,
  email: true,
  fullName: true,
  roleId: true,
  isActive: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  role: {
    select: {
      id: true,
      code: true,
      name: true,
    },
  },
} satisfies Prisma.UserSelect;

export async function listUsers(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await ensureBarrackPicRole();
    const { page, limit, search, sortBy, sortOrder } = req.query as unknown as PaginationQuery;
    const skip = (page - 1) * limit;

    const where: Prisma.UserWhereInput = search
      ? {
          OR: [
            { username: { contains: search } },
            { email: { contains: search } },
            { fullName: { contains: search } },
          ],
        }
      : {};

    const allowedSortFields = new Set(['username', 'email', 'fullName', 'createdAt', 'isActive']);
    const orderField = sortBy && allowedSortFields.has(sortBy) ? sortBy : 'createdAt';

    const [items, total] = await Promise.all([
      prisma.user.findMany({
        where,
        select: USER_SAFE_SELECT,
        skip,
        take: limit,
        orderBy: { [orderField]: sortOrder },
      }),
      prisma.user.count({ where }),
    ]);

    const scopeMap = await getUserCustomerScopesBatch(items.map((u) => u.id));
    const enriched = items.map((u) => {
      const cust = scopeMap.get(u.id) ?? null;
      return { ...u, customerId: cust?.id ?? null, customer: cust };
    });

    sendSuccess(res, enriched, { meta: buildPaginationMeta(page, limit, total) });
  } catch (error) {
    next(error);
  }
}

export async function getUserById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const user = await prisma.user.findUnique({
      where: { id },
      select: USER_SAFE_SELECT,
    });

    if (!user) {
      throw new AppError(404, 'User tidak ditemukan.');
    }

    const cust = await getUserCustomerScope(user.id);
    sendSuccess(res, { ...user, customerId: cust?.id ?? null, customer: cust });
  } catch (error) {
    next(error);
  }
}

export async function createUser(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body as CreateUserInput;
    const passwordHash = await bcrypt.hash(body.password, 10);

    const user = await prisma.user.create({
      data: {
        username: body.username,
        email: body.email,
        passwordHash,
        fullName: body.fullName,
        roleId: body.roleId,
        isActive: body.isActive ?? true,
      },
      select: USER_SAFE_SELECT,
    });

    if (body.customerId !== undefined) {
      await setUserCustomerScope(user.id, body.customerId ?? null);
    }
    const cust = await getUserCustomerScope(user.id);

    sendSuccess(
      res,
      { ...user, customerId: cust?.id ?? null, customer: cust },
      { statusCode: 201, message: 'User berhasil dibuat.' },
    );
  } catch (error) {
    next(error);
  }
}

export async function updateUser(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const body = req.body as UpdateUserInput;

    const data: Prisma.UserUpdateInput = {
      ...(body.email !== undefined ? { email: body.email } : {}),
      ...(body.fullName !== undefined ? { fullName: body.fullName } : {}),
      ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      ...(body.roleId !== undefined ? { role: { connect: { id: body.roleId } } } : {}),
      ...(body.password ? { passwordHash: await bcrypt.hash(body.password, 10) } : {}),
    };

    const user = await prisma.user.update({
      where: { id },
      data,
      select: USER_SAFE_SELECT,
    });

    if (body.customerId !== undefined) {
      await setUserCustomerScope(id, body.customerId ?? null);
    }
    const cust = await getUserCustomerScope(id);

    sendSuccess(
      res,
      { ...user, customerId: cust?.id ?? null, customer: cust },
      { message: 'User berhasil diperbarui.' },
    );
  } catch (error) {
    next(error);
  }
}

export async function deactivateUser(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };

    if (req.user?.id === id) {
      throw new AppError(400, 'Tidak dapat menonaktifkan akun sendiri.');
    }

    const user = await prisma.user.update({
      where: { id },
      data: { isActive: false },
      select: USER_SAFE_SELECT,
    });

    sendSuccess(res, user, { message: 'User berhasil dinonaktifkan.' });
  } catch (error) {
    next(error);
  }
}
