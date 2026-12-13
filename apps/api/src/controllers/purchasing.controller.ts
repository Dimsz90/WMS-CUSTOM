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
        supplier: {
          select: {
            id: true,
            code: true,
            name: true,
            phone: true,
            email: true,
            address: true,
            isImport: true,
          },
        },
        goodsReceipts: {
          include: {
            warehouse: { select: { id: true, code: true, name: true } },
            inspector: { select: { id: true, fullName: true } },
            approver: { select: { id: true, fullName: true } },
            items: {
              include: {
                item: { select: { id: true, sku: true, name: true } },
                targetBin: { select: { id: true, code: true } },
              },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
        supplierInvoices: {
          include: {
            goodsReceipt: { select: { id: true, grnNumber: true } },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!purchase) {
      throw new AppError(404, 'Purchase Order tidak ditemukan.');
    }

    // Fetch audit logs for this PO and its import clearance to build an accurate chronological timeline
    const auditLogs = await prisma.auditLog.findMany({
      where: {
        OR: [
          { tableName: 'purchases', recordId: purchase.id },
          ...(purchase.importClearance
            ? [{ tableName: 'import_clearances', recordId: purchase.importClearance.id }]
            : []),
        ],
      },
      include: {
        user: { select: { id: true, fullName: true, role: { select: { name: true } } } },
      },
      orderBy: { createdAt: 'asc' },
    });

    interface TimelineEvent {
      id: string;
      timestamp: string;
      category: 'PO' | 'CLEARANCE' | 'GRN' | 'INVOICE';
      title: string;
      description: string;
      actor: string | null;
      status?: string;
    }

    const timeline: TimelineEvent[] = [];

    // 1. PO created (use first CREATE audit log if present for actor, else purchase.createdAt)
    const poCreateLog = auditLogs.find(
      (l) => l.tableName === 'purchases' && l.action === 'CREATE',
    );
    timeline.push({
      id: `po-create-${purchase.id}`,
      timestamp: (poCreateLog?.createdAt ?? purchase.createdAt).toISOString(),
      category: 'PO',
      title: `Purchase Order ${purchase.poNumber} dibuat`,
      description: `Tipe ${purchase.poType} untuk vendor ${purchase.supplier.name} (${purchase.items.length} baris item).`,
      actor: poCreateLog?.user?.fullName ?? null,
      status: 'DRAFT',
    });

    // 2. Subsequent PO updates / approvals from audit logs
    for (const log of auditLogs) {
      if (log.tableName === 'purchases' && log.action !== 'CREATE') {
        const nextVals = (log.newValues ?? {}) as Record<string, unknown>;
        const oldVals = (log.oldValues ?? {}) as Record<string, unknown>;
        const newStatus = typeof nextVals.status === 'string' ? nextVals.status : undefined;
        const oldStatus = typeof oldVals.status === 'string' ? oldVals.status : undefined;
        if (newStatus && newStatus !== oldStatus) {
          timeline.push({
            id: `audit-${log.id}`,
            timestamp: log.createdAt.toISOString(),
            category: 'PO',
            title:
              newStatus === 'APPROVED'
                ? 'Purchase Order disetujui (APPROVED)'
                : `Status PO berubah menjadi ${newStatus}`,
            description: oldStatus ? `Perubahan status: ${oldStatus} → ${newStatus}` : `Status diperbarui menjadi ${newStatus}`,
            actor: log.user?.fullName ?? null,
            status: newStatus,
          });
        }
      }

      if (log.tableName === 'import_clearances') {
        const nextVals = (log.newValues ?? {}) as Record<string, unknown>;
        const cs = typeof nextVals.clearanceStatus === 'string' ? nextVals.clearanceStatus : purchase.importClearance?.clearanceStatus;
        timeline.push({
          id: `audit-cl-${log.id}`,
          timestamp: log.createdAt.toISOString(),
          category: 'CLEARANCE',
          title: log.action === 'CREATE' ? 'Dokumen Import Clearance dicatat' : 'Import Clearance diperbarui',
          description: [
            typeof nextVals.blNo === 'string' && nextVals.blNo ? `B/L: ${nextVals.blNo}` : '',
            typeof nextVals.pibNo === 'string' && nextVals.pibNo ? `PIB: ${nextVals.pibNo}` : '',
            typeof nextVals.sppbNo === 'string' && nextVals.sppbNo ? `SPPB: ${nextVals.sppbNo}` : '',
          ]
            .filter(Boolean)
            .join(' · ') || `Status kepabeanan: ${cs ?? '-'}`,
          actor: log.user?.fullName ?? null,
          status: cs,
        });
      }
    }

    // Fallback if import clearance exists without audit log (e.g. seeded)
    if (
      purchase.importClearance &&
      !auditLogs.some((l) => l.tableName === 'import_clearances')
    ) {
      const cl = purchase.importClearance;
      timeline.push({
        id: `cl-${cl.id}`,
        timestamp: cl.updatedAt.toISOString(),
        category: 'CLEARANCE',
        title: `Import Clearance (${cl.clearanceStatus})`,
        description: [
          cl.blNo ? `B/L: ${cl.blNo}` : '',
          cl.pibNo ? `PIB: ${cl.pibNo}` : '',
          cl.sppbNo ? `SPPB: ${cl.sppbNo}` : '',
          cl.customsLane ? `Jalur: ${cl.customsLane}` : '',
        ]
          .filter(Boolean)
          .join(' · ') || 'Dokumen impor tercatat.',
        actor: null,
        status: cl.clearanceStatus,
      });
    }

    // 3. GRN receiving & QC inspection events
    for (const grn of purchase.goodsReceipts) {
      const totalTally = grn.items.reduce((s, it) => s + Number(it.qtyTally), 0);
      const totalAcc = grn.items.reduce((s, it) => s + Number(it.qtyAccepted), 0);
      const totalRej = grn.items.reduce((s, it) => s + Number(it.qtyRejected), 0);

      timeline.push({
        id: `grn-create-${grn.id}`,
        timestamp: grn.createdAt.toISOString(),
        category: 'GRN',
        title: `Penerimaan ${grn.grnNumber} (${grn.warehouse.name})`,
        description: `Tally ${totalTally} unit (${grn.items.length} baris).${grn.inspectionStatus === 'PENDING' ? ' Menunggu inspeksi QC.' : ''}`,
        actor: grn.inspector?.fullName ?? null,
        status: grn.inspectionStatus === 'PENDING' ? 'PENDING' : 'RECEIVED',
      });

      if (grn.inspectionStatus !== 'PENDING') {
        timeline.push({
          id: `grn-qc-${grn.id}`,
          timestamp: grn.updatedAt.toISOString(),
          category: 'GRN',
          title: `Inspeksi QC ${grn.grnNumber} — ${grn.inspectionStatus}`,
          description: `Diterima baik: ${totalAcc}, Ditolak/Karantina: ${totalRej}.${grn.notes ? ` Catatan: ${grn.notes}` : ''}`,
          actor: grn.approver?.fullName ?? null,
          status: grn.inspectionStatus,
        });
      }
    }

    // 4. Supplier Invoice 3-Way Match events
    for (const inv of purchase.supplierInvoices) {
      timeline.push({
        id: `inv-${inv.id}`,
        timestamp: inv.createdAt.toISOString(),
        category: 'INVOICE',
        title: `Invoice ${inv.invoiceNumber} — ${inv.matchStatus}`,
        description: `Referensi ${inv.goodsReceipt.grnNumber} · Nominal Rp ${Number(inv.invoiceAmount).toLocaleString('id-ID')} · Pembayaran: ${inv.paymentStatus}.`,
        actor: null,
        status: inv.matchStatus,
      });
    }

    timeline.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

    sendSuccess(res, { ...purchase, timeline });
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
