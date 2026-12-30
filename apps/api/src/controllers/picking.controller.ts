import { NextFunction, Request, Response } from 'express';
import {
  PickListStatus,
  PickWaveStatus,
  Prisma,
  SalesOrderStatus,
} from '@prisma/client';
import {
  CreatePickListInput,
  CreatePickWaveInput,
  PackPickListInput,
  PickListQuery,
  ScanPickItemInput,
} from '@wms/shared';
import { allocateStockLines } from '../lib/allocation';
import { prisma } from '../lib/prisma';
import { AppError } from '../middlewares/error.middleware';
import { buildPaginationMeta, sendSuccess } from '../utils/response';

const PICK_LIST_INCLUDE = {
  wave: { select: { id: true, waveNumber: true, status: true } },
  salesOrder: {
    select: {
      id: true,
      soNumber: true,
      status: true,
      customer: { select: { id: true, code: true, name: true } },
    },
  },
  items: {
    include: {
      item: { select: { id: true, sku: true, barcode: true, name: true, trackingMode: true, weightKg: true } },
      bin: {
        select: {
          id: true,
          code: true,
          zone: true,
          pickSequence: true,
          warehouse: { select: { id: true, code: true, name: true } },
        },
      },
    },
    orderBy: [{ bin: { pickSequence: 'asc' } }, { bin: { code: 'asc' } }],
  },
} satisfies Prisma.PickListInclude;

