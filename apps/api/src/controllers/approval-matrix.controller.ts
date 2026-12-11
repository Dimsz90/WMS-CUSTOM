import { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import {
  CreateApprovalMatrixInput,
  PaginationQuery,
  UpdateApprovalMatrixInput,
} from '@wms/shared';
import { prisma } from '../lib/prisma';
import { AppError } from '../middlewares/error.middleware';
import { buildPaginationMeta, sendSuccess } from '../utils/response';

export async function listApprovalMatrices(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { page, limit, search, sortBy, sortOrder } = req.query as unknown as PaginationQuery;
    const skip = (page - 1) * limit;

    const where: Prisma.ApprovalMatrixWhereInput = search
      ? {
          moduleName: { contains: search },
        }
      : {};

    const allowedSortFields = new Set(['moduleName', 'minAmount', 'createdAt', 'isActive']);
    const orderField = sortBy && allowedSortFields.has(sortBy) ? sortBy : 'moduleName';

    const [items, total] = await Promise.all([
      prisma.approvalMatrix.findMany({
        where,
        include: {
          requiredRole: {
            select: { id: true, code: true, name: true },
          },
        },
        skip,
        take: limit,
        orderBy: [{ [orderField]: sortOrder }, { minAmount: 'asc' }],
      }),
      prisma.approvalMatrix.count({ where }),
    ]);

    sendSuccess(res, items, { meta: buildPaginationMeta(page, limit, total) });
  } catch (error) {
    next(error);
  }
}

export async function getApprovalMatrixById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const item = await prisma.approvalMatrix.findUnique({
      where: { id },
      include: {
        requiredRole: {
          select: { id: true, code: true, name: true },
        },
      },
    });

    if (!item) {
      throw new AppError(404, 'Aturan approval matrix tidak ditemukan.');
    }

    sendSuccess(res, item);
  } catch (error) {
    next(error);
  }
}

export async function createApprovalMatrix(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body as CreateApprovalMatrixInput;

    if (body.maxAmount !== null && body.maxAmount !== undefined && body.maxAmount < body.minAmount) {
      throw new AppError(400, 'Nominal maksimum tidak boleh lebih kecil dari nominal minimum.');
    }

    const item = await prisma.approvalMatrix.create({
      data: {
        moduleName: body.moduleName,
        minAmount: body.minAmount,
        maxAmount: body.maxAmount ?? null,
        requiredRoleId: body.requiredRoleId,
        isActive: body.isActive ?? true,
      },
      include: {
        requiredRole: {
          select: { id: true, code: true, name: true },
        },
      },
    });

    sendSuccess(res, item, { statusCode: 201, message: 'Aturan approval matrix berhasil dibuat.' });
  } catch (error) {
    next(error);
  }
}

export async function updateApprovalMatrix(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const body = req.body as UpdateApprovalMatrixInput;

    const existing = await prisma.approvalMatrix.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'Aturan approval matrix tidak ditemukan.');
    }

    const effectiveMin = body.minAmount ?? Number(existing.minAmount);
    const effectiveMax =
      body.maxAmount === undefined ? (existing.maxAmount ? Number(existing.maxAmount) : null) : body.maxAmount;

    if (effectiveMax !== null && effectiveMax < effectiveMin) {
      throw new AppError(400, 'Nominal maksimum tidak boleh lebih kecil dari nominal minimum.');
    }

    const item = await prisma.approvalMatrix.update({
      where: { id },
      data: {
        ...(body.moduleName !== undefined ? { moduleName: body.moduleName } : {}),
        ...(body.minAmount !== undefined ? { minAmount: body.minAmount } : {}),
        ...(body.maxAmount !== undefined ? { maxAmount: body.maxAmount } : {}),
        ...(body.requiredRoleId !== undefined
          ? { requiredRole: { connect: { id: body.requiredRoleId } } }
          : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      },
      include: {
        requiredRole: {
          select: { id: true, code: true, name: true },
        },
      },
    });

    sendSuccess(res, item, { message: 'Aturan approval matrix berhasil diperbarui.' });
  } catch (error) {
    next(error);
  }
}

export async function deleteApprovalMatrix(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    await prisma.approvalMatrix.delete({ where: { id } });
    sendSuccess(res, null, { message: 'Aturan approval matrix berhasil dihapus.' });
  } catch (error) {
    next(error);
  }
}
