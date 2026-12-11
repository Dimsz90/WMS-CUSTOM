import { NextFunction, Request, Response } from 'express';
import { Prisma, PurchaseStatus } from '@prisma/client';
import {
  CreatePurchaseInput,
  PurchaseQuery,
  UpdatePurchaseInput,
  UpsertImportClearanceInput,
} from '@wms/shared';
import { prisma } from '../lib/prisma';
import { AppError } from '../middlewares/error.middleware';
import { buildPaginationMeta, sendSuccess } from '../utils/response';

const PURCHASE_INCLUDE = {
  supplier: { select: { id: true, code: true, name: true, isImport: true } },
  items: {
    include: {
      item: {
        select: {
          id: true,
          sku: true,
          name: true,
          itemType: true,
          trackingMode: true,
          uom: { select: { id: true, code: true, name: true } },
        },
      },
    },
  },
  importClearance: true,
  goodsReceipts: {
    select: {
      id: true,
      grnNumber: true,
      inspectionStatus: true,
      notes: true,
      createdAt: true,
      items: {
        select: {
          id: true,
          qtyTally: true,
          qtyAccepted: true,
          qtyRejected: true,
          item: { select: { sku: true, name: true } },
        },
      },
    },
    orderBy: { createdAt: 'asc' },
  },
  _count: { select: { goodsReceipts: true, supplierInvoices: true } },
} satisfies Prisma.PurchaseInclude;

