import { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import {
  AllocationSuggestQuery,
  ExpiringStockQuery,
  PutawaySuggestQuery,
  StockAdjustInput,
  StockBalanceQuery,
  StockLedgerQuery,
  StockMovementInput,
  StockReserveInput,
  StockTransferInput,
} from '@wms/shared';
import { allocateStockLines } from '../lib/allocation';
import { rankPutawayBins } from '../lib/putaway';
import { prisma } from '../lib/prisma';
import { AppError } from '../middlewares/error.middleware';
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

export async function suggestPutawayBins(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { itemId, warehouseId, qty } = req.query as unknown as PutawaySuggestQuery;
    const item = await prisma.item.findUnique({
      where: { id: itemId },
      select: { id: true, sku: true, name: true, preferredZone: true },
    });
    if (!item) {
      throw new AppError(404, 'Item tidak ditemukan.');
    }

    const bins = await prisma.warehouseBin.findMany({
      where: { warehouseId, isActive: true },
      include: {
        warehouse: { select: { id: true, code: true, warehouseType: true } },
        stockBalances: {
          where: { qtyOnHand: { gt: 0 } },
          select: { itemId: true, qtyOnHand: true },
        },
      },
    });

    const candidates = bins.map((b) => {
      const currentTotalQty = b.stockBalances.reduce((s, sb) => s + Number(sb.qtyOnHand), 0);
      const sameItemQty = b.stockBalances
        .filter((sb) => sb.itemId === itemId)
        .reduce((s, sb) => s + Number(sb.qtyOnHand), 0);
      const distinctItemCount = new Set(b.stockBalances.map((sb) => sb.itemId)).size;
      return {
        id: b.id,
        code: b.code,
        name: b.name,
        zone: b.zone,
        warehouseId: b.warehouseId,
        warehouseCode: b.warehouse.code,
        warehouseType: b.warehouse.warehouseType,
        isActive: b.isActive,
        isFrozen: b.isFrozen,
        maxQty: b.maxQty !== null ? Number(b.maxQty) : null,
        pickSequence: b.pickSequence,
        allowMixedItems: b.allowMixedItems,
        currentTotalQty,
        sameItemQty,
        distinctItemCount,
      };
    });

    const ranked = rankPutawayBins(candidates, {
      itemId,
      incomingQty: qty,
      preferredZone: item.preferredZone,
    });

    sendSuccess(res, {
      item,
      suggestions: ranked.slice(0, 10),
    });
  } catch (error) {
    next(error);
  }
}

export async function suggestFefoAllocation(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { itemId, qty, warehouseId, strategy } = req.query as unknown as AllocationSuggestQuery;
    const item = await prisma.item.findUnique({
      where: { id: itemId },
      select: { id: true, sku: true, name: true, pickStrategy: true },
    });
    if (!item) {
      throw new AppError(404, 'Item tidak ditemukan.');
    }

    const balances = await prisma.stockBalance.findMany({
      where: {
        itemId,
        qtyOnHand: { gt: 0 },
        ...(warehouseId ? { bin: { warehouseId } } : {}),
      },
      include: {
        bin: {
          select: {
            id: true,
            code: true,
            zone: true,
            pickSequence: true,
            isFrozen: true,
            isActive: true,
            warehouse: { select: { code: true, warehouseType: true } },
          },
        },
      },
    });

    const result = allocateStockLines(
      balances.map((b) => ({
        id: b.id,
        itemId: b.itemId,
        binId: b.binId,
        binCode: b.bin.code,
        zone: b.bin.zone,
        pickSequence: b.bin.pickSequence,
        warehouseCode: b.bin.warehouse.code,
        warehouseType: b.bin.warehouse.warehouseType,
        isFrozen: b.bin.isFrozen,
        isActive: b.bin.isActive,
        batchNo: b.batchNo,
        vinNo: b.vinNo,
        qtyOnHand: Number(b.qtyOnHand),
        qtyReserved: Number(b.qtyReserved),
        expiryDate: b.expiryDate,
        receivedAt: b.receivedAt ?? b.updatedAt,
      })),
      qty,
      strategy ?? item.pickStrategy,
    );

    sendSuccess(res, {
      item,
      strategy: strategy ?? item.pickStrategy,
      ...result,
    });
  } catch (error) {
    next(error);
  }
}

export async function listExpiringStock(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { days, warehouseId, includeExpired } = req.query as unknown as ExpiringStockQuery;
    const now = new Date();
    const todayFloor = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const cutoff = new Date(todayFloor.getTime() + days * 24 * 60 * 60 * 1000);

    const rows = await prisma.stockBalance.findMany({
      where: {
        qtyOnHand: { gt: 0 },
        expiryDate: {
          not: null,
          lte: cutoff,
          ...(includeExpired ? {} : { gte: todayFloor }),
        },
        ...(warehouseId ? { bin: { warehouseId } } : {}),
      },
      include: {
        item: {
          select: { id: true, sku: true, name: true, uom: { select: { code: true } } },
        },
        bin: {
          select: { id: true, code: true, warehouse: { select: { id: true, code: true, name: true } } },
        },
      },
      orderBy: { expiryDate: 'asc' },
      take: 200,
    });

    const enriched = rows.map((r) => {
      const expTime = r.expiryDate ? r.expiryDate.getTime() : 0;
      const daysRemaining = Math.floor((expTime - todayFloor.getTime()) / (24 * 60 * 60 * 1000));
      return {
        ...r,
        qtyOnHand: Number(r.qtyOnHand),
        qtyReserved: Number(r.qtyReserved),
        daysRemaining,
        isExpired: daysRemaining < 0,
      };
    });

    sendSuccess(res, enriched);
  } catch (error) {
    next(error);
  }
}
