import { NextFunction, Request, Response } from 'express';
import { Prisma, VendorRmaStatus } from '@prisma/client';
import {
  CreateVendorRmaInput,
  CreditVendorRmaInput,
  VendorRmaQuery,
} from '@wms/shared';
import { prisma } from '../lib/prisma';
import { AppError } from '../middlewares/error.middleware';
import { inventoryService } from '../services/inventory.service';
import { buildPaginationMeta, sendSuccess } from '../utils/response';

const RMA_INCLUDE = {
  vendor: { select: { id: true, code: true, name: true } },
  purchase: { select: { id: true, poNumber: true } },
  goodsReceipt: { select: { id: true, grnNumber: true } },
  items: {
    include: {
      item: { select: { id: true, sku: true, name: true, trackingMode: true, avgCost: true } },
      bin: { select: { id: true, code: true, warehouse: { select: { id: true, code: true, name: true } } } },
    },
  },
} satisfies Prisma.VendorRmaInclude;

function generateRmaNumber(): string {
  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `RMA-${stamp}-${rand}`;
}

export async function listVendorRmas(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { page, limit, search, sortBy, sortOrder, vendorId, status } =
      req.query as unknown as VendorRmaQuery;
    const skip = (page - 1) * limit;

    const where: Prisma.VendorRmaWhereInput = {
      ...(vendorId ? { vendorId } : {}),
      ...(status ? { status } : {}),
      ...(search
        ? {
            OR: [
              { rmaNumber: { contains: search } },
              { creditNoteNumber: { contains: search } },
              { vendor: { name: { contains: search } } },
            ],
          }
        : {}),
    };

    const allowedSortFields = new Set(['rmaNumber', 'status', 'createdAt']);
    const orderField = sortBy && allowedSortFields.has(sortBy) ? sortBy : 'createdAt';

    const [items, total] = await Promise.all([
      prisma.vendorRma.findMany({
        where,
        include: RMA_INCLUDE,
        skip,
        take: limit,
        orderBy: { [orderField]: sortOrder },
      }),
      prisma.vendorRma.count({ where }),
    ]);

    sendSuccess(res, items, { meta: buildPaginationMeta(page, limit, total) });
  } catch (error) {
    next(error);
  }
}

export async function getVendorRmaById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const rma = await prisma.vendorRma.findUnique({ where: { id }, include: RMA_INCLUDE });
    if (!rma) {
      throw new AppError(404, 'RMA Vendor tidak ditemukan.');
    }
    sendSuccess(res, rma);
  } catch (error) {
    next(error);
  }
}

export async function createVendorRma(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body as CreateVendorRmaInput;

    const itemIds = Array.from(new Set(body.items.map((i) => i.itemId)));
    const dbItems = await prisma.item.findMany({
      where: { id: { in: itemIds } },
      select: { id: true, avgCost: true },
    });
    const avgCostMap = new Map(dbItems.map((i) => [i.id, Number(i.avgCost ?? 0)]));

    const rma = await prisma.vendorRma.create({
      data: {
        rmaNumber: body.rmaNumber || generateRmaNumber(),
        vendorId: body.vendorId,
        purchaseId: body.purchaseId ?? null,
        grnId: body.grnId ?? null,
        status: VendorRmaStatus.DRAFT,
        reason: body.reason,
        notes: body.notes ?? null,
        createdBy: req.user!.id,
        items: {
          create: body.items.map((line) => ({
            itemId: line.itemId,
            binId: line.binId,
            batchNo: line.batchNo ?? '',
            vinNo: line.vinNo ?? '',
            qty: new Prisma.Decimal(line.qty),
            unitCost: new Prisma.Decimal(line.unitCost ?? avgCostMap.get(line.itemId) ?? 0),
            reason: line.reason ?? null,
          })),
        },
      },
      include: RMA_INCLUDE,
    });

    sendSuccess(res, rma, { statusCode: 201, message: `RMA ${rma.rmaNumber} dibuat.` });
  } catch (error) {
    next(error);
  }
}

export async function approveVendorRma(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const existing = await prisma.vendorRma.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, 'RMA Vendor tidak ditemukan.');
    if (existing.status !== VendorRmaStatus.DRAFT) {
      throw new AppError(409, `RMA berstatus ${existing.status} tidak dapat disetujui.`);
    }

    const updated = await prisma.vendorRma.update({
      where: { id },
      data: { status: VendorRmaStatus.APPROVED },
      include: RMA_INCLUDE,
    });
    sendSuccess(res, updated, { message: 'RMA disetujui.' });
  } catch (error) {
    next(error);
  }
}

export async function shipVendorRma(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const rma = await prisma.vendorRma.findUnique({ where: { id }, include: { items: true } });
    if (!rma) throw new AppError(404, 'RMA Vendor tidak ditemukan.');
    if (rma.status !== VendorRmaStatus.APPROVED) {
      throw new AppError(409, 'Hanya RMA berstatus APPROVED yang dapat dikirim ke vendor.');
    }

    for (const line of rma.items) {
      await inventoryService.recordMovement({
        itemId: line.itemId,
        binId: line.binId,
        direction: 'OUT',
        qty: line.qty,
        batchNo: line.batchNo || null,
        vinNo: line.vinNo || null,
        referenceType: 'VENDOR_RMA',
        referenceId: rma.rmaNumber,
        userId: req.user!.id,
        allowQuarantineBin: true,
        notes: `Pengiriman RMA Vendor ${rma.rmaNumber}: ${rma.reason}`,
      });
    }

    const updated = await prisma.vendorRma.update({
      where: { id },
      data: { status: VendorRmaStatus.SHIPPED, shippedAt: new Date() },
      include: RMA_INCLUDE,
    });

    sendSuccess(res, updated, { message: 'Barang RMA dikirim & stok dipotong.' });
  } catch (error) {
    next(error);
  }
}

export async function creditVendorRma(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const body = req.body as CreditVendorRmaInput;
    const existing = await prisma.vendorRma.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, 'RMA Vendor tidak ditemukan.');
    if (existing.status !== VendorRmaStatus.SHIPPED) {
      throw new AppError(409, 'Nota kredit hanya dapat dicatat untuk RMA berstatus SHIPPED.');
    }

    const updated = await prisma.vendorRma.update({
      where: { id },
      data: {
        status: VendorRmaStatus.CREDITED,
        creditNoteNumber: body.creditNoteNumber,
        creditAmount: new Prisma.Decimal(body.creditAmount),
        creditedAt: new Date(),
        ...(body.notes !== undefined ? { notes: body.notes } : {}),
      },
      include: RMA_INCLUDE,
    });

    sendSuccess(res, updated, { message: `Nota kredit ${body.creditNoteNumber} dicatat.` });
  } catch (error) {
    next(error);
  }
}
