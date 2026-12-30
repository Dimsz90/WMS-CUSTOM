import { NextFunction, Request, Response } from 'express';
import { AbcClass, ItemType, Prisma, StockMovementType, StocktakeStatus, StocktakeType } from '@prisma/client';
import {
  CreateStocktakeInput,
  CyclePolicy,
  GenerateCycleCountInput,
  StocktakeQuery,
  UpdateStocktakeCountsInput,
} from '@wms/shared';
import { classifyAbc, DEFAULT_CYCLE_POLICY, isItemDueForCycleCount } from '../lib/abc';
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

      const countedItemIds = Array.from(new Set(stocktake.items.map((i) => i.itemId)));
      if (countedItemIds.length > 0) {
        await tx.item.updateMany({
          where: { id: { in: countedItemIds } },
          data: { lastCountedAt: new Date() },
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

const CYCLE_POLICY_KEY = 'cycle_count_policy';

async function loadCyclePolicy(): Promise<CyclePolicy> {
  const row = await prisma.appSetting.findUnique({ where: { key: CYCLE_POLICY_KEY } });
  if (!row || typeof row.value !== 'object' || row.value === null) {
    return { ...DEFAULT_CYCLE_POLICY };
  }
  const v = row.value as Partial<CyclePolicy>;
  return {
    A: Number(v.A) > 0 ? Number(v.A) : DEFAULT_CYCLE_POLICY.A,
    B: Number(v.B) > 0 ? Number(v.B) : DEFAULT_CYCLE_POLICY.B,
    C: Number(v.C) > 0 ? Number(v.C) : DEFAULT_CYCLE_POLICY.C,
  };
}

export async function getCyclePolicy(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const policy = await loadCyclePolicy();
    sendSuccess(res, policy);
  } catch (error) {
    next(error);
  }
}

export async function updateCyclePolicy(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body as CyclePolicy;
    await prisma.appSetting.upsert({
      where: { key: CYCLE_POLICY_KEY },
      create: { key: CYCLE_POLICY_KEY, value: body as unknown as Prisma.InputJsonValue },
      update: { value: body as unknown as Prisma.InputJsonValue },
    });
    sendSuccess(res, body, { message: 'Kebijakan interval cycle count disimpan.' });
  } catch (error) {
    next(error);
  }
}

export async function recalculateAbcClasses(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const since = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);
    const [items, outLedgers] = await Promise.all([
      prisma.item.findMany({
        where: { isActive: true, itemType: { not: ItemType.SERVICE_LTS } },
        select: { id: true, avgCost: true },
      }),
      prisma.stockLedger.findMany({
        where: { movementType: StockMovementType.OUT, createdAt: { gte: since } },
        select: { itemId: true, qtyDelta: true, totalCost: true },
      }),
    ]);

    const avgCostMap = new Map(items.map((i) => [i.id, Number(i.avgCost ?? 0)]));
    const valueMap = new Map<string, number>();
    for (const l of outLedgers) {
      const val =
        l.totalCost !== null
          ? Math.abs(Number(l.totalCost))
          : Math.abs(Number(l.qtyDelta)) * (avgCostMap.get(l.itemId) ?? 1);
      valueMap.set(l.itemId, (valueMap.get(l.itemId) ?? 0) + val);
    }

    const classified = classifyAbc(
      items.map((i) => ({ itemId: i.id, annualConsumptionValue: valueMap.get(i.id) ?? 0 })),
    );

    const byGrade: Record<AbcClass, string[]> = { A: [], B: [], C: [] };
    for (const c of classified) {
      byGrade[c.abcClass].push(c.itemId);
    }

    await prisma.$transaction([
      ...(byGrade.A.length > 0
        ? [prisma.item.updateMany({ where: { id: { in: byGrade.A } }, data: { abcClass: AbcClass.A } })]
        : []),
      ...(byGrade.B.length > 0
        ? [prisma.item.updateMany({ where: { id: { in: byGrade.B } }, data: { abcClass: AbcClass.B } })]
        : []),
      ...(byGrade.C.length > 0
        ? [prisma.item.updateMany({ where: { id: { in: byGrade.C } }, data: { abcClass: AbcClass.C } })]
        : []),
    ]);

    sendSuccess(
      res,
      {
        total: classified.length,
        counts: { A: byGrade.A.length, B: byGrade.B.length, C: byGrade.C.length },
      },
      { message: 'Klasifikasi ABC diperbarui.' },
    );
  } catch (error) {
    next(error);
  }
}

