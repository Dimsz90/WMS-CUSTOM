import { NextFunction, Request, Response } from 'express';
import { ClearanceStatus, InspectionStatus, PoType, Prisma, PurchaseStatus, WarehouseType } from '@prisma/client';
import { CreateGrnInput, GrnQuery, InspectGrnInput } from '@wms/shared';
import { prisma } from '../lib/prisma';
import { AppError } from '../middlewares/error.middleware';
import { inventoryService } from '../services/inventory.service';
import { buildPaginationMeta, sendSuccess } from '../utils/response';

const GRN_INCLUDE = {
  purchase: {
    select: {
      id: true,
      poNumber: true,
      poType: true,
      status: true,
      supplier: { select: { id: true, code: true, name: true } },
      items: {
        select: {
          id: true,
          itemId: true,
          qtyOrdered: true,
          qtyReceived: true,
          item: { select: { sku: true, name: true } },
        },
      },
    },
  },
  warehouse: { select: { id: true, code: true, name: true, warehouseType: true } },
  inspector: { select: { id: true, username: true, fullName: true } },
  approver: { select: { id: true, username: true, fullName: true } },
  items: {
    include: {
      item: { select: { id: true, sku: true, name: true, trackingMode: true } },
      targetBin: { select: { id: true, code: true, name: true } },
    },
  },
} satisfies Prisma.GoodsReceiptInclude;

function generateGrnNumber(): string {
  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `GRN-${stamp}-${rand}`;
}

export async function listGoodsReceipts(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { page, limit, search, sortBy, sortOrder, purchaseId, supplierId, warehouseId, inspectionStatus } =
      req.query as unknown as GrnQuery;
    const skip = (page - 1) * limit;

    const where: Prisma.GoodsReceiptWhereInput = {
      ...(purchaseId ? { purchaseId } : {}),
      ...(supplierId ? { purchase: { supplierId } } : {}),
      ...(warehouseId ? { warehouseId } : {}),
      ...(inspectionStatus ? { inspectionStatus } : {}),
      ...(search
        ? {
            OR: [
              { grnNumber: { contains: search } },
              { purchase: { poNumber: { contains: search } } },
            ],
          }
        : {}),
    };

    const allowedSortFields = new Set(['grnNumber', 'inspectionStatus', 'createdAt']);
    const orderField = sortBy && allowedSortFields.has(sortBy) ? sortBy : 'createdAt';

    const [items, total] = await Promise.all([
      prisma.goodsReceipt.findMany({
        where,
        include: GRN_INCLUDE,
        skip,
        take: limit,
        orderBy: { [orderField]: sortOrder },
      }),
      prisma.goodsReceipt.count({ where }),
    ]);

    sendSuccess(res, items, { meta: buildPaginationMeta(page, limit, total) });
  } catch (error) {
    next(error);
  }
}

export async function getGoodsReceiptById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const grn = await prisma.goodsReceipt.findUnique({
      where: { id },
      include: GRN_INCLUDE,
    });

    if (!grn) {
      throw new AppError(404, 'Goods Receipt (GRN) tidak ditemukan.');
    }

    sendSuccess(res, grn);
  } catch (error) {
    next(error);
  }
}

