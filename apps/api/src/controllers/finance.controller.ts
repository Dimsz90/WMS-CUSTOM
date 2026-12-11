import { NextFunction, Request, Response } from 'express';
import { InvoiceMatchStatus, Prisma } from '@prisma/client';
import {
  CreateSupplierInvoiceInput,
  OverrideSupplierInvoiceInput,
  SupplierInvoiceQuery,
  UpdateInvoicePaymentInput,
} from '@wms/shared';
import { prisma } from '../lib/prisma';
import { AppError } from '../middlewares/error.middleware';
import { buildPaginationMeta, sendSuccess } from '../utils/response';

const INVOICE_INCLUDE = {
  purchase: {
    select: {
      id: true,
      poNumber: true,
      poType: true,
      supplier: { select: { id: true, code: true, name: true } },
    },
  },
  goodsReceipt: {
    select: {
      id: true,
      grnNumber: true,
      inspectionStatus: true,
    },
  },
} satisfies Prisma.SupplierInvoiceInclude;

export async function listSupplierInvoices(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { page, limit, search, sortBy, sortOrder, purchaseId, grnId, matchStatus, paymentStatus } =
      req.query as unknown as SupplierInvoiceQuery;
    const skip = (page - 1) * limit;

    const where: Prisma.SupplierInvoiceWhereInput = {
      ...(purchaseId ? { purchaseId } : {}),
      ...(grnId ? { grnId } : {}),
      ...(matchStatus ? { matchStatus } : {}),
      ...(paymentStatus ? { paymentStatus } : {}),
      ...(search
        ? {
            OR: [
              { invoiceNumber: { contains: search } },
              { purchase: { poNumber: { contains: search } } },
              { goodsReceipt: { grnNumber: { contains: search } } },
            ],
          }
        : {}),
    };

    const allowedSortFields = new Set(['invoiceNumber', 'invoiceAmount', 'matchStatus', 'paymentStatus', 'createdAt']);
    const orderField = sortBy && allowedSortFields.has(sortBy) ? sortBy : 'createdAt';

    const [items, total] = await Promise.all([
      prisma.supplierInvoice.findMany({
        where,
        include: INVOICE_INCLUDE,
        skip,
        take: limit,
        orderBy: { [orderField]: sortOrder },
      }),
      prisma.supplierInvoice.count({ where }),
    ]);

    sendSuccess(res, items, { meta: buildPaginationMeta(page, limit, total) });
  } catch (error) {
    next(error);
  }
}

export async function getSupplierInvoiceById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const invoice = await prisma.supplierInvoice.findUnique({ where: { id }, include: INVOICE_INCLUDE });
    if (!invoice) {
      throw new AppError(404, 'Supplier Invoice tidak ditemukan.');
    }
    sendSuccess(res, invoice);
  } catch (error) {
    next(error);
  }
}

export async function createSupplierInvoice(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body as CreateSupplierInvoiceInput;

    const grn = await prisma.goodsReceipt.findUnique({
      where: { id: body.grnId },
      include: {
        items: {
          include: {
            purchaseItem: { select: { unitPrice: true } },
          },
        },
      },
    });

    if (!grn) {
      throw new AppError(404, 'Goods Receipt (GRN) tidak ditemukan.');
    }
    if (grn.purchaseId !== body.purchaseId) {
      throw new AppError(400, 'GRN yang dipilih tidak berasal dari Purchase Order tersebut.');
    }

    // Deterministic server-side 3-Way Match: sum(qty_accepted * po_unit_price)
    const expectedAmount = grn.items.reduce((acc, item) => {
      return acc.plus(item.qtyAccepted.mul(item.purchaseItem.unitPrice));
    }, new Prisma.Decimal(0));

    const invoiceAmount = new Prisma.Decimal(body.invoiceAmount);
    const isMatched = expectedAmount.minus(invoiceAmount).abs().lessThanOrEqualTo(new Prisma.Decimal('0.01'));
    const matchStatus = isMatched ? InvoiceMatchStatus.MATCHED : InvoiceMatchStatus.DISCREPANCY;

    const invoice = await prisma.supplierInvoice.create({
      data: {
        invoiceNumber: body.invoiceNumber,
        purchaseId: body.purchaseId,
        grnId: body.grnId,
        invoiceAmount,
        matchStatus,
        notes: body.notes ?? (isMatched ? null : `Selisih 3-Way Match: ekspektasi GRN Rp ${expectedAmount.toFixed(2)}`),
      },
      include: INVOICE_INCLUDE,
    });

    sendSuccess(res, invoice, {
      statusCode: 201,
      message: isMatched
        ? 'Supplier Invoice berhasil dibuat (3-Way Match: MATCHED).'
        : 'Supplier Invoice berhasil dibuat dengan status DISCREPANCY.',
    });
  } catch (error) {
    next(error);
  }
}

export async function overrideSupplierInvoice(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const body = req.body as OverrideSupplierInvoiceInput;

    const existing = await prisma.supplierInvoice.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'Supplier Invoice tidak ditemukan.');
    }
    if (existing.matchStatus !== InvoiceMatchStatus.DISCREPANCY) {
      throw new AppError(409, 'Hanya invoice berstatus DISCREPANCY yang dapat di-override.');
    }

    const updated = await prisma.supplierInvoice.update({
      where: { id },
      data: {
        matchStatus: InvoiceMatchStatus.APPROVED_OVERRIDE,
        notes: body.notes,
      },
      include: INVOICE_INCLUDE,
    });

    sendSuccess(res, updated, { message: 'Discrepancy invoice berhasil di-override (APPROVED_OVERRIDE).' });
  } catch (error) {
    next(error);
  }
}

export async function updateSupplierInvoicePayment(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const body = req.body as UpdateInvoicePaymentInput;

    const existing = await prisma.supplierInvoice.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'Supplier Invoice tidak ditemukan.');
    }
    if (existing.matchStatus === InvoiceMatchStatus.DISCREPANCY) {
      throw new AppError(409, 'Invoice berstatus DISCREPANCY tidak dapat dibayar sebelum di-override.');
    }

    const updated = await prisma.supplierInvoice.update({
      where: { id },
      data: { paymentStatus: body.paymentStatus },
      include: INVOICE_INCLUDE,
    });

    sendSuccess(res, updated, { message: 'Status pembayaran invoice berhasil diperbarui.' });
  } catch (error) {
    next(error);
  }
}
