import { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import {
  CreateWarehouseBinInput,
  CreateWarehouseInput,
  UpdateWarehouseBinInput,
  UpdateWarehouseInput,
  WarehouseBinQuery,
  WarehouseQuery,
} from '@wms/shared';
import { prisma } from '../lib/prisma';
import { AppError } from '../middlewares/error.middleware';
import { buildPaginationMeta, sendSuccess } from '../utils/response';

// ============================================================================
// WAREHOUSES
// ============================================================================

export async function listWarehouses(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { page, limit, search, sortBy, sortOrder, warehouseType, isActive } =
      req.query as unknown as WarehouseQuery;
    const skip = (page - 1) * limit;

    const where: Prisma.WarehouseWhereInput = {
      ...(warehouseType ? { warehouseType } : {}),
      ...(isActive !== undefined ? { isActive } : {}),
      ...(search ? { OR: [{ code: { contains: search } }, { name: { contains: search } }] } : {}),
    };

    const allowedSortFields = new Set(['code', 'name', 'warehouseType', 'createdAt', 'isActive']);
    const orderField = sortBy && allowedSortFields.has(sortBy) ? sortBy : 'code';

    const [items, total] = await Promise.all([
      prisma.warehouse.findMany({
        where,
        include: { _count: { select: { bins: true } } },
        skip,
        take: limit,
        orderBy: { [orderField]: sortOrder },
      }),
      prisma.warehouse.count({ where }),
    ]);

    sendSuccess(res, items, { meta: buildPaginationMeta(page, limit, total) });
  } catch (error) {
    next(error);
  }
}

export async function getWarehouseById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const warehouse = await prisma.warehouse.findUnique({
      where: { id },
      include: { bins: { orderBy: { code: 'asc' } } },
    });
    if (!warehouse) {
      throw new AppError(404, 'Gudang tidak ditemukan.');
    }
    sendSuccess(res, warehouse);
  } catch (error) {
    next(error);
  }
}

export async function createWarehouse(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body as CreateWarehouseInput;
    const warehouse = await prisma.warehouse.create({
      data: {
        code: body.code,
        name: body.name,
        warehouseType: body.warehouseType,
        address: body.address ?? null,
        isActive: body.isActive ?? true,
      },
    });
    sendSuccess(res, warehouse, { statusCode: 201, message: 'Gudang berhasil dibuat.' });
  } catch (error) {
    next(error);
  }
}

export async function updateWarehouse(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const body = req.body as UpdateWarehouseInput;
    const warehouse = await prisma.warehouse.update({
      where: { id },
      data: {
        ...(body.code !== undefined ? { code: body.code } : {}),
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.warehouseType !== undefined ? { warehouseType: body.warehouseType } : {}),
        ...(body.address !== undefined ? { address: body.address } : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      },
    });
    sendSuccess(res, warehouse, { message: 'Gudang berhasil diperbarui.' });
  } catch (error) {
    next(error);
  }
}

export async function deactivateWarehouse(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const warehouse = await prisma.warehouse.update({
      where: { id },
      data: { isActive: false },
    });
    sendSuccess(res, warehouse, { message: 'Gudang berhasil dinonaktifkan.' });
  } catch (error) {
    next(error);
  }
}

// ============================================================================
// WAREHOUSE BINS
// ============================================================================

export async function listWarehouseBins(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { page, limit, search, sortBy, sortOrder, warehouseId, isFrozen, isActive } =
      req.query as unknown as WarehouseBinQuery;
    const skip = (page - 1) * limit;

    const where: Prisma.WarehouseBinWhereInput = {
      ...(warehouseId ? { warehouseId } : {}),
      ...(isFrozen !== undefined ? { isFrozen } : {}),
      ...(isActive !== undefined ? { isActive } : {}),
      ...(search
        ? {
            OR: [
              { code: { contains: search } },
              { name: { contains: search } },
              { zone: { contains: search } },
            ],
          }
        : {}),
    };

    const allowedSortFields = new Set(['code', 'name', 'zone', 'isFrozen', 'createdAt', 'isActive']);
    const orderField = sortBy && allowedSortFields.has(sortBy) ? sortBy : 'code';

    const [items, total] = await Promise.all([
      prisma.warehouseBin.findMany({
        where,
        include: {
          warehouse: { select: { id: true, code: true, name: true, warehouseType: true } },
        },
        skip,
        take: limit,
        orderBy: { [orderField]: sortOrder },
      }),
      prisma.warehouseBin.count({ where }),
    ]);

    sendSuccess(res, items, { meta: buildPaginationMeta(page, limit, total) });
  } catch (error) {
    next(error);
  }
}

export async function getWarehouseBinById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const bin = await prisma.warehouseBin.findUnique({
      where: { id },
      include: {
        warehouse: { select: { id: true, code: true, name: true, warehouseType: true } },
      },
    });
    if (!bin) {
      throw new AppError(404, 'Bin gudang tidak ditemukan.');
    }
    sendSuccess(res, bin);
  } catch (error) {
    next(error);
  }
}

export async function createWarehouseBin(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body as CreateWarehouseBinInput;
    const bin = await prisma.warehouseBin.create({
      data: {
        warehouseId: body.warehouseId,
        code: body.code,
        name: body.name ?? null,
        zone: body.zone ?? null,
        isFrozen: body.isFrozen ?? false,
        isActive: body.isActive ?? true,
      },
      include: {
        warehouse: { select: { id: true, code: true, name: true, warehouseType: true } },
      },
    });
    sendSuccess(res, bin, { statusCode: 201, message: 'Bin gudang berhasil dibuat.' });
  } catch (error) {
    next(error);
  }
}

export async function updateWarehouseBin(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const body = req.body as UpdateWarehouseBinInput;
    const bin = await prisma.warehouseBin.update({
      where: { id },
      data: {
        ...(body.warehouseId !== undefined ? { warehouse: { connect: { id: body.warehouseId } } } : {}),
        ...(body.code !== undefined ? { code: body.code } : {}),
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.zone !== undefined ? { zone: body.zone } : {}),
        ...(body.isFrozen !== undefined ? { isFrozen: body.isFrozen } : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      },
      include: {
        warehouse: { select: { id: true, code: true, name: true, warehouseType: true } },
      },
    });
    sendSuccess(res, bin, { message: 'Bin gudang berhasil diperbarui.' });
  } catch (error) {
    next(error);
  }
}

export async function deactivateWarehouseBin(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const bin = await prisma.warehouseBin.update({
      where: { id },
      data: { isActive: false },
      include: {
        warehouse: { select: { id: true, code: true, name: true, warehouseType: true } },
      },
    });
    sendSuccess(res, bin, { message: 'Bin gudang berhasil dinonaktifkan.' });
  } catch (error) {
    next(error);
  }
}