export async function createGoodsReceipt(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body as CreateGrnInput;

    const purchase = await prisma.purchase.findUnique({
      where: { id: body.purchaseId },
      include: { items: true, importClearance: true },
    });

    if (!purchase) {
      throw new AppError(404, 'Purchase Order tidak ditemukan.');
    }
    if (purchase.status !== PurchaseStatus.APPROVED && purchase.status !== PurchaseStatus.PARTIAL_RECEIVED) {
      throw new AppError(409, `PO berstatus ${purchase.status} belum dapat menerima barang.`);
    }
    if (
      (purchase.poType === PoType.IMPORT || purchase.poType === PoType.CKD_SKD) &&
      purchase.importClearance?.clearanceStatus !== ClearanceStatus.SPPB_RELEASED
    ) {
      throw new AppError(409, 'Dokumen Import Clearance belum berstatus SPPB_RELEASED.');
    }

    // Sum existing PENDING GRN tally per purchaseItemId to prevent double/over-tally GRNs
    const pendingGrnItems = await prisma.grnItem.findMany({
      where: {
        grn: {
          purchaseId: body.purchaseId,
          inspectionStatus: InspectionStatus.PENDING,
        },
      },
      select: { purchaseItemId: true, qtyTally: true },
    });
    const pendingTallyMap = new Map<string, number>();
    for (const pgi of pendingGrnItems) {
      pendingTallyMap.set(
        pgi.purchaseItemId,
        (pendingTallyMap.get(pgi.purchaseItemId) ?? 0) + Number(pgi.qtyTally),
      );
    }

    // Aggregate requested tally per purchaseItemId inside this payload too
    const requestedTallyMap = new Map<string, number>();
    const poItemMap = new Map(purchase.items.map((pi) => [pi.id, pi]));
    for (const item of body.items) {
      const poItem = poItemMap.get(item.purchaseItemId);
      if (!poItem) {
        throw new AppError(400, `Purchase Item ${item.purchaseItemId} tidak termasuk dalam PO ini.`);
      }
      requestedTallyMap.set(
        item.purchaseItemId,
        (requestedTallyMap.get(item.purchaseItemId) ?? 0) + Number(item.qtyTally),
      );
    }

    for (const [poItemId, totalRequested] of requestedTallyMap.entries()) {
      const poItem = poItemMap.get(poItemId)!;
      const pendingTally = pendingTallyMap.get(poItemId) ?? 0;
      const remaining = Number(poItem.qtyOrdered) - Number(poItem.qtyReceived) - pendingTally;
      if (totalRequested > remaining) {
        const msg =
          pendingTally > 0
            ? `Tidak bisa membuat GRN ganda: sisa pesanan belum diterima/pending QC tinggal ${Math.max(0, remaining)} (sedang ada ${pendingTally} di GRN berstatus PENDING). Selesaikan atau hapus GRN PENDING terlebih dahulu.`
            : `Qty tally (${totalRequested}) melebihi sisa pesanan (${Math.max(0, remaining)}).`;
        throw new AppError(409, msg);
      }
    }

    const grn = await prisma.goodsReceipt.create({
      data: {
        grnNumber: body.grnNumber || generateGrnNumber(),
        purchaseId: body.purchaseId,
        warehouseId: body.warehouseId,
        inspectionStatus: InspectionStatus.PENDING,
        inspectedBy: req.user!.id,
        notes: body.notes ?? null,
        items: {
          create: body.items.map((item) => {
            const poItem = poItemMap.get(item.purchaseItemId)!;
            return {
              purchaseItemId: item.purchaseItemId,
              itemId: poItem.itemId,
              qtyTally: new Prisma.Decimal(item.qtyTally),
              batchNo: item.batchNo ?? '',
              expiryDate: item.expiryDate ?? null,
              vinNo: item.vinNo ?? '',
              targetBinId: item.targetBinId,
            };
          }),
        },
      },
      include: GRN_INCLUDE,
    });

    sendSuccess(res, grn, { statusCode: 201, message: 'Draft GRN berhasil dibuat dan menunggu inspeksi.' });
  } catch (error) {
    next(error);
  }
}