function generateDocNumber(prefix: string): string {
  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${stamp}-${rand}`;
}

async function buildPickLinesForSo(soId: string) {
  const so = await prisma.salesOrder.findUnique({
    where: { id: soId },
    include: {
      items: {
        include: {
          item: { select: { id: true, sku: true, name: true, pickStrategy: true } },
        },
      },
    },
  });
  if (!so) {
    throw new AppError(404, 'Sales Order tidak ditemukan.');
  }
  if (so.status === SalesOrderStatus.CANCELLED || so.status === SalesOrderStatus.SHIPPED) {
    throw new AppError(409, `SO berstatus ${so.status} tidak dapat dibuatkan Pick List.`);
  }

  const lines: Array<{
    soItemId: string;
    itemId: string;
    binId: string;
    batchNo: string;
    vinNo: string;
    qtyTarget: Prisma.Decimal;
  }> = [];

  for (const soItem of so.items) {
    const remaining = Math.max(0, Number(soItem.qtyOrdered) - Number(soItem.qtyPicked));
    if (remaining <= 0) continue;

    const balances = await prisma.stockBalance.findMany({
      where: { itemId: soItem.itemId, qtyOnHand: { gt: 0 } },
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

    // When SO is already RESERVED, include reserved balances as pickable candidates
    const rows = balances.map((b) => ({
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
      qtyReserved: so.status === SalesOrderStatus.RESERVED ? 0 : Number(b.qtyReserved),
      expiryDate: b.expiryDate,
      receivedAt: b.receivedAt ?? b.updatedAt,
    }));

    const alloc = allocateStockLines(rows, remaining, soItem.item.pickStrategy);
    if (alloc.allocations.length === 0) {
      throw new AppError(409, `Stok tidak tersedia untuk ${soItem.item.sku} (${soItem.item.name}).`);
    }

    for (const a of alloc.allocations) {
      lines.push({
        soItemId: soItem.id,
        itemId: a.itemId,
        binId: a.binId,
        batchNo: a.batchNo,
        vinNo: a.vinNo,
        qtyTarget: new Prisma.Decimal(a.qty),
      });
    }
  }

  if (lines.length === 0) {
    throw new AppError(400, 'Semua item pada Sales Order ini sudah selesai di-pick.');
  }

  return { so, lines };
}

export async function listPickLists(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { page, limit, search, sortBy, sortOrder, soId, waveId, status } =
      req.query as unknown as PickListQuery;
    const skip = (page - 1) * limit;

    const where: Prisma.PickListWhereInput = {
      ...(soId ? { soId } : {}),
      ...(waveId ? { waveId } : {}),
      ...(status ? { status } : {}),
      ...(search
        ? {
            OR: [
              { pickNumber: { contains: search } },
              { salesOrder: { soNumber: { contains: search } } },
              { salesOrder: { customer: { name: { contains: search } } } },
            ],
          }
        : {}),
    };

    const allowedSortFields = new Set(['pickNumber', 'status', 'createdAt']);
    const orderField = sortBy && allowedSortFields.has(sortBy) ? sortBy : 'createdAt';

    const [items, total] = await Promise.all([
      prisma.pickList.findMany({
        where,
        include: PICK_LIST_INCLUDE,
        skip,
        take: limit,
        orderBy: { [orderField]: sortOrder },
      }),
      prisma.pickList.count({ where }),
    ]);

    sendSuccess(res, items, { meta: buildPaginationMeta(page, limit, total) });
  } catch (error) {
    next(error);
  }
}

export async function getPickListById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const pickList = await prisma.pickList.findUnique({ where: { id }, include: PICK_LIST_INCLUDE });
    if (!pickList) {
      throw new AppError(404, 'Pick List tidak ditemukan.');
    }
    sendSuccess(res, pickList);
  } catch (error) {
    next(error);
  }
}

export async function createPickList(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body as CreatePickListInput;
    const { so, lines } = await buildPickLinesForSo(body.soId);

    const created = await prisma.$transaction(async (tx) => {
      const pl = await tx.pickList.create({
        data: {
          pickNumber: generateDocNumber('PL'),
          soId: so.id,
          status: PickListStatus.OPEN,
          assignedTo: body.assignedTo ?? req.user!.id,
          notes: body.notes ?? null,
          items: { create: lines },
        },
        include: PICK_LIST_INCLUDE,
      });

      await tx.salesOrder.update({
        where: { id: so.id },
        data: { status: SalesOrderStatus.PICKING },
      });

      return pl;
    });

    sendSuccess(res, created, { statusCode: 201, message: `Pick List ${created.pickNumber} dibuat.` });
  } catch (error) {
    next(error);
  }
}

export async function scanPickListItem(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const body = req.body as ScanPickItemInput;

    const pickList = await prisma.pickList.findUnique({
      where: { id },
      include: PICK_LIST_INCLUDE,
    });
    if (!pickList) {
      throw new AppError(404, 'Pick List tidak ditemukan.');
    }
    if (pickList.status === PickListStatus.PACKED || pickList.status === PickListStatus.CANCELLED) {
      throw new AppError(409, `Pick List berstatus ${pickList.status} tidak dapat discan.`);
    }

    const code = body.code.trim().toLowerCase();
    const targetLine = pickList.items.find((line) => {
      if (body.pickListItemId && line.id !== body.pickListItemId) return false;
      const remaining = Number(line.qtyTarget) - Number(line.qtyPicked);
      if (remaining <= 0) return false;
      return (
        line.item.sku.toLowerCase() === code ||
        (line.item.barcode && line.item.barcode.toLowerCase() === code) ||
        (line.vinNo && line.vinNo.toLowerCase() === code) ||
        (line.batchNo && line.batchNo.toLowerCase() === code)
      );
    });

    if (!targetLine) {
      throw new AppError(404, `Kode "${body.code}" tidak cocok dengan sisa item pada Pick List ini.`);
    }

    const remaining = Number(targetLine.qtyTarget) - Number(targetLine.qtyPicked);
    const incQty = Math.min(body.qty, remaining);

    const updated = await prisma.$transaction(async (tx) => {
      await tx.pickListItem.update({
        where: { id: targetLine.id },
        data: {
          qtyPicked: { increment: new Prisma.Decimal(incQty) },
          verifiedScan: true,
          pickedAt: new Date(),
        },
      });

      const refreshedLines = await tx.pickListItem.findMany({ where: { pickListId: pickList.id } });
      const allPicked = refreshedLines.every((l) => Number(l.qtyPicked) >= Number(l.qtyTarget));

      return tx.pickList.update({
        where: { id: pickList.id },
        data: { status: allPicked ? PickListStatus.PICKED : PickListStatus.PICKING },
        include: PICK_LIST_INCLUDE,
      });
    });

    sendSuccess(res, updated, {
      message: `Terverifikasi ${targetLine.item.sku} (+${incQty}).`,
    });
  } catch (error) {
    next(error);
  }
}

export async function packPickList(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const body = req.body as PackPickListInput;

    const pickList = await prisma.pickList.findUnique({
      where: { id },
      include: PICK_LIST_INCLUDE,
    });
    if (!pickList) {
      throw new AppError(404, 'Pick List tidak ditemukan.');
    }
    if (pickList.status === PickListStatus.CANCELLED) {
      throw new AppError(409, 'Pick List sudah dibatalkan.');
    }

    const unpicked = pickList.items.filter((l) => Number(l.qtyPicked) < Number(l.qtyTarget));
    if (unpicked.length > 0) {
      throw new AppError(
        409,
        `Masih ada ${unpicked.length} baris item yang belum selesai diverifikasi scan.`,
      );
    }

    const computedWeight =
      body.totalWeightKg !== undefined && body.totalWeightKg !== null
        ? body.totalWeightKg
        : pickList.items.reduce(
            (sum, l) => sum + Number(l.qtyPicked) * Number(l.item.weightKg ?? 0),
            0,
          );

    const updated = await prisma.$transaction(async (tx) => {
      const packed = await tx.pickList.update({
        where: { id: pickList.id },
        data: {
          status: PickListStatus.PACKED,
          packedAt: new Date(),
          packageCount: body.packageCount,
          totalWeightKg: new Prisma.Decimal(Number(computedWeight.toFixed(3))),
          ...(body.notes !== undefined ? { notes: body.notes } : {}),
        },
        include: PICK_LIST_INCLUDE,
      });

      await tx.salesOrder.update({
        where: { id: pickList.soId },
        data: { status: SalesOrderStatus.PACKED },
      });

      if (pickList.waveId) {
        const waveLists = await tx.pickList.findMany({ where: { waveId: pickList.waveId } });
        const allPacked = waveLists.every((wl) => wl.status === PickListStatus.PACKED);
        await tx.pickWave.update({
          where: { id: pickList.waveId },
          data: { status: allPacked ? PickWaveStatus.COMPLETED : PickWaveStatus.IN_PROGRESS },
        });
      }

      return packed;
    });

    sendSuccess(res, updated, { message: `Packing selesai (${body.packageCount} koli).` });
  } catch (error) {
    next(error);
  }
}

export async function listPickWaves(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const waves = await prisma.pickWave.findMany({
      include: {
        pickLists: {
          select: {
            id: true,
            pickNumber: true,
            status: true,
            salesOrder: { select: { soNumber: true, customer: { select: { name: true } } } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    sendSuccess(res, waves);
  } catch (error) {
    next(error);
  }
}

export async function createPickWave(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body as CreatePickWaveInput;
    const uniqueSoIds = Array.from(new Set(body.soIds));

    const built: Array<{ soId: string; lines: Awaited<ReturnType<typeof buildPickLinesForSo>>['lines'] }> = [];
    for (const soId of uniqueSoIds) {
      const { lines } = await buildPickLinesForSo(soId);
      built.push({ soId, lines });
    }

    const wave = await prisma.$transaction(async (tx) => {
      const createdWave = await tx.pickWave.create({
        data: {
          waveNumber: generateDocNumber('WAVE'),
          status: PickWaveStatus.OPEN,
          notes: body.notes ?? null,
          createdBy: req.user!.id,
        },
      });

      for (const entry of built) {
        await tx.pickList.create({
          data: {
            pickNumber: generateDocNumber('PL'),
            waveId: createdWave.id,
            soId: entry.soId,
            status: PickListStatus.OPEN,
            assignedTo: req.user!.id,
            items: { create: entry.lines },
          },
        });
        await tx.salesOrder.update({
          where: { id: entry.soId },
          data: { status: SalesOrderStatus.PICKING },
        });
      }

      return tx.pickWave.findUnique({
        where: { id: createdWave.id },
        include: { pickLists: { include: PICK_LIST_INCLUDE } },
      });
    });

    sendSuccess(res, wave, { statusCode: 201, message: `Wave dibuat untuk ${built.length} SO.` });
  } catch (error) {
    next(error);
  }
}