export async function listCycleCountDue(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const warehouseId =
      typeof req.query.warehouseId === 'string' && req.query.warehouseId.trim()
        ? req.query.warehouseId.trim()
        : undefined;
    const policy = await loadCyclePolicy();

    const items = await prisma.item.findMany({
      where: {
        isActive: true,
        itemType: { not: ItemType.SERVICE_LTS },
        ...(warehouseId ? { stockBalances: { some: { bin: { warehouseId }, qtyOnHand: { gt: 0 } } } } : {}),
      },
      select: {
        id: true,
        sku: true,
        name: true,
        abcClass: true,
        lastCountedAt: true,
        uom: { select: { code: true } },
        stockBalances: {
          where: warehouseId ? { bin: { warehouseId } } : undefined,
          select: { qtyOnHand: true, bin: { select: { code: true } } },
        },
      },
      orderBy: [{ abcClass: 'asc' }, { sku: 'asc' }],
    });

    const now = new Date();
    const dueList = items
      .map((it) => {
        const status = isItemDueForCycleCount(it.abcClass, it.lastCountedAt, policy, now);
        return {
          itemId: it.id,
          sku: it.sku,
          name: it.name,
          uomCode: it.uom.code,
          abcClass: it.abcClass ?? 'C',
          lastCountedAt: it.lastCountedAt,
          totalQty: it.stockBalances.reduce((s, b) => s + Number(b.qtyOnHand), 0),
          binCount: new Set(it.stockBalances.filter((b) => Number(b.qtyOnHand) > 0).map((b) => b.bin.code)).size,
          ...status,
        };
      })
      .filter((r) => r.due);

    sendSuccess(res, { policy, dueItems: dueList });
  } catch (error) {
    next(error);
  }
}

export async function generateCycleCount(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body as GenerateCycleCountInput;
    const policy = await loadCyclePolicy();
    const now = new Date();

    const balances = await prisma.stockBalance.findMany({
      where: {
        qtyOnHand: { gt: 0 },
        qtyReserved: 0,
        bin: { warehouseId: body.warehouseId, isActive: true, isFrozen: false },
      },
      include: {
        item: { select: { id: true, abcClass: true, lastCountedAt: true } },
      },
    });

    const dueBalances = balances
      .filter((b) => {
        const grade = b.item.abcClass ?? 'C';
        if (body.abcClasses && body.abcClasses.length > 0 && !body.abcClasses.includes(grade)) {
          return false;
        }
        return isItemDueForCycleCount(grade, b.item.lastCountedAt, policy, now).due;
      })
      .slice(0, body.maxItems);

    if (dueBalances.length === 0) {
      throw new AppError(400, 'Tidak ada item jatuh tempo cycle count di gudang ini.');
    }

    const binIds = Array.from(new Set(dueBalances.map((b) => b.binId)));

    const stocktake = await prisma.$transaction(async (tx) => {
      if (body.freezeBins && binIds.length > 0) {
        await tx.warehouseBin.updateMany({
          where: { id: { in: binIds } },
          data: { isFrozen: true },
        });
      }

      return tx.stocktake.create({
        data: {
          stNumber: `CC-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`,
          warehouseId: body.warehouseId,
          stocktakeType: StocktakeType.CYCLE,
          freezeBins: body.freezeBins,
          status: StocktakeStatus.COUNTING,
          notes: body.notes ?? 'Cycle Count ABC otomatis',
          items: {
            create: dueBalances.map((b) => ({
              binId: b.binId,
              itemId: b.itemId,
              batchNo: b.batchNo,
              vinNo: b.vinNo,
              systemQty: b.qtyOnHand,
            })),
          },
        },
        include: STOCKTAKE_INCLUDE,
      });
    });

    sendSuccess(res, stocktake, {
      statusCode: 201,
      message: `Cycle Count ${stocktake.stNumber} dibuat (${dueBalances.length} baris).`,
    });
  } catch (error) {
    next(error);
  }
}
