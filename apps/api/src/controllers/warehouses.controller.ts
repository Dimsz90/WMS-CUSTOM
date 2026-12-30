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
// WAREHOUSES (with FIXED / MOBILE profile)
// ============================================================================

interface RawWarehouseProfileRow {
  warehouse_id: string;
  warehouse_mode: string;
  mobile_unit_info: string | null;
}

let warehouseProfilesTableReady = false;

async function ensureWarehouseProfilesTable(): Promise<void> {
  if (warehouseProfilesTableReady) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS warehouse_profiles (
      warehouse_id CHAR(36) NOT NULL PRIMARY KEY,
      warehouse_mode VARCHAR(20) NOT NULL DEFAULT 'FIXED',
      mobile_unit_info VARCHAR(160) NULL,
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      INDEX idx_warehouse_mode (warehouse_mode)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  warehouseProfilesTableReady = true;
}

async function upsertWarehouseProfile(
  warehouseId: string,
  warehouseMode?: string,
  mobileUnitInfo?: string | null,
): Promise<void> {
  await ensureWarehouseProfilesTable();
  const existing = await prisma.$queryRaw<RawWarehouseProfileRow[]>`
    SELECT warehouse_id, warehouse_mode, mobile_unit_info
    FROM warehouse_profiles WHERE warehouse_id = ${warehouseId} LIMIT 1
  `;
  const prev = existing[0];
  const mode = warehouseMode ?? prev?.warehouse_mode ?? 'FIXED';
  const info = mobileUnitInfo !== undefined ? (mobileUnitInfo?.trim() || null) : (prev?.mobile_unit_info ?? null);

  await prisma.$executeRaw`
    INSERT INTO warehouse_profiles (warehouse_id, warehouse_mode, mobile_unit_info, updated_at)
    VALUES (${warehouseId}, ${mode}, ${info}, NOW(3))
    ON DUPLICATE KEY UPDATE
      warehouse_mode = ${mode},
      mobile_unit_info = ${info},
      updated_at = NOW(3)
  `;
}

export async function listWarehouses(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { page, limit, search, sortBy, sortOrder, warehouseType, warehouseMode, isActive } =
      req.query as unknown as WarehouseQuery;
    const skip = (page - 1) * limit;

    await ensureWarehouseProfilesTable();

    let modeFilterWhere: Prisma.WarehouseWhereInput = {};
    if (warehouseMode === 'MOBILE') {
      const mobileRows = await prisma.$queryRaw<Array<{ warehouse_id: string }>>`
        SELECT warehouse_id FROM warehouse_profiles WHERE warehouse_mode = 'MOBILE'
      `;
      modeFilterWhere = { id: { in: mobileRows.map((r) => r.warehouse_id) } };
    } else if (warehouseMode === 'FIXED') {
      const mobileRows = await prisma.$queryRaw<Array<{ warehouse_id: string }>>`
        SELECT warehouse_id FROM warehouse_profiles WHERE warehouse_mode = 'MOBILE'
      `;
      const mobileIds = mobileRows.map((r) => r.warehouse_id);
      if (mobileIds.length > 0) {
        modeFilterWhere = { id: { notIn: mobileIds } };
      }
    }

    const where: Prisma.WarehouseWhereInput = {
      ...modeFilterWhere,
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

    const profileMap = new Map<string, RawWarehouseProfileRow>();
    if (items.length > 0) {
      const ids = items.map((w) => w.id);
      const rows = await prisma.$queryRaw<RawWarehouseProfileRow[]>`
        SELECT warehouse_id, warehouse_mode, mobile_unit_info
        FROM warehouse_profiles WHERE warehouse_id IN (${Prisma.join(ids)})
      `;
      for (const r of rows) profileMap.set(r.warehouse_id, r);
    }

    const enriched = items.map((w) => {
      const prof = profileMap.get(w.id);
      return {
        ...w,
        warehouseMode: prof?.warehouse_mode === 'MOBILE' ? 'MOBILE' : 'FIXED',
        mobileUnitInfo: prof?.mobile_unit_info ?? null,
      };
    });

    sendSuccess(res, enriched, { meta: buildPaginationMeta(page, limit, total) });
  } catch (error) {
    next(error);
  }
}

export async function getWarehouseById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    await ensureWarehouseProfilesTable();

    const [warehouse, profRows] = await Promise.all([
      prisma.warehouse.findUnique({
        where: { id },
        include: { bins: { orderBy: { code: 'asc' } } },
      }),
      prisma.$queryRaw<RawWarehouseProfileRow[]>`
        SELECT warehouse_id, warehouse_mode, mobile_unit_info
        FROM warehouse_profiles WHERE warehouse_id = ${id} LIMIT 1
      `,
    ]);
    if (!warehouse) {
      throw new AppError(404, 'Gudang tidak ditemukan.');
    }
    const prof = profRows[0];
    sendSuccess(res, {
      ...warehouse,
      warehouseMode: prof?.warehouse_mode === 'MOBILE' ? 'MOBILE' : 'FIXED',
      mobileUnitInfo: prof?.mobile_unit_info ?? null,
    });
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
    const mode = body.warehouseMode ?? 'FIXED';
    await upsertWarehouseProfile(warehouse.id, mode, body.mobileUnitInfo ?? null);

    sendSuccess(
      res,
      { ...warehouse, warehouseMode: mode, mobileUnitInfo: body.mobileUnitInfo ?? null },
      { statusCode: 201, message: 'Gudang berhasil dibuat.' },
    );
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
    if (body.warehouseMode !== undefined || body.mobileUnitInfo !== undefined) {
      await upsertWarehouseProfile(id, body.warehouseMode, body.mobileUnitInfo);
    }

    await ensureWarehouseProfilesTable();
    const profRows = await prisma.$queryRaw<RawWarehouseProfileRow[]>`
      SELECT warehouse_id, warehouse_mode, mobile_unit_info
      FROM warehouse_profiles WHERE warehouse_id = ${id} LIMIT 1
    `;
    const prof = profRows[0];

    sendSuccess(
      res,
      {
        ...warehouse,
        warehouseMode: prof?.warehouse_mode === 'MOBILE' ? 'MOBILE' : 'FIXED',
        mobileUnitInfo: prof?.mobile_unit_info ?? null,
      },
      { message: 'Gudang berhasil diperbarui.' },
    );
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
        maxQty: body.maxQty !== undefined && body.maxQty !== null ? body.maxQty : null,
        pickSequence: body.pickSequence ?? 0,
        allowMixedItems: body.allowMixedItems ?? true,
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
        ...(body.maxQty !== undefined ? { maxQty: body.maxQty } : {}),
        ...(body.pickSequence !== undefined ? { pickSequence: body.pickSequence } : {}),
        ...(body.allowMixedItems !== undefined ? { allowMixedItems: body.allowMixedItems } : {}),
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
