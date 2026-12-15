import { NextFunction, Request, Response } from 'express';
import { InspectionStatus, InvoiceMatchStatus, ItemType, Prisma, PurchaseStatus, TrackingMode } from '@prisma/client';
import { AuditLogQuery } from '@wms/shared';
import { prisma } from '../lib/prisma';
import { AppError } from '../middlewares/error.middleware';
import { buildPaginationMeta, sendSuccess } from '../utils/response';

export async function listAuditLogs(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { page, limit, search, sortOrder, tableName, action, userId } =
      req.query as unknown as AuditLogQuery;
    const skip = (page - 1) * limit;

    const where: Prisma.AuditLogWhereInput = {
      ...(tableName ? { tableName } : {}),
      ...(action ? { action } : {}),
      ...(userId ? { userId } : {}),
      ...(search
        ? {
            OR: [
              { tableName: { contains: search } },
              { recordId: { contains: search } },
              { user: { username: { contains: search } } },
              { user: { fullName: { contains: search } } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        include: {
          user: { select: { id: true, username: true, fullName: true } },
        },
        skip,
        take: limit,
        orderBy: { createdAt: sortOrder },
      }),
      prisma.auditLog.count({ where }),
    ]);

    sendSuccess(res, items, { meta: buildPaginationMeta(page, limit, total) });
  } catch (error) {
    next(error);
  }
}

interface NotificationItem {
  id: string;
  type: 'APPROVAL' | 'LOW_STOCK' | 'DISCREPANCY';
  severity: 'info' | 'warning' | 'danger';
  title: string;
  description: string;
  href: string;
}

export async function getNotifications(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = req.user!;
    const isSuper = user.role.code === 'SUPER_ADMIN';
    const has = (perm: string) => isSuper || user.permissions.includes(perm);

    const notifications: NotificationItem[] = [];

    if (has('purchasing:update')) {
      const draftPos = await prisma.purchase.count({ where: { status: PurchaseStatus.DRAFT } });
      if (draftPos > 0) {
        notifications.push({
          id: 'draft-po',
          type: 'APPROVAL',
          severity: 'info',
          title: `${draftPos} PO Menunggu Approval`,
          description: 'Terdapat Purchase Order berstatus DRAFT yang perlu persetujuan.',
          href: '/purchasing',
        });
      }
    }

    if (has('receiving:update')) {
      const pendingGrns = await prisma.goodsReceipt.count({
        where: { inspectionStatus: InspectionStatus.PENDING },
      });
      if (pendingGrns > 0) {
        notifications.push({
          id: 'pending-grn',
          type: 'APPROVAL',
          severity: 'warning',
          title: `${pendingGrns} GRN Menunggu Inspeksi QC`,
          description: 'Barang sudah tiba dan menunggu inspeksi QC & putaway.',
          href: '/receiving',
        });
      }
    }

    if (has('finance.invoice:read')) {
      const discrepancyCount = await prisma.supplierInvoice.count({
        where: { matchStatus: InvoiceMatchStatus.DISCREPANCY },
      });
      if (discrepancyCount > 0) {
        notifications.push({
          id: 'invoice-discrepancy',
          type: 'DISCREPANCY',
          severity: 'danger',
          title: `${discrepancyCount} Invoice Selisih (3-Way Match)`,
          description: 'Tagihan vendor berbeda dengan nilai GRN dan perlu review/override.',
          href: '/finance/invoices',
        });
      }
    }

    if (has('inventory:read')) {
      const stockableItems = await prisma.item.findMany({
        where: { isActive: true, itemType: { not: ItemType.SERVICE_LTS }, minStock: { gt: 0 } },
        select: {
          id: true,
          sku: true,
          name: true,
          minStock: true,
          stockBalances: { select: { qtyOnHand: true } },
        },
      });

      const lowStock = stockableItems.filter((item) => {
        const totalOnHand = item.stockBalances.reduce((s, b) => s + Number(b.qtyOnHand), 0);
        return totalOnHand <= Number(item.minStock);
      });

      if (lowStock.length > 0) {
        notifications.push({
          id: 'low-stock',
          type: 'LOW_STOCK',
          severity: 'warning',
          title: `${lowStock.length} Item Mencapai / Di Bawah Stok Minimum`,
          description: lowStock
            .slice(0, 3)
            .map((i) => i.sku)
            .join(', '),
          href: '/reports',
        });
      }
    }

    sendSuccess(res, notifications);
  } catch (error) {
    next(error);
  }
}

