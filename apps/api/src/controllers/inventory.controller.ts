import { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import {
  StockAdjustInput,
  StockBalanceQuery,
  StockLedgerQuery,
  StockMovementInput,
  StockReserveInput,
  StockTransferInput,
} from '@wms/shared';
import { prisma } from '../lib/prisma';
import { inventoryService } from '../services/inventory.service';
import { buildPaginationMeta, sendSuccess } from '../utils/response';

export async function listStockBalances(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { page, limit, search, sortBy, sortOrder, itemId, binId, warehouseId, batchNo, vinNo } =
      req.query as unknown as StockBalanceQuery;
    const skip = (page - 1) * limit;

    const where: Prisma.StockBalanceWhereInput = {
      ...(itemId ? { itemId } : {}),
      ...(binId ? { binId } : {}),
      ...(warehouseId ? { bin: { warehouseId } } : {}),
      ...(batchNo ? { batchNo: { contains: batchNo } } : {}),
      ...(vinNo ? { vinNo: { contains: vinNo } } : {}),
      ...(search
        ? {
            OR: [
              { batchNo: { contains: search } },
              { vinNo: { contains: search } },
              { item: { sku: { contains: search } } },
              { item: { barcode: { contains: search } } },
              { item: { name: { contains: search } } },
              { bin: { code: { contains: search } } },
            ],
          }
        : {}),
    };

    const allowedSortFields = new Set(['qtyOnHand', 'qtyReserved', 'batchNo', 'vinNo', 'updatedAt']);
    const orderField = sortBy && allowedSortFields.has(sortBy) ? sortBy : 'updatedAt';

    const [items, total] = await Promise.all([
      prisma.stockBalance.findMany({
        where,
        include: {
          item: {
            select: {
              id: true,
              sku: true,
              barcode: true,
              name: true,
              itemType: true,
              trackingMode: true,
              uom: { select: { id: true, code: true, name: true } },
            },
          },
          bin: {
            select: {
              id: true,
              code: true,
              name: true,
              zone: true,
              isFrozen: true,
              warehouse: { select: { id: true, code: true, name: true, warehouseType: true } },
            },
          },
        },
        skip,
        take: limit,
        orderBy: { [orderField]: sortOrder },
      }),
      prisma.stockBalance.count({ where }),
    ]);

    sendSuccess(res, items, { meta: buildPaginationMeta(page, limit, total) });
  } catch (error) {
    next(error);
  }
}

export async function listStockLedger(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const {
      page,
      limit,
      search,
      sortBy,
      sortOrder,
      itemId,
      binId,
      warehouseId,
      movementType,
      referenceType,
      referenceId,
      batchNo,
      vinNo,
      startDate,
      endDate,
    } = req.query as unknown as StockLedgerQuery;
    const skip = (page - 1) * limit;

    const where: Prisma.StockLedgerWhereInput = {
      ...(itemId ? { itemId } : {}),
      ...(binId ? { binId } : {}),
      ...(warehouseId ? { bin: { warehouseId } } : {}),
      ...(movementType ? { movementType } : {}),
      ...(referenceType ? { referenceType } : {}),
      ...(referenceId ? { referenceId } : {}),
      ...(batchNo ? { batchNo: { contains: batchNo } } : {}),
      ...(vinNo ? { vinNo: { contains: vinNo } } : {}),
      ...(startDate || endDate
        ? {
            createdAt: {
              ...(startDate ? { gte: startDate } : {}),
              ...(endDate ? { lte: endDate } : {}),
            },
          }
        : {}),
      ...(search
        ? {
            OR: [
              { referenceId: { contains: search } },
              { batchNo: { contains: search } },
              { vinNo: { contains: search } },
              { item: { sku: { contains: search } } },
              { item: { name: { contains: search } } },
            ],
          }
        : {}),
    };

    const allowedSortFields = new Set(['createdAt', 'movementType', 'qtyDelta', 'balanceAfter']);
    const orderField = sortBy && allowedSortFields.has(sortBy) ? sortBy : 'createdAt';

    const [items, total] = await Promise.all([
      prisma.stockLedger.findMany({
        where,
        include: {
          item: {
            select: {
              id: true,
              sku: true,
              name: true,
              trackingMode: true,
              uom: { select: { id: true, code: true, name: true } },
            },
          },
          bin: {
            select: {
              id: true,
              code: true,
              name: true,
              warehouse: { select: { id: true, code: true, name: true } },
            },
          },
        },
        skip,
        take: limit,
        orderBy: { [orderField]: sortOrder },
      }),
      prisma.stockLedger.count({ where }),
    ]);

    sendSuccess(res, items, { meta: buildPaginationMeta(page, limit, total) });
  } catch (error) {
    next(error);
  }
}

export async function recordStockMovement(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body as StockMovementInput;
    const result = await inventoryService.recordMovement({
      ...body,
      allowFrozenBin: false,
      userId: req.user!.id,
    });
    sendSuccess(res, result, { statusCode: 201, message: 'Mutasi stok berhasil dicatat.' });
  } catch (error) {
    next(error);
  }
}

export async function transferStock(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body as StockTransferInput;
    const result = await inventoryService.transferStock({
      ...body,
      userId: req.user!.id,
    });
    sendSuccess(res, result, { statusCode: 201, message: 'Transfer stok antar bin berhasil.' });
  } catch (error) {
    next(error);
  }
}

export async function adjustStock(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body as StockAdjustInput;
    const result = await inventoryService.adjustStock({
      ...body,
      allowFrozenBin: false,
      userId: req.user!.id,
    });
    sendSuccess(res, result, { statusCode: 201, message: 'Penyesuaian stok berhasil dicatat.' });
  } catch (error) {
    next(error);
  }
}

export async function reserveStock(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body as StockReserveInput;
    const result = await inventoryService.reserveStock({
      ...body,
      userId: req.user!.id,
    });
    sendSuccess(res, result, { statusCode: 201, message: 'Reservasi stok berhasil.' });
  } catch (error) {
    next(error);
  }
}

export async function releaseStockReservation(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body as StockReserveInput;
    const result = await inventoryService.releaseReservation({
      ...body,
      userId: req.user!.id,
    });
    sendSuccess(res, result, { statusCode: 201, message: 'Rilis reservasi stok berhasil.' });
  } catch (error) {
    next(error);
  }
}
