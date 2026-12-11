import { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import {
  ItemCategoryInput,
  PaginationQuery,
  UomInput,
  UpdateItemCategoryInput,
  UpdateUomInput,
} from '@wms/shared';
import { prisma } from '../lib/prisma';
import { AppError } from '../middlewares/error.middleware';
import { buildPaginationMeta, sendSuccess } from '../utils/response';

// ============================================================================
// ITEM CATEGORIES
// ============================================================================

export async function listItemCategories(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { page, limit, search, sortBy, sortOrder } = req.query as unknown as PaginationQuery;
    const skip = (page - 1) * limit;

    const where: Prisma.ItemCategoryWhereInput = search
      ? { OR: [{ code: { contains: search } }, { name: { contains: search } }] }
      : {};

    const allowedSortFields = new Set(['code', 'name', 'createdAt']);
    const orderField = sortBy && allowedSortFields.has(sortBy) ? sortBy : 'name';

    const [items, total] = await Promise.all([
      prisma.itemCategory.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [orderField]: sortOrder },
      }),
      prisma.itemCategory.count({ where }),
    ]);

    sendSuccess(res, items, { meta: buildPaginationMeta(page, limit, total) });
  } catch (error) {
    next(error);
  }
}

export async function getItemCategoryById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const item = await prisma.itemCategory.findUnique({ where: { id } });
    if (!item) {
      throw new AppError(404, 'Kategori item tidak ditemukan.');
    }
    sendSuccess(res, item);
  } catch (error) {
    next(error);
  }
}

export async function createItemCategory(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body as ItemCategoryInput;
    const item = await prisma.itemCategory.create({
      data: {
        code: body.code,
        name: body.name,
        description: body.description ?? null,
      },
    });
    sendSuccess(res, item, { statusCode: 201, message: 'Kategori item berhasil dibuat.' });
  } catch (error) {
    next(error);
  }
}

export async function updateItemCategory(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const body = req.body as UpdateItemCategoryInput;
    const item = await prisma.itemCategory.update({
      where: { id },
      data: {
        ...(body.code !== undefined ? { code: body.code } : {}),
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
      },
    });
    sendSuccess(res, item, { message: 'Kategori item berhasil diperbarui.' });
  } catch (error) {
    next(error);
  }
}

export async function deleteItemCategory(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    await prisma.itemCategory.delete({ where: { id } });
    sendSuccess(res, null, { message: 'Kategori item berhasil dihapus.' });
  } catch (error) {
    next(error);
  }
}

// ============================================================================
// UOMS
// ============================================================================

export async function listUoms(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { page, limit, search, sortBy, sortOrder } = req.query as unknown as PaginationQuery;
    const skip = (page - 1) * limit;

    const where: Prisma.UomWhereInput = search
      ? { OR: [{ code: { contains: search } }, { name: { contains: search } }] }
      : {};

    const allowedSortFields = new Set(['code', 'name', 'createdAt']);
    const orderField = sortBy && allowedSortFields.has(sortBy) ? sortBy : 'code';

    const [items, total] = await Promise.all([
      prisma.uom.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [orderField]: sortOrder },
      }),
      prisma.uom.count({ where }),
    ]);

    sendSuccess(res, items, { meta: buildPaginationMeta(page, limit, total) });
  } catch (error) {
    next(error);
  }
}

export async function getUomById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const item = await prisma.uom.findUnique({ where: { id } });
    if (!item) {
      throw new AppError(404, 'Satuan (UOM) tidak ditemukan.');
    }
    sendSuccess(res, item);
  } catch (error) {
    next(error);
  }
}

export async function createUom(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body as UomInput;
    const item = await prisma.uom.create({
      data: {
        code: body.code,
        name: body.name,
      },
    });
    sendSuccess(res, item, { statusCode: 201, message: 'Satuan (UOM) berhasil dibuat.' });
  } catch (error) {
    next(error);
  }
}

export async function updateUom(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const body = req.body as UpdateUomInput;
    const item = await prisma.uom.update({
      where: { id },
      data: {
        ...(body.code !== undefined ? { code: body.code } : {}),
        ...(body.name !== undefined ? { name: body.name } : {}),
      },
    });
    sendSuccess(res, item, { message: 'Satuan (UOM) berhasil diperbarui.' });
  } catch (error) {
    next(error);
  }
}

export async function deleteUom(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    await prisma.uom.delete({ where: { id } });
    sendSuccess(res, null, { message: 'Satuan (UOM) berhasil dihapus.' });
  } catch (error) {
    next(error);
  }
}