function generateDocNumber(prefix: string): string {
  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${stamp}-${rand}`;
}

export async function listPurchases(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { page, limit, search, sortBy, sortOrder, supplierId, poType, status } =
      req.query as unknown as PurchaseQuery;
    const skip = (page - 1) * limit;

    const where: Prisma.PurchaseWhereInput = {
      ...(supplierId ? { supplierId } : {}),
      ...(poType ? { poType } : {}),
      ...(status ? { status } : {}),
      ...(search
        ? {
            OR: [
              { poNumber: { contains: search } },
              { supplier: { name: { contains: search } } },
              { supplier: { code: { contains: search } } },
            ],
          }
        : {}),
    };

    const allowedSortFields = new Set(['poNumber', 'poType', 'status', 'createdAt']);
    const orderField = sortBy && allowedSortFields.has(sortBy) ? sortBy : 'createdAt';

    const [items, total] = await Promise.all([
      prisma.purchase.findMany({
        where,
        include: PURCHASE_INCLUDE,
        skip,
        take: limit,
        orderBy: { [orderField]: sortOrder },
      }),
      prisma.purchase.count({ where }),
    ]);

    sendSuccess(res, items, { meta: buildPaginationMeta(page, limit, total) });
  } catch (error) {
    next(error);
  }
}

export async function getPurchaseById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const purchase = await prisma.purchase.findUnique({
      where: { id },
      include: {
        ...PURCHASE_INCLUDE,
        goodsReceipts: {
          orderBy: { createdAt: 'desc' },
        },
        supplierInvoices: {
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!purchase) {
      throw new AppError(404, 'Purchase Order tidak ditemukan.');
    }

    sendSuccess(res, purchase);
  } catch (error) {
    next(error);
  }
}

export async function createPurchase(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body as CreatePurchaseInput;
    const poNumber = body.poNumber || generateDocNumber('PO');

    const purchase = await prisma.purchase.create({
      data: {
        poNumber,
        supplierId: body.supplierId,
        poType: body.poType,
        currency: 'IDR',
        status: PurchaseStatus.DRAFT,
        notes: body.notes ?? null,
        items: {
          create: body.items.map((item) => ({
            itemId: item.itemId,
            qtyOrdered: new Prisma.Decimal(item.qtyOrdered),
            unitPrice: new Prisma.Decimal(item.unitPrice),
          })),
        },
      },
      include: PURCHASE_INCLUDE,
    });

    sendSuccess(res, purchase, { statusCode: 201, message: 'Purchase Order berhasil dibuat.' });
  } catch (error) {
    next(error);
  }
}

export async function updatePurchase(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const body = req.body as UpdatePurchaseInput;

    const existing = await prisma.purchase.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'Purchase Order tidak ditemukan.');
    }
    if (existing.status !== PurchaseStatus.DRAFT) {
      throw new AppError(409, 'Hanya Purchase Order berstatus DRAFT yang dapat diubah.');
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (body.items) {
        await tx.purchaseItem.deleteMany({ where: { purchaseId: id } });
      }

      return tx.purchase.update({
        where: { id },
        data: {
          ...(body.supplierId !== undefined ? { supplier: { connect: { id: body.supplierId } } } : {}),
          ...(body.poType !== undefined ? { poType: body.poType } : {}),
          ...(body.notes !== undefined ? { notes: body.notes } : {}),
          ...(body.items
            ? {
                items: {
                  create: body.items.map((item) => ({
                    itemId: item.itemId,
                    qtyOrdered: new Prisma.Decimal(item.qtyOrdered),
                    unitPrice: new Prisma.Decimal(item.unitPrice),
                  })),
                },
              }
            : {}),
        },
        include: PURCHASE_INCLUDE,
      });
    });

    sendSuccess(res, updated, { message: 'Purchase Order berhasil diperbarui.' });
  } catch (error) {
    next(error);
  }
}

export async function approvePurchase(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const existing = await prisma.purchase.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'Purchase Order tidak ditemukan.');
    }
    if (existing.status !== PurchaseStatus.DRAFT) {
      throw new AppError(409, `Purchase Order berstatus ${existing.status}, tidak dapat di-approve.`);
    }

    const updated = await prisma.purchase.update({
      where: { id },
      data: { status: PurchaseStatus.APPROVED },
      include: PURCHASE_INCLUDE,
    });

    sendSuccess(res, updated, { message: 'Purchase Order berhasil di-approve.' });
  } catch (error) {
    next(error);
  }
}

export async function cancelPurchase(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const existing = await prisma.purchase.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'Purchase Order tidak ditemukan.');
    }
    if (existing.status === PurchaseStatus.COMPLETED || existing.status === PurchaseStatus.PARTIAL_RECEIVED) {
      throw new AppError(409, 'Purchase Order yang sudah memiliki penerimaan barang tidak dapat dibatalkan.');
    }

    const updated = await prisma.purchase.update({
      where: { id },
      data: { status: PurchaseStatus.CANCELLED },
      include: PURCHASE_INCLUDE,
    });

    sendSuccess(res, updated, { message: 'Purchase Order berhasil dibatalkan.' });
  } catch (error) {
    next(error);
  }
}

export async function upsertImportClearance(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const body = req.body as UpsertImportClearanceInput;

    const purchase = await prisma.purchase.findUnique({ where: { id } });
    if (!purchase) {
      throw new AppError(404, 'Purchase Order tidak ditemukan.');
    }
    if (purchase.poType === 'LOCAL') {
      throw new AppError(400, 'Import Clearance hanya berlaku untuk PO bertipe IMPORT atau CKD_SKD.');
    }

    const clearance = await prisma.importClearance.upsert({
      where: { purchaseId: id },
      update: {
        blNo: body.blNo ?? null,
        pibNo: body.pibNo ?? null,
        customsLane: body.customsLane ?? null,
        sppbNo: body.sppbNo ?? null,
        clearanceStatus: body.clearanceStatus,
      },
      create: {
        purchaseId: id,
        blNo: body.blNo ?? null,
        pibNo: body.pibNo ?? null,
        customsLane: body.customsLane ?? null,
        sppbNo: body.sppbNo ?? null,
        clearanceStatus: body.clearanceStatus,
      },
    });

    sendSuccess(res, clearance, { message: 'Status Import Clearance berhasil diperbarui.' });
  } catch (error) {
    next(error);
  }
}
