import { NextFunction, Request, Response } from 'express';
import { Prisma, StocktakeStatus } from '@prisma/client';
import {
  CreateStocktakeInput,
  StocktakeQuery,
  UpdateStocktakeCountsInput,
} from '@wms/shared';
import { prisma } from '../lib/prisma';
import { AppError } from '../middlewares/error.middleware';
import { inventoryService } from '../services/inventory.service';
import { buildPaginationMeta, sendSuccess } from '../utils/response';

const STOCKTAKE_INCLUDE = {
  warehouse: { select: { id: true, code: true, name: true, warehouseType: true } },
  items: {
    include: {
      bin: { select: { id: true, code: true, name: true, isFrozen: true } },
      item: { select: { id: true, sku: true, barcode: true, name: true, trackingMode: true } },
    },
  },
} satisfies Prisma.StocktakeInclude;

function generateStocktakeNumber(): string {
  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `ST-${stamp}-${rand}`;
}

export async function listStocktakes(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { page, limit, search, sortBy, sortOrder, warehouseId, status } =
      req.query as unknown as StocktakeQuery;
    const skip = (page - 1) * limit;

    const where: Prisma.StocktakeWhereInput = {
      ...(warehouseId ? { warehouseId } : {}),
      ...(status ? { status } : {}),
      ...(search ? { stNumber: { contains: search } } : {}),
    };

    const allowedSortFields = new Set(['stNumber', 'status', 'createdAt']);
    const orderField = sortBy && allowedSortFields.has(sortBy) ? sortBy : 'createdAt';

    const [items, total] = await Promise.all([
      prisma.stocktake.findMany({
        where,
        include: {
          warehouse: { select: { id: true, code: true, name: true } },
          _count: { select: { items: true } },
        },
        skip,
        take: limit,
        orderBy: { [orderField]: sortOrder },
      }),
      prisma.stocktake.count({ where }),
    ]);

    sendSuccess(res, items, { meta: buildPaginationMeta(page, limit, total) });
  } catch (error) {
    next(error);
  }
}

export async function getStocktakeById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const stocktake = await prisma.stocktake.findUnique({
      where: { id },
      include: STOCKTAKE_INCLUDE,
    });

    if (!stocktake) {
      throw new AppError(404, 'Dokumen Stocktake tidak ditemukan.');
    }

    sendSuccess(res, stocktake);
  } catch (error) {
    next(error);
  }
}

export async function createStocktake(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body as CreateStocktakeInput;

    const bins = await prisma.warehouseBin.findMany({
      where: {
        warehouseId: body.warehouseId,
        isActive: true,
        ...(body.binIds && body.binIds.length > 0 ? { id: { in: body.binIds } } : {}),
      },
      select: { id: true },
    });

    if (bins.length === 0) {
      throw new AppError(400, 'Tidak ditemukan bin aktif pada gudang yang dipilih.');
    }

    const binIds = bins.map((b) => b.id);
    const balances = await prisma.stockBalance.findMany({
      where: { binId: { in: binIds } },
      include: { bin: { select: { code: true } } },
    });

    const reservedBalances = balances.filter((b) => Number(b.qtyReserved) > 0);
    if (reservedBalances.length > 0) {
      const affectedBins = Array.from(new Set(reservedBalances.map((b) => b.bin.code)));
      throw new AppError(
        409,
        `Tidak dapat memulai Stocktake karena masih ada reservasi stok aktif pada bin: ${affectedBins.join(', ')}. Selesaikan pengiriman (DO) atau batalkan Sales Order terlebih dahulu.`,
      );
    }

    const stocktake = await prisma.$transaction(async (tx) => {
      if (body.freezeBins) {
        await tx.warehouseBin.updateMany({
          where: { id: { in: binIds } },
          data: { isFrozen: true },
        });
      }

      return tx.stocktake.create({
        data: {
          stNumber: body.stNumber || generateStocktakeNumber(),
          warehouseId: body.warehouseId,
          freezeBins: body.freezeBins ?? true,
          status: StocktakeStatus.COUNTING,
          notes: body.notes ?? null,
          items: {
            create: balances.map((bal) => ({
              binId: bal.binId,
              itemId: bal.itemId,
              batchNo: bal.batchNo,
              vinNo: bal.vinNo,
              systemQty: bal.qtyOnHand,
            })),
          },
        },
        include: STOCKTAKE_INCLUDE,
      });
    });

    sendSuccess(res, stocktake, { statusCode: 201, message: 'Sesi Stocktake berhasil dibuat.' });
  } catch (error) {
    next(error);
  }
}

