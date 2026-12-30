import { NextFunction, Request, Response } from 'express';
import { AsnStatus, InspectionStatus, Prisma, PurchaseStatus } from '@prisma/client';
import {
  AsnQuery,
  CreateAsnInput,
  CreateGrnFromAsnInput,
  UpdateAsnStatusInput,
} from '@wms/shared';
import { prisma } from '../lib/prisma';
import { rankPutawayBins } from '../lib/putaway';
import { AppError } from '../middlewares/error.middleware';
import { buildPaginationMeta, sendSuccess } from '../utils/response';

const ASN_INCLUDE = {
  purchase: {
    select: {
      id: true,
      poNumber: true,
      poType: true,
      status: true,
      supplier: { select: { id: true, code: true, name: true } },
    },
  },
  warehouse: { select: { id: true, code: true, name: true } },
  items: {
    include: {
      item: { select: { id: true, sku: true, name: true, preferredZone: true, trackingMode: true } },
      purchaseItem: { select: { id: true, qtyOrdered: true, qtyReceived: true, unitPrice: true } },
    },
  },
} satisfies Prisma.AsnInclude;

function generateDocNumber(prefix: string): string {
  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${stamp}-${rand}`;
}

export async function listAsns(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { page, limit, search, sortBy, sortOrder, purchaseId, warehouseId, status } =
      req.query as unknown as AsnQuery;
    const skip = (page - 1) * limit;

    const where: Prisma.AsnWhereInput = {
      ...(purchaseId ? { purchaseId } : {}),
      ...(warehouseId ? { warehouseId } : {}),
      ...(status ? { status } : {}),
      ...(search
        ? {
            OR: [
              { asnNumber: { contains: search } },
              { dockDoor: { contains: search } },
              { carrierName: { contains: search } },
              { vehiclePlate: { contains: search } },
              { purchase: { poNumber: { contains: search } } },
            ],
          }
        : {}),
    };

    const allowedSortFields = new Set(['asnNumber', 'expectedArrival', 'status', 'createdAt']);
    const orderField = sortBy && allowedSortFields.has(sortBy) ? sortBy : 'expectedArrival';

    const [items, total] = await Promise.all([
      prisma.asn.findMany({
        where,
        include: ASN_INCLUDE,
        skip,
        take: limit,
        orderBy: { [orderField]: sortOrder },
      }),
      prisma.asn.count({ where }),
    ]);

    sendSuccess(res, items, { meta: buildPaginationMeta(page, limit, total) });
  } catch (error) {
    next(error);
  }
}

export async function getAsnById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const asn = await prisma.asn.findUnique({ where: { id }, include: ASN_INCLUDE });
    if (!asn) {
      throw new AppError(404, 'ASN tidak ditemukan.');
    }
    sendSuccess(res, asn);
  } catch (error) {
    next(error);
  }
}

export async function createAsn(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body as CreateAsnInput;
    const purchase = await prisma.purchase.findUnique({
      where: { id: body.purchaseId },
      include: { items: true },
    });
    if (!purchase) {
      throw new AppError(404, 'Purchase Order tidak ditemukan.');
    }
    if (purchase.status !== PurchaseStatus.APPROVED && purchase.status !== PurchaseStatus.PARTIAL_RECEIVED) {
      throw new AppError(409, `PO berstatus ${purchase.status} belum bisa dibuatkan ASN.`);
    }

    const poItemMap = new Map(purchase.items.map((pi) => [pi.id, pi]));
    for (const line of body.items) {
      if (!poItemMap.has(line.purchaseItemId)) {
        throw new AppError(400, `Purchase Item ${line.purchaseItemId} tidak termasuk dalam PO ini.`);
      }
    }

    const asn = await prisma.asn.create({
      data: {
        asnNumber: body.asnNumber || generateDocNumber('ASN'),
        purchaseId: body.purchaseId,
        warehouseId: body.warehouseId,
        expectedArrival: body.expectedArrival,
        dockDoor: body.dockDoor ?? null,
        carrierName: body.carrierName ?? null,
        vehiclePlate: body.vehiclePlate ?? null,
        status: AsnStatus.SCHEDULED,
        notes: body.notes ?? null,
        items: {
          create: body.items.map((line) => {
            const pi = poItemMap.get(line.purchaseItemId)!;
            return {
              purchaseItemId: line.purchaseItemId,
              itemId: pi.itemId,
              qtyExpected: new Prisma.Decimal(line.qtyExpected),
              batchNo: line.batchNo ?? '',
              expiryDate: line.expiryDate ?? null,
              vinNo: line.vinNo ?? '',
            };
          }),
        },
      },
      include: ASN_INCLUDE,
    });

    sendSuccess(res, asn, { statusCode: 201, message: 'ASN berhasil dibuat.' });
  } catch (error) {
    next(error);
  }
}

export async function updateAsnStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const body = req.body as UpdateAsnStatusInput;

    const existing = await prisma.asn.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'ASN tidak ditemukan.');
    }

    const updated = await prisma.asn.update({
      where: { id },
      data: {
        status: body.status,
        ...(body.status === AsnStatus.ARRIVED && !existing.arrivedAt ? { arrivedAt: new Date() } : {}),
        ...(body.dockDoor !== undefined ? { dockDoor: body.dockDoor } : {}),
        ...(body.notes !== undefined ? { notes: body.notes } : {}),
      },
      include: ASN_INCLUDE,
    });

    sendSuccess(res, updated, { message: `Status ASN diperbarui menjadi ${body.status}.` });
  } catch (error) {
    next(error);
  }
}

export async function createGrnFromAsn(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as CreateGrnFromAsnInput;

    const asn = await prisma.asn.findUnique({
      where: { id },
      include: ASN_INCLUDE,
    });
    if (!asn) {
      throw new AppError(404, 'ASN tidak ditemukan.');
    }
    if (asn.status === AsnStatus.COMPLETED || asn.status === AsnStatus.CANCELLED) {
      throw new AppError(409, `ASN berstatus ${asn.status} tidak dapat dibuatkan GRN.`);
    }

    const bins = await prisma.warehouseBin.findMany({
      where: { warehouseId: asn.warehouseId, isActive: true },
      include: {
        warehouse: { select: { id: true, code: true, warehouseType: true } },
        stockBalances: { where: { qtyOnHand: { gt: 0 } }, select: { itemId: true, qtyOnHand: true } },
      },
    });
    if (bins.length === 0) {
      throw new AppError(400, 'Tidak ada bin aktif di gudang tujuan ASN.');
    }

    const fallbackBinId = bins[0].id;
    const grnItemsData = asn.items.map((line) => {
      const overrideBin = body.binOverrides?.[line.id];
      let targetBinId = overrideBin;
      if (!targetBinId) {
        const candidates = bins.map((b) => ({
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
          currentTotalQty: b.stockBalances.reduce((s, sb) => s + Number(sb.qtyOnHand), 0),
          sameItemQty: b.stockBalances
            .filter((sb) => sb.itemId === line.itemId)
            .reduce((s, sb) => s + Number(sb.qtyOnHand), 0),
          distinctItemCount: new Set(b.stockBalances.map((sb) => sb.itemId)).size,
        }));
        const suggested = rankPutawayBins(candidates, {
          itemId: line.itemId,
          incomingQty: Number(line.qtyExpected),
          preferredZone: line.item.preferredZone,
        });
        targetBinId = suggested[0]?.binId ?? fallbackBinId;
      }
      return {
        purchaseItemId: line.purchaseItemId,
        itemId: line.itemId,
        qtyTally: line.qtyExpected,
        batchNo: line.batchNo,
        expiryDate: line.expiryDate,
        vinNo: line.vinNo,
        targetBinId,
      };
    });

    const grn = await prisma.$transaction(async (tx) => {
      const created = await tx.goodsReceipt.create({
        data: {
          grnNumber: generateDocNumber('GRN'),
          purchaseId: asn.purchaseId,
          warehouseId: asn.warehouseId,
          inspectionStatus: InspectionStatus.PENDING,
          inspectedBy: req.user!.id,
          notes: body.notes ?? `Dibuat dari ${asn.asnNumber}`,
          items: { create: grnItemsData },
        },
        include: {
          purchase: { select: { id: true, poNumber: true } },
          warehouse: { select: { id: true, code: true, name: true } },
          items: { include: { item: { select: { sku: true, name: true } }, targetBin: { select: { code: true } } } },
        },
      });

      await tx.asn.update({
        where: { id: asn.id },
        data: {
          status: AsnStatus.RECEIVING,
          arrivedAt: asn.arrivedAt ?? new Date(),
        },
      });

      return created;
    });

    sendSuccess(res, grn, { statusCode: 201, message: `Draft GRN ${grn.grnNumber} dibuat dari ASN.` });
  } catch (error) {
    next(error);
  }
}