export async function inspectGoodsReceipt(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const body = req.body as InspectGrnInput;

    const grn = await prisma.goodsReceipt.findUnique({
      where: { id },
      include: { items: true, purchase: { include: { items: true } } },
    });

    if (!grn) {
      throw new AppError(404, 'Goods Receipt (GRN) tidak ditemukan.');
    }
    if (grn.inspectionStatus !== InspectionStatus.PENDING) {
      throw new AppError(409, `GRN sudah berstatus ${grn.inspectionStatus}.`);
    }

    const grnItemMap = new Map(grn.items.map((item) => [item.id, item]));
    const poItemMap = new Map(grn.purchase.items.map((pi) => [pi.id, pi]));
    let totalAccepted = 0;
    let totalRejected = 0;

    for (const decision of body.items) {
      const grnItem = grnItemMap.get(decision.grnItemId);
      if (!grnItem) {
        throw new AppError(400, `GRN Item ${decision.grnItemId} tidak ditemukan dalam GRN ini.`);
      }
      const tally = Number(grnItem.qtyTally);
      if (decision.qtyAccepted + decision.qtyRejected !== tally) {
        throw new AppError(
          400,
          `Jumlah accepted + rejected (${decision.qtyAccepted + decision.qtyRejected}) harus sama dengan qty tally (${tally}).`,
        );
      }
      const poItem = poItemMap.get(grnItem.purchaseItemId);
      if (poItem) {
        const remainingAllowed = Number(poItem.qtyOrdered) - Number(poItem.qtyReceived);
        if (decision.qtyAccepted > remainingAllowed) {
          throw new AppError(
            409,
            `Qty diterima (${decision.qtyAccepted}) melebihi sisa pesanan PO (${Math.max(0, remainingAllowed)}). Hapus GRN duplikat yang masih PENDING.`,
          );
        }
      }
      totalAccepted += decision.qtyAccepted;
      totalRejected += decision.qtyRejected;
    }

    const finalStatus: InspectionStatus =
      totalAccepted === 0
        ? InspectionStatus.REJECTED
        : totalRejected > 0
          ? InspectionStatus.PARTIAL_REJECT
          : InspectionStatus.PASSED;

    if (totalRejected > 0 && (!body.notes || !body.notes.trim())) {
      throw new AppError(400, 'Alasan penolakan (notes) wajib diisi jika terdapat barang yang ditolak.');
    }

    let quarantineBinId: string | null = null;
    if (totalRejected > 0) {
      const qrnBin = await prisma.warehouseBin.findFirst({
        where: {
          isActive: true,
          isFrozen: false,
          warehouse: { warehouseType: WarehouseType.QUARANTINE },
        },
        select: { id: true },
        orderBy: { code: 'asc' },
      });
      quarantineBinId = qrnBin?.id ?? null;
    }

    for (const decision of body.items) {
      const grnItem = grnItemMap.get(decision.grnItemId)!;
      const targetBinId = decision.targetBinId ?? grnItem.targetBinId;

      const poItem = poItemMap.get(grnItem.purchaseItemId);

      if (decision.qtyAccepted > 0) {
        await inventoryService.recordMovement({
          itemId: grnItem.itemId,
          binId: targetBinId,
          direction: 'IN',
          qty: decision.qtyAccepted,
          batchNo: grnItem.batchNo || null,
          expiryDate: grnItem.expiryDate ?? null,
          unitCost: poItem ? poItem.unitPrice : null,
          vinNo: grnItem.vinNo || null,
          referenceType: 'GRN',
          referenceId: grn.grnNumber,
          userId: req.user!.id,
          notes: `Receiving GRN ${grn.grnNumber}`,
        });
      }

      if (decision.qtyRejected > 0 && quarantineBinId) {
        await inventoryService.recordMovement({
          itemId: grnItem.itemId,
          binId: quarantineBinId,
          direction: 'IN',
          qty: decision.qtyRejected,
          batchNo: grnItem.batchNo || null,
          expiryDate: grnItem.expiryDate ?? null,
          vinNo: grnItem.vinNo || null,
          referenceType: 'GRN_QUARANTINE',
          referenceId: grn.grnNumber,
          userId: req.user!.id,
          notes: `Karantina reject QC (${grn.grnNumber}): ${body.notes?.trim() ?? ''}`,
        });
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      for (const decision of body.items) {
        const grnItem = grnItemMap.get(decision.grnItemId)!;
        await tx.grnItem.update({
          where: { id: grnItem.id },
          data: {
            qtyAccepted: new Prisma.Decimal(decision.qtyAccepted),
            qtyRejected: new Prisma.Decimal(decision.qtyRejected),
            targetBinId: decision.targetBinId ?? grnItem.targetBinId,
          },
        });

        if (decision.qtyAccepted > 0) {
          await tx.purchaseItem.update({
            where: { id: grnItem.purchaseItemId },
            data: {
              qtyReceived: { increment: new Prisma.Decimal(decision.qtyAccepted) },
            },
          });
        }
      }

      const refreshedPoItems = await tx.purchaseItem.findMany({
        where: { purchaseId: grn.purchaseId },
      });
      const allCompleted = refreshedPoItems.every(
        (pi) => Number(pi.qtyReceived) >= Number(pi.qtyOrdered),
      );
      const anyReceived = refreshedPoItems.some((pi) => Number(pi.qtyReceived) > 0);

      await tx.purchase.update({
        where: { id: grn.purchaseId },
        data: {
          status: allCompleted
            ? PurchaseStatus.COMPLETED
            : anyReceived
              ? PurchaseStatus.PARTIAL_RECEIVED
              : PurchaseStatus.APPROVED,
        },
      });

      return tx.goodsReceipt.update({
        where: { id },
        data: {
          inspectionStatus: finalStatus,
          approvedBy: req.user!.id,
          ...(body.notes !== undefined ? { notes: body.notes } : {}),
        },
        include: GRN_INCLUDE,
      });
    });

    sendSuccess(res, updated, { message: `Inspeksi GRN selesai dengan status ${finalStatus}.` });
  } catch (error) {
    next(error);
  }
}

export async function deletePendingGoodsReceipt(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const grn = await prisma.goodsReceipt.findUnique({ where: { id } });

    if (!grn) {
      throw new AppError(404, 'Goods Receipt (GRN) tidak ditemukan.');
    }
    if (grn.inspectionStatus !== InspectionStatus.PENDING) {
      throw new AppError(409, `GRN berstatus ${grn.inspectionStatus} tidak dapat dihapus karena stok sudah diposting.`);
    }

    await prisma.goodsReceipt.delete({ where: { id } });
    sendSuccess(res, { id, grnNumber: grn.grnNumber }, { message: `Draft GRN ${grn.grnNumber} berhasil dihapus.` });
  } catch (error) {
    next(error);
  }
}