export async function updateStocktakeCounts(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const body = req.body as UpdateStocktakeCountsInput;

    const stocktake = await prisma.stocktake.findUnique({
      where: { id },
      include: { items: true },
    });

    if (!stocktake) {
      throw new AppError(404, 'Dokumen Stocktake tidak ditemukan.');
    }
    if (stocktake.status === StocktakeStatus.APPROVED) {
      throw new AppError(409, 'Stocktake yang sudah APPROVED tidak dapat diubah.');
    }

    const itemMap = new Map(stocktake.items.map((item) => [item.id, item]));
    for (const entry of body.items) {
      if (!itemMap.has(entry.stocktakeItemId)) {
        throw new AppError(400, `Stocktake Item ${entry.stocktakeItemId} tidak ditemukan dalam sesi ini.`);
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      for (const entry of body.items) {
        const existingItem = itemMap.get(entry.stocktakeItemId)!;
        const physical = new Prisma.Decimal(entry.physicalQty);
        const variance = physical.minus(existingItem.systemQty);

        await tx.stocktakeItem.update({
          where: { id: existingItem.id },
          data: {
            physicalQty: physical,
            varianceQty: variance,
          },
        });
      }

      return tx.stocktake.update({
        where: { id },
        data: {
          status: body.markReadyForReview ? StocktakeStatus.REVIEW : StocktakeStatus.COUNTING,
        },
        include: STOCKTAKE_INCLUDE,
      });
    });

    sendSuccess(res, updated, { message: 'Hasil perhitungan fisik Stocktake berhasil disimpan.' });
  } catch (error) {
    next(error);
  }
}

export async function approveStocktake(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };

    const stocktake = await prisma.stocktake.findUnique({
      where: { id },
      include: { items: true },
    });

    if (!stocktake) {
      throw new AppError(404, 'Dokumen Stocktake tidak ditemukan.');
    }
    if (stocktake.status === StocktakeStatus.APPROVED) {
      throw new AppError(409, 'Stocktake sudah berstatus APPROVED.');
    }

    for (const item of stocktake.items) {
      const variance = item.varianceQty ? Number(item.varianceQty) : 0;
      if (variance !== 0) {
        await inventoryService.adjustStock({
          itemId: item.itemId,
          binId: item.binId,
          qtyDelta: variance,
          batchNo: item.batchNo || null,
          vinNo: item.vinNo || null,
          referenceType: 'STOCKTAKE',
          referenceId: stocktake.stNumber,
          userId: req.user!.id,
          allowFrozenBin: true,
          notes: `Finalisasi Stocktake ${stocktake.stNumber}`,
        });
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (stocktake.freezeBins) {
        await tx.warehouseBin.updateMany({
          where: { warehouseId: stocktake.warehouseId, isFrozen: true },
          data: { isFrozen: false },
        });
      }

      return tx.stocktake.update({
        where: { id },
        data: { status: StocktakeStatus.APPROVED },
        include: STOCKTAKE_INCLUDE,
      });
    });

    sendSuccess(res, updated, { message: 'Stocktake berhasil di-approve dan saldo stok telah disesuaikan.' });
  } catch (error) {
    next(error);
  }
}