export async function getOperationalReports(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rawDays = Number(req.query.days ?? 90);
    const periodDays = [30, 60, 90, 180].includes(rawDays) ? rawDays : 90;
    const sinceDate = new Date(Date.now() - periodDays * 24 * 60 * 60 * 1000);

    const [itemsWithStock, rejectedGrns, stocktakesWithVariance, discrepancyInvoices, outLedgers, lastOutRows] =
      await Promise.all([
        prisma.item.findMany({
          where: { isActive: true, itemType: { not: ItemType.SERVICE_LTS } },
          select: {
            id: true,
            sku: true,
            name: true,
            itemType: true,
            trackingMode: true,
            movementClass: true,
            minStock: true,
            uom: { select: { code: true } },
            category: { select: { name: true } },
            stockBalances: { select: { qtyOnHand: true, qtyReserved: true } },
          },
          orderBy: { sku: 'asc' },
        }),
        prisma.goodsReceipt.findMany({
          where: { inspectionStatus: { in: [InspectionStatus.PARTIAL_REJECT, InspectionStatus.REJECTED] } },
          include: {
            purchase: { select: { poNumber: true, status: true, supplier: { select: { name: true } } } },
            items: {
              where: { qtyRejected: { gt: 0 } },
              include: { item: { select: { sku: true, name: true } } },
            },
          },
          orderBy: { createdAt: 'desc' },
          take: 30,
        }),
        prisma.stocktakeItem.findMany({
          where: { varianceQty: { not: 0 } },
          include: {
            stocktake: { select: { stNumber: true, status: true, createdAt: true } },
            bin: { select: { code: true } },
            item: { select: { sku: true, name: true } },
          },
          orderBy: { updatedAt: 'desc' },
          take: 30,
        }),
        prisma.supplierInvoice.findMany({
          where: { matchStatus: { in: [InvoiceMatchStatus.DISCREPANCY, InvoiceMatchStatus.APPROVED_OVERRIDE] } },
          include: {
            purchase: { select: { poNumber: true, supplier: { select: { name: true } } } },
            goodsReceipt: { select: { grnNumber: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 30,
        }),
        prisma.stockLedger.findMany({
          where: {
            movementType: 'OUT',
            createdAt: { gte: sinceDate },
          },
          select: {
            itemId: true,
            qtyDelta: true,
            createdAt: true,
          },
        }),
        prisma.stockLedger.groupBy({
          by: ['itemId'],
          where: { movementType: 'OUT' },
          _max: { createdAt: true },
        }),
      ]);

    const outStatsMap = new Map<string, { totalOutQty: number; outTxCount: number }>();
    for (const row of outLedgers) {
      const prev = outStatsMap.get(row.itemId) ?? { totalOutQty: 0, outTxCount: 0 };
      prev.totalOutQty += Math.abs(Number(row.qtyDelta));
      prev.outTxCount += 1;
      outStatsMap.set(row.itemId, prev);
    }

    const lastOutMap = new Map<string, Date | null>();
    for (const row of lastOutRows) {
      lastOutMap.set(row.itemId, row._max.createdAt);
    }

    const lowStockItems = itemsWithStock
      .map((item) => {
        const totalOnHand = item.stockBalances.reduce((s, b) => s + Number(b.qtyOnHand), 0);
        const totalReserved = item.stockBalances.reduce((s, b) => s + Number(b.qtyReserved), 0);
        const minStock = Number(item.minStock);
        return {
          id: item.id,
          sku: item.sku,
          name: item.name,
          itemType: item.itemType,
          uomCode: item.uom.code,
          minStock,
          totalOnHand,
          totalReserved,
          available: totalOnHand - totalReserved,
          deficit: Math.max(0, minStock - totalOnHand),
        };
      })
      .filter((row) => row.minStock > 0 && row.totalOnHand <= row.minStock);

    type VelocityClass = 'FAST_MOVING' | 'SLOW_MOVING' | 'NON_MOVING' | 'NO_STOCK';

    const VELOCITY_LABEL: Record<VelocityClass, string> = {
      FAST_MOVING: 'Fast Moving',
      SLOW_MOVING: 'Slow Moving',
      NON_MOVING: 'Non-Moving',
      NO_STOCK: 'Belum Ada Stok',
    };

    const periodWeeks = periodDays / 7;

    const stockVelocity = itemsWithStock
      .map((item) => {
        const totalOnHand = item.stockBalances.reduce((s, b) => s + Number(b.qtyOnHand), 0);
        const totalReserved = item.stockBalances.reduce((s, b) => s + Number(b.qtyReserved), 0);
        const available = Math.max(0, totalOnHand - totalReserved);
        const minStock = Number(item.minStock);
        const stats = outStatsMap.get(item.id) ?? { totalOutQty: 0, outTxCount: 0 };
        const lastOutDate = lastOutMap.get(item.id) ?? null;
        const turnoverRatio =
          totalOnHand > 0 ? Number((stats.totalOutQty / totalOnHand).toFixed(2)) : stats.totalOutQty > 0 ? stats.totalOutQty : 0;
        const avgWeeklyOut = stats.totalOutQty > 0 ? Number((stats.totalOutQty / periodWeeks).toFixed(2)) : 0;
        const estimatedWeeksLeft =
          avgWeeklyOut > 0 ? Number((available / avgWeeklyOut).toFixed(1)) : null;

        let actualClassification: VelocityClass = 'NO_STOCK';
        let recommendation = 'Belum ada stok maupun pergerakan keluar.';

        if (stats.outTxCount >= 3 || stats.totalOutQty >= 10 || (stats.totalOutQty > 0 && turnoverRatio >= 0.5)) {
          actualClassification = 'FAST_MOVING';
          recommendation = 'Simpan di rak depan (fast-pick) & jaga stok di atas minimum.';
        } else if (stats.totalOutQty > 0) {
          actualClassification = 'SLOW_MOVING';
          recommendation = 'Pergerakan lambat — hindari pembelian berlebih (overstock).';
        } else if (totalOnHand > 0) {
          actualClassification = 'NON_MOVING';
          recommendation = `Stok mengendap (${periodDays} hari tanpa keluar) — evaluasi promo/retur/clearance.`;
        }

        const isManual = item.movementClass !== 'AUTO';
        const classification: VelocityClass = isManual
          ? (item.movementClass as VelocityClass)
          : actualClassification;
        const isMismatch =
          isManual &&
          actualClassification !== classification &&
          !(actualClassification === 'NO_STOCK' && totalOnHand === 0);

        if (isMismatch) {
          recommendation = `Target Manual: ${VELOCITY_LABEL[classification]}, namun aktual ${periodDays} hari: ${VELOCITY_LABEL[actualClassification]} — evaluasi re-slotting rak.`;
        } else if (isManual && actualClassification === 'NO_STOCK') {
          recommendation = `Diatur manual sebagai ${VELOCITY_LABEL[classification]} (belum ada stok/riwayat keluar).`;
        }

        const isLowStock = minStock > 0 && totalOnHand <= minStock;
        const isDepletingSoon = estimatedWeeksLeft !== null && estimatedWeeksLeft <= 4;

        let stockAlertMessage: string | null = null;
        if (isLowStock || isDepletingSoon) {
          if (available <= 0) {
            stockAlertMessage = `Stok tersedia habis (0 ${item.uom.code}, batas min. ${minStock}) — segera lakukan pembelian (PO).`;
          } else if (estimatedWeeksLeft !== null) {
            const weeksText = estimatedWeeksLeft < 1 ? '< 1 minggu' : `±${estimatedWeeksLeft} minggu`;
            stockAlertMessage = isLowStock
              ? `Stok sisa ${available} ${item.uom.code} (batas min. ${minStock}) — diperkirakan habis dalam ${weeksText} (~${avgWeeklyOut} ${item.uom.code}/minggu).`
              : `Pemakaian tinggi (~${avgWeeklyOut} ${item.uom.code}/minggu) — stok ${available} ${item.uom.code} diperkirakan habis dalam ${weeksText}.`;
          } else {
            stockAlertMessage = `Stok sisa ${available} ${item.uom.code} sudah mencapai/di bawah batas min. ${minStock} ${item.uom.code}.`;
          }
        }

        return {
          id: item.id,
          sku: item.sku,
          name: item.name,
          categoryName: item.category.name,
          itemType: item.itemType,
          uomCode: item.uom.code,
          movementClass: item.movementClass,
          classificationSource: isManual ? ('MANUAL' as const) : ('AUTO' as const),
          actualClassification,
          isMismatch,
          minStock,
          totalOnHand,
          totalReserved,
          available,
          totalOutQty: stats.totalOutQty,
          outTxCount: stats.outTxCount,
          avgWeeklyOut,
          estimatedWeeksLeft,
          isLowStock,
          isDepletingSoon,
          stockAlertMessage,
          turnoverRatio,
          lastOutDate: lastOutDate ? lastOutDate.toISOString() : null,
          classification,
          recommendation,
        };
      })
      .sort((a, b) => b.totalOutQty - a.totalOutQty || b.totalOnHand - a.totalOnHand);

    const velocitySummary = {
      periodDays,
      fastMoving: stockVelocity.filter((v) => v.classification === 'FAST_MOVING').length,
      fastMovingQty: stockVelocity
        .filter((v) => v.classification === 'FAST_MOVING')
        .reduce((s, v) => s + v.totalOnHand, 0),
      slowMoving: stockVelocity.filter((v) => v.classification === 'SLOW_MOVING').length,
      slowMovingQty: stockVelocity
        .filter((v) => v.classification === 'SLOW_MOVING')
        .reduce((s, v) => s + v.totalOnHand, 0),
      nonMoving: stockVelocity.filter((v) => v.classification === 'NON_MOVING').length,
      nonMovingQty: stockVelocity
        .filter((v) => v.classification === 'NON_MOVING')
        .reduce((s, v) => s + v.totalOnHand, 0),
      noStock: stockVelocity.filter((v) => v.classification === 'NO_STOCK').length,
    };

    const stockDepletionAlerts = stockVelocity
      .filter((v) => v.isLowStock || v.isDepletingSoon)
      .sort((a, b) => {
        const wa = a.estimatedWeeksLeft ?? 9999;
        const wb = b.estimatedWeeksLeft ?? 9999;
        if (wa !== wb) return wa - wb;
        return a.available - b.available;
      });

    sendSuccess(res, {
      lowStockItems,
      rejectedGrns,
      stocktakeVariances: stocktakesWithVariance,
      discrepancyInvoices,
      stockVelocity,
      velocitySummary,
      stockDepletionAlerts,
    });
  } catch (error) {
    next(error);
  }
}

function parseCsvLines(csvText: string): Array<Record<string, string>> {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) return [];

  const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
  const rows: Array<Record<string, string>> = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    const record: Record<string, string> = {};
    headers.forEach((h, idx) => {
      record[h] = cols[idx] ?? '';
    });
    rows.push(record);
  }

  return rows;
}

