import { NextFunction, Request, Response } from 'express';
import {
  ItemType,
  ItemUnitStatus,
  PickListStatus,
  PickWaveStatus,
  Prisma,
  SalesOrderStatus,
  WorkOrderStatus,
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
import { inventoryService } from '../services/inventory.service';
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
  workOrder: {
    select: {
      id: true,
      woNumber: true,
      status: true,
      customer: { select: { id: true, code: true, name: true } },
      itemUnit: { select: { id: true, vinNo: true } },
      mechanic: { select: { id: true, fullName: true } },
    },
  },
  items: {
    include: {
      item: {
        select: {
          id: true,
          sku: true,
          barcode: true,
          name: true,
          itemType: true,
          trackingMode: true,
          weightKg: true,
          avgCost: true,
        },
      },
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

interface RawWoPartRequestRow {
  id: string;
  wo_id: string;
  item_id: string;
  qty_requested: Prisma.Decimal | string | number;
  status: string;
}

type BuiltPickLine = {
  soItemId?: string | null;
  woPartRequestId?: string | null;
  itemId: string;
  binId: string;
  batchNo: string;
  vinNo: string;
  qtyTarget: Prisma.Decimal;
};

async function buildPickLinesForSo(soId: string): Promise<{ lines: BuiltPickLine[] }> {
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

  const lines: BuiltPickLine[] = [];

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
        woPartRequestId: null,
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

  return { lines };
}

async function buildPickLinesForWo(woId: string): Promise<{ lines: BuiltPickLine[] }> {
  const wo = await prisma.workOrder.findUnique({ where: { id: woId } });
  if (!wo) {
    throw new AppError(404, 'Work Order tidak ditemukan.');
  }
  if (wo.status === WorkOrderStatus.COMPLETED) {
    throw new AppError(409, 'Work Order sudah COMPLETED.');
  }

  let pendingReqs: RawWoPartRequestRow[] = [];
  try {
    pendingReqs = await prisma.$queryRaw<RawWoPartRequestRow[]>`
      SELECT id, wo_id, item_id, qty_requested, status
      FROM wo_part_requests
      WHERE wo_id = ${woId} AND status = 'PENDING'
      ORDER BY created_at ASC
    `;
  } catch {
    pendingReqs = [];
  }

  if (pendingReqs.length === 0) {
    throw new AppError(400, `Work Order ${wo.woNumber} tidak memiliki permintaan part berstatus PENDING.`);
  }

  const itemIds = Array.from(new Set(pendingReqs.map((r) => r.item_id)));
  const dbItems = await prisma.item.findMany({
    where: { id: { in: itemIds } },
    select: { id: true, sku: true, name: true, itemType: true, pickStrategy: true },
  });
  const itemMap = new Map(dbItems.map((i) => [i.id, i]));

  const lines: BuiltPickLine[] = [];

  for (const pr of pendingReqs) {
    const it = itemMap.get(pr.item_id);
    if (!it || it.itemType === ItemType.SERVICE_LTS) continue;
    const needed = Number(pr.qty_requested);
    if (needed <= 0) continue;

    const balances = await prisma.stockBalance.findMany({
      where: { itemId: it.id, qtyOnHand: { gt: 0 } },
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

    const alloc = allocateStockLines(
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
      needed,
      it.pickStrategy,
    );

    if (alloc.allocations.length === 0) {
      throw new AppError(409, `Stok tidak tersedia untuk part ${it.sku} (${it.name}).`);
    }

    for (const a of alloc.allocations) {
      lines.push({
        soItemId: null,
        woPartRequestId: pr.id,
        itemId: a.itemId,
        binId: a.binId,
        batchNo: a.batchNo,
        vinNo: a.vinNo,
        qtyTarget: new Prisma.Decimal(a.qty),
      });
    }
  }

  if (lines.length === 0) {
    throw new AppError(400, 'Tidak ada part fisik yang perlu di-pick untuk Work Order ini.');
  }

  return { lines };
}

export async function listPickLists(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { page, limit, search, sortBy, sortOrder, soId, woId, source, waveId, status } =
      req.query as unknown as PickListQuery;
    const skip = (page - 1) * limit;

    const where: Prisma.PickListWhereInput = {
      ...(soId ? { soId } : {}),
      ...(woId ? { woId } : {}),
      ...(source === 'WO' ? { woId: { not: null } } : {}),
      ...(source === 'SO' ? { soId: { not: null } } : {}),
      ...(waveId ? { waveId } : {}),
      ...(status ? { status } : {}),
      ...(search
        ? {
            OR: [
              { pickNumber: { contains: search } },
              { salesOrder: { soNumber: { contains: search } } },
              { salesOrder: { customer: { name: { contains: search } } } },
              { workOrder: { woNumber: { contains: search } } },
              { workOrder: { customer: { name: { contains: search } } } },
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

    if (body.woId) {
      const { lines } = await buildPickLinesForWo(body.woId);
      const created = await prisma.pickList.create({
        data: {
          pickNumber: generateDocNumber('PL-WO'),
          woId: body.woId,
          soId: null,
          status: PickListStatus.OPEN,
          assignedTo: body.assignedTo ?? req.user!.id,
          notes: body.notes ?? null,
          items: { create: lines },
        },
        include: PICK_LIST_INCLUDE,
      });
      sendSuccess(res, created, { statusCode: 201, message: `Pick List WO ${created.pickNumber} dibuat.` });
      return;
    }

    const { lines } = await buildPickLinesForSo(body.soId!);
    const created = await prisma.$transaction(async (tx) => {
      const pl = await tx.pickList.create({
        data: {
          pickNumber: generateDocNumber('PL'),
          soId: body.soId!,
          woId: null,
          status: PickListStatus.OPEN,
          assignedTo: body.assignedTo ?? req.user!.id,
          notes: body.notes ?? null,
          items: { create: lines },
        },
        include: PICK_LIST_INCLUDE,
      });

      await tx.salesOrder.update({
        where: { id: body.soId! },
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
    if (pickList.status === PickListStatus.CANCELLED || pickList.status === PickListStatus.PACKED) {
      throw new AppError(409, `Pick List sudah berstatus ${pickList.status}.`);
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

    // If this Pick List is for a Work Order, issue stock OUT & fulfill wo_part_requests
    if (pickList.woId && pickList.workOrder) {
      const woNumber = pickList.workOrder.woNumber;
      const issuedRequestIds = new Set<string>();

      for (const line of pickList.items) {
        if (line.item.itemType !== ItemType.SERVICE_LTS) {
          await inventoryService.recordMovement({
            itemId: line.itemId,
            binId: line.binId,
            direction: 'OUT',
            qty: line.qtyPicked,
            batchNo: line.batchNo || null,
            vinNo: line.vinNo || null,
            referenceType: 'WORK_ORDER',
            referenceId: woNumber,
            userId: req.user!.id,
            outboundUnitStatus: ItemUnitStatus.IN_SERVICE,
            notes: `Pick & Pack WO ${woNumber} (${pickList.pickNumber})`,
          });
        }

        await prisma.woItem.create({
          data: {
            woId: pickList.woId,
            itemId: line.itemId,
            batchNo: line.batchNo,
            binId: line.binId,
            qtyUsed: line.qtyPicked,
            unitPrice: line.item.avgCost ?? new Prisma.Decimal(0),
          },
        });

        if (line.woPartRequestId) {
          issuedRequestIds.add(line.woPartRequestId);
        }
      }

      if (issuedRequestIds.size > 0) {
        await prisma.$executeRaw`
          UPDATE wo_part_requests
          SET status = 'ISSUED', issued_by = ${req.user!.id}, issued_at = NOW(3)
          WHERE wo_id = ${pickList.woId} AND id IN (${Prisma.join(Array.from(issuedRequestIds))}) AND status = 'PENDING'
        `;
      }

      const remainingRows = await prisma
        .$queryRaw<Array<{ cnt: bigint | number }>>`
          SELECT COUNT(*) AS cnt FROM wo_part_requests WHERE wo_id = ${pickList.woId} AND status = 'PENDING'
        `
        .catch(() => [{ cnt: 0 }]);
      const pendingLeft = Number(remainingRows[0]?.cnt ?? 0);

      await prisma.workOrder.update({
        where: { id: pickList.woId },
        data: {
          status: pendingLeft === 0 ? WorkOrderStatus.IN_PROGRESS : WorkOrderStatus.WAITING_PARTS,
        },
      });
    }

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

      if (pickList.soId) {
        await tx.salesOrder.update({
          where: { id: pickList.soId },
          data: { status: SalesOrderStatus.PACKED },
        });
      }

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

    sendSuccess(res, updated, {
      message: pickList.woId
        ? `Packing selesai (${body.packageCount} koli) & part diserahkan ke WO.`
        : `Packing selesai (${body.packageCount} koli).`,
    });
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
            workOrder: { select: { woNumber: true, customer: { select: { name: true } } } },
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
    const uniqueSoIds = Array.from(new Set(body.soIds ?? []));
    const uniqueWoIds = Array.from(new Set(body.woIds ?? []));

    const builtSo: Array<{ soId: string; lines: BuiltPickLine[] }> = [];
    for (const soId of uniqueSoIds) {
      const { lines } = await buildPickLinesForSo(soId);
      builtSo.push({ soId, lines });
    }

    const builtWo: Array<{ woId: string; lines: BuiltPickLine[] }> = [];
    for (const woId of uniqueWoIds) {
      const { lines } = await buildPickLinesForWo(woId);
      builtWo.push({ woId, lines });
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

      for (const entry of builtWo) {
        await tx.pickList.create({
          data: {
            pickNumber: generateDocNumber('PL-WO'),
            waveId: createdWave.id,
            woId: entry.woId,
            soId: null,
            status: PickListStatus.OPEN,
            assignedTo: req.user!.id,
            items: { create: entry.lines },
          },
        });
      }

      for (const entry of builtSo) {
        await tx.pickList.create({
          data: {
            pickNumber: generateDocNumber('PL'),
            waveId: createdWave.id,
            soId: entry.soId,
            woId: null,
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

    const totalCount = builtWo.length + builtSo.length;
    sendSuccess(res, wave, { statusCode: 201, message: `Wave dibuat untuk ${totalCount} order.` });
  } catch (error) {
    next(error);
  }
}