export async function importMasterCsv(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { entity } = req.params as { entity: string };
    const csvContent = typeof req.body.csv === 'string' ? req.body.csv : '';

    if (!csvContent.trim()) {
      throw new AppError(400, 'Isi CSV tidak boleh kosong.');
    }

    const rows = parseCsvLines(csvContent);
    if (rows.length === 0) {
      throw new AppError(400, 'Format CSV harus memiliki minimal 1 baris header dan 1 baris data.');
    }

    let imported = 0;
    const errors: Array<{ row: number; message: string }> = [];

    if (entity === 'vendors') {
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        if (!r.code || !r.name) {
          errors.push({ row: i + 2, message: 'Kolom code dan name wajib diisi.' });
          continue;
        }
        try {
          await prisma.vendor.upsert({
            where: { code: r.code },
            update: {
              name: r.name,
              phone: r.phone || null,
              email: r.email || null,
              address: r.address || null,
              isImport: r.isImport?.toLowerCase() === 'true',
            },
            create: {
              code: r.code,
              name: r.name,
              phone: r.phone || null,
              email: r.email || null,
              address: r.address || null,
              isImport: r.isImport?.toLowerCase() === 'true',
            },
          });
          imported++;
        } catch (err) {
          errors.push({ row: i + 2, message: err instanceof Error ? err.message : 'Gagal menyimpan vendor.' });
        }
      }
    } else if (entity === 'customers') {
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        if (!r.code || !r.name) {
          errors.push({ row: i + 2, message: 'Kolom code dan name wajib diisi.' });
          continue;
        }
        try {
          await prisma.customer.upsert({
            where: { code: r.code },
            update: {
              name: r.name,
              phone: r.phone || null,
              email: r.email || null,
              address: r.address || null,
            },
            create: {
              code: r.code,
              name: r.name,
              phone: r.phone || null,
              email: r.email || null,
              address: r.address || null,
            },
          });
          imported++;
        } catch (err) {
          errors.push({ row: i + 2, message: err instanceof Error ? err.message : 'Gagal menyimpan customer.' });
        }
      }
    } else if (entity === 'items') {
      const [categories, uoms] = await Promise.all([prisma.itemCategory.findMany(), prisma.uom.findMany()]);
      const catMap = new Map(categories.map((c) => [c.code.toUpperCase(), c.id]));
      const uomMap = new Map(uoms.map((u) => [u.code.toUpperCase(), u.id]));

      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const catId = catMap.get((r.categoryCode || 'SPAREPART').toUpperCase());
        const uomId = uomMap.get((r.uomCode || 'PCS').toUpperCase());
        if (!r.sku || !r.name || !catId || !uomId) {
          errors.push({ row: i + 2, message: 'sku, name, categoryCode, dan uomCode wajib valid.' });
          continue;
        }
        const itemType = (Object.values(ItemType).includes(r.itemType as ItemType)
          ? r.itemType
          : ItemType.SPAREPART) as ItemType;
        const trackingMode = (Object.values(TrackingMode).includes(r.trackingMode as TrackingMode)
          ? r.trackingMode
          : TrackingMode.NONE) as TrackingMode;

        try {
          await prisma.item.upsert({
            where: { sku: r.sku },
            update: {
              name: r.name,
              barcode: r.barcode || null,
              categoryId: catId,
              uomId,
              minStock: new Prisma.Decimal(Number(r.minStock || 0)),
            },
            create: {
              sku: r.sku,
              name: r.name,
              barcode: r.barcode || null,
              categoryId: catId,
              uomId,
              itemType,
              trackingMode,
              minStock: new Prisma.Decimal(Number(r.minStock || 0)),
            },
          });
          imported++;
        } catch (err) {
          errors.push({ row: i + 2, message: err instanceof Error ? err.message : 'Gagal menyimpan item.' });
        }
      }
    } else {
      throw new AppError(400, `Entity import '${entity}' tidak didukung. Gunakan items, vendors, atau customers.`);
    }

    sendSuccess(
      res,
      { totalRows: rows.length, imported, failed: errors.length, errors },
      { message: `Import ${entity} selesai: ${imported} berhasil, ${errors.length} gagal.` },
    );
  } catch (error) {
    next(error);
  }
}
