import { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import {
  getBarrackShowPrice,
  getItemPricesBatch,
  setBarrackShowPrice,
} from '../lib/barrack-settings';
import {
  DeliveryOrderStatus,
  InspectionStatus,
  InvoiceMatchStatus,
  ItemType,
  ItemUnitStatus,
  Prisma,
  PurchaseStatus,
  SalesOrderStatus,
  StocktakeStatus,
  TrackingMode,
  WorkOrderStatus,
} from '@prisma/client';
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

    if (has('workshop:read') && user.role.code !== 'BARRACK_PIC') {
      const roleCode = user.role.code;
      const isMech = roleCode === 'MECHANIC';
      const isWh = roleCode === 'WAREHOUSE_STAFF' || roleCode === 'WAREHOUSE_MANAGER' || isSuper;

      if (isMech) {
        const mechWos = await prisma.workOrder.findMany({
          where: {
            status: { in: [WorkOrderStatus.OPEN, WorkOrderStatus.IN_PROGRESS] },
            OR: [{ mechanicId: user.id }, { mechanicId: null }],
          },
          include: { customer: { select: { name: true } } },
          orderBy: { updatedAt: 'desc' },
          take: 5,
        });
        for (const wo of mechWos) {
          notifications.push({
            id: `wo-mech-${wo.id}`,
            type: 'APPROVAL',
            severity: wo.status === WorkOrderStatus.IN_PROGRESS ? 'warning' : 'info',
            title:
              wo.status === WorkOrderStatus.IN_PROGRESS
                ? `${wo.woNumber} — Sparepart Siap Dipasang`
                : `${wo.woNumber} — Work Order Baru Memerlukan Analisa`,
            description: `${wo.customer.name} · Klik untuk membuka detail & menindaklanjuti.`,
            href: `/workshop/detail?id=${wo.id}`,
          });
        }
      }

      if (isWh) {
        const waitingWos = await prisma.workOrder.findMany({
          where: { status: WorkOrderStatus.WAITING_PARTS },
          include: {
            customer: { select: { name: true } },
            mechanic: { select: { fullName: true } },
          },
          orderBy: { updatedAt: 'desc' },
          take: 5,
        });
        for (const wo of waitingWos) {
          notifications.push({
            id: `wo-wh-${wo.id}`,
            type: 'APPROVAL',
            severity: 'warning',
            title: `${wo.woNumber} — Permintaan Sparepart Gudang`,
            description: `${wo.customer.name}${wo.mechanic ? ` · Mekanik: ${wo.mechanic.fullName}` : ''} · Menunggu serah terima part.`,
            href: `/workshop/detail?id=${wo.id}`,
          });
        }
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
        where: {
          isActive: true,
          itemType: { notIn: [ItemType.SERVICE_LTS, ItemType.CBU_UNIT] },
          minStock: { gt: 0 },
        },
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

interface MyTaskItem {
  id: string;
  module: 'WORKSHOP' | 'RECEIVING' | 'PURCHASING' | 'FINANCE';
  docNumber: string;
  title: string;
  subtitle: string;
  stageLabel: string;
  actionLabel: string;
  urgency: 'high' | 'medium' | 'info';
  href: string;
  createdAt: string;
}

/**
 * Role- & User-specific Action Queue for Sidebar Badges + Dashboard "Tugas Menunggu Tindakan Anda"
 */
export async function getMyTasks(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = req.user!;
    const roleCode = user.role.code;
    const isSuper = roleCode === 'SUPER_ADMIN';
    const has = (perm: string) => isSuper || user.permissions.includes(perm);

    const badges = {
      workshop: 0,
      receiving: 0,
      purchasing: 0,
      finance: 0,
    };
    const tasks: MyTaskItem[] = [];

    if (roleCode === 'BARRACK_PIC') {
      sendSuccess(res, { totalPending: 0, badges, tasks });
      return;
    }

    const isMechanic = roleCode === 'MECHANIC';
    const isWarehouse = roleCode === 'WAREHOUSE_STAFF' || roleCode === 'WAREHOUSE_MANAGER';

    // 1. Workshop Tasks (role-scoped)
    if (has('workshop:read')) {
      const woWhere: Prisma.WorkOrderWhereInput = isMechanic
        ? {
            status: { in: [WorkOrderStatus.OPEN, WorkOrderStatus.IN_PROGRESS] },
            OR: [{ mechanicId: user.id }, { mechanicId: null }],
          }
        : isWarehouse
          ? { status: WorkOrderStatus.WAITING_PARTS }
          : {
              status: {
                in: [WorkOrderStatus.OPEN, WorkOrderStatus.WAITING_PARTS, WorkOrderStatus.IN_PROGRESS],
              },
            };

      const [woCount, woList] = await Promise.all([
        prisma.workOrder.count({ where: woWhere }),
        prisma.workOrder.findMany({
          where: woWhere,
          include: {
            customer: { select: { name: true } },
            mechanic: { select: { fullName: true } },
            itemUnit: { select: { id: true, vinNo: true } },
          },
          orderBy: { updatedAt: 'desc' },
          take: 8,
        }),
      ]);

      badges.workshop = woCount;

      if (woList.length > 0) {
        const woIds = woList.map((w) => w.id);
        const unitIds = Array.from(
          new Set(woList.map((w) => w.itemUnit?.id).filter((x): x is string => Boolean(x))),
        );

        const [pendingReqRows, plateRows] = await Promise.all([
          prisma
            .$queryRaw<Array<{ wo_id: string; item_id: string; qty_requested: Prisma.Decimal | number }>>`
              SELECT wo_id, item_id, qty_requested
              FROM wo_part_requests
              WHERE wo_id IN (${Prisma.join(woIds)}) AND status = 'PENDING'
            `
            .catch(() => []),
          unitIds.length > 0
            ? prisma
                .$queryRaw<Array<{ unit_id: string; plate_number: string | null }>>`
                  SELECT unit_id, plate_number
                  FROM item_unit_profiles
                  WHERE unit_id IN (${Prisma.join(unitIds)})
                `
                .catch(() => [])
            : Promise.resolve([]),
        ]);

        const reqItemIds = Array.from(new Set(pendingReqRows.map((r) => r.item_id)));
        const reqItems =
          reqItemIds.length > 0
            ? await prisma.item.findMany({
                where: { id: { in: reqItemIds } },
                select: { id: true, sku: true, uom: { select: { code: true } } },
              })
            : [];
        const skuById = new Map(reqItems.map((it) => [it.id, `${it.sku} (${it.uom.code})`]));
        const plateByUnit = new Map(plateRows.map((p) => [p.unit_id, p.plate_number]));

        const reqSummaryByWo = new Map<string, string[]>();
        for (const r of pendingReqRows) {
          const list = reqSummaryByWo.get(r.wo_id) ?? [];
          list.push(`${skuById.get(r.item_id) ?? 'Part'} ×${Number(r.qty_requested)}`);
          reqSummaryByWo.set(r.wo_id, list);
        }

        for (const wo of woList) {
          const plate = wo.itemUnit ? plateByUnit.get(wo.itemUnit.id) : null;
          const unitTag = plate ? `Plat ${plate}` : wo.itemUnit?.vinNo ? `VIN ${wo.itemUnit.vinNo}` : 'Servis Umum';
          const reqParts = reqSummaryByWo.get(wo.id) ?? [];

          let title = 'Work Order Memerlukan Tindak Lanjut';
          let stageLabel = 'Dibuka';
          let actionLabel = 'Buka Detail';
          let urgency: 'high' | 'medium' | 'info' = 'info';

          if (wo.status === WorkOrderStatus.WAITING_PARTS) {
            title = `Permintaan Sparepart (${reqParts.length > 0 ? `${reqParts.length} item` : 'Menunggu Gudang'})`;
            stageLabel = 'Menunggu Part';
            actionLabel = 'Serahkan Part';
            urgency = 'high';
          } else if (wo.status === WorkOrderStatus.IN_PROGRESS) {
            title = 'Pemasangan & Penyelesaian BAST';
            stageLabel = 'Dikerjakan';
            actionLabel = 'Lanjut Pasang & BAST';
            urgency = 'medium';
          } else {
            title = 'Work Order Baru — Analisa & Pengajuan Part';
            stageLabel = 'Dibuka';
            actionLabel = 'Analisa & Ajukan Part';
            urgency = 'info';
          }

          const subtitleParts = [wo.customer.name, unitTag];
          if (reqParts.length > 0) {
            subtitleParts.push(reqParts.slice(0, 3).join(', '));
          } else if (wo.mechanic?.fullName) {
            subtitleParts.push(`Mekanik: ${wo.mechanic.fullName}`);
          }

          tasks.push({
            id: `wo-${wo.id}`,
            module: 'WORKSHOP',
            docNumber: wo.woNumber,
            title,
            subtitle: subtitleParts.join(' · '),
            stageLabel,
            actionLabel,
            urgency,
            href: `/workshop/detail?id=${wo.id}`,
            createdAt: wo.updatedAt.toISOString(),
          });
        }
      }
    }

    // 2. Receiving QC Tasks (Warehouse / Receiving roles)
    if (has('receiving:update') && (isWarehouse || isSuper)) {
      const [pendingGrnCount, pendingGrns] = await Promise.all([
        prisma.goodsReceipt.count({ where: { inspectionStatus: InspectionStatus.PENDING } }),
        prisma.goodsReceipt.findMany({
          where: { inspectionStatus: InspectionStatus.PENDING },
          include: {
            purchase: { select: { id: true, poNumber: true, supplier: { select: { name: true } } } },
            warehouse: { select: { name: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 4,
        }),
      ]);
      badges.receiving = pendingGrnCount;
      for (const grn of pendingGrns) {
        tasks.push({
          id: `grn-${grn.id}`,
          module: 'RECEIVING',
          docNumber: grn.grnNumber,
          title: 'Inspeksi QC & Persetujuan Penerimaan',
          subtitle: `${grn.purchase.poNumber} · ${grn.purchase.supplier.name} · ${grn.warehouse.name}`,
          stageLabel: 'Menunggu QC',
          actionLabel: 'Inspeksi QC',
          urgency: 'medium',
          href: `/receiving/detail?poId=${grn.purchase.id}`,
          createdAt: grn.createdAt.toISOString(),
        });
      }
    }

    // 3. Purchasing Draft Approval Tasks
    if (has('purchasing:update') && (roleCode === 'PURCHASING' || isSuper)) {
      const draftPoCount = await prisma.purchase.count({ where: { status: PurchaseStatus.DRAFT } });
      badges.purchasing = draftPoCount;
      if (draftPoCount > 0) {
        const draftPos = await prisma.purchase.findMany({
          where: { status: PurchaseStatus.DRAFT },
          include: { supplier: { select: { name: true } } },
          orderBy: { createdAt: 'desc' },
          take: 3,
        });
        for (const po of draftPos) {
          tasks.push({
            id: `po-${po.id}`,
            module: 'PURCHASING',
            docNumber: po.poNumber,
            title: 'Purchase Order Menunggu Persetujuan',
            subtitle: `Vendor: ${po.supplier.name}`,
            stageLabel: 'Draft',
            actionLabel: 'Tinjau PO',
            urgency: 'info',
            href: `/purchasing/detail?id=${po.id}`,
            createdAt: po.createdAt.toISOString(),
          });
        }
      }
    }

    // 4. Finance Invoice Discrepancy Tasks
    if (has('finance.invoice:read') && (roleCode === 'FINANCE' || isSuper)) {
      const discCount = await prisma.supplierInvoice.count({
        where: { matchStatus: InvoiceMatchStatus.DISCREPANCY },
      });
      badges.finance = discCount;
      if (discCount > 0) {
        const discInvs = await prisma.supplierInvoice.findMany({
          where: { matchStatus: InvoiceMatchStatus.DISCREPANCY },
          include: { purchase: { select: { poNumber: true, supplier: { select: { name: true } } } } },
          orderBy: { createdAt: 'desc' },
          take: 3,
        });
        for (const inv of discInvs) {
          tasks.push({
            id: `inv-${inv.id}`,
            module: 'FINANCE',
            docNumber: inv.invoiceNumber,
            title: 'Selisih 3-Way Match Invoice',
            subtitle: `${inv.purchase.poNumber} · ${inv.purchase.supplier.name}`,
            stageLabel: 'Selisih',
            actionLabel: 'Tinjau Invoice',
            urgency: 'high',
            href: `/finance/invoices?search=${encodeURIComponent(inv.invoiceNumber)}`,
            createdAt: inv.createdAt.toISOString(),
          });
        }
      }
    }

    const totalPending = badges.workshop + badges.receiving + badges.purchasing + badges.finance;
    sendSuccess(res, { totalPending, badges, tasks: tasks.slice(0, 10) });
  } catch (error) {
    next(error);
  }
}

export async function getOperationalReports(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rawDays = Number(req.query.days ?? 90);
    const periodDays = [30, 60, 90, 180].includes(rawDays) ? rawDays : 90;
    const sinceDate = new Date(Date.now() - periodDays * 24 * 60 * 60 * 1000);

    const [
      itemsWithStock,
      rejectedGrns,
      stocktakesWithVariance,
      discrepancyInvoices,
      outLedgers,
      lastOutRows,
      periodWorkOrders,
      periodSalesOrders,
    ] = await Promise.all([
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
        prisma.workOrder.findMany({
          where: { createdAt: { gte: sinceDate } },
          include: {
            customer: { select: { id: true, code: true, name: true } },
            items: {
              include: {
                item: { select: { id: true, sku: true, name: true } },
              },
            },
          },
        }),
        prisma.salesOrder.findMany({
          where: {
            createdAt: { gte: sinceDate },
            status: { not: SalesOrderStatus.CANCELLED },
          },
          include: {
            customer: { select: { id: true, code: true, name: true } },
            items: {
              include: {
                item: { select: { id: true, sku: true, name: true } },
              },
            },
          },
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
      .filter(
        (row) =>
          row.itemType !== ItemType.CBU_UNIT &&
          row.minStock > 0 &&
          row.totalOnHand <= row.minStock,
      );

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

        const isCbu = item.itemType === ItemType.CBU_UNIT;
        const isLowStock = !isCbu && minStock > 0 && totalOnHand <= minStock;
        const isDepletingSoon = !isCbu && estimatedWeeksLeft !== null && estimatedWeeksLeft <= 4;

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

    // Inventory Valuation (using default item prices) & Category Breakdown
    const allItemIds = itemsWithStock.map((it) => it.id);
    const priceMap = await getItemPricesBatch(allItemIds);

    let totalValueIdr = 0;
    let totalUnitsOnHand = 0;
    const categoryAgg = new Map<
      string,
      { categoryName: string; skuCount: number; qtyOnHand: number; valueIdr: number }
    >();

    for (const item of itemsWithStock) {
      const qty = item.stockBalances.reduce((s, b) => s + Number(b.qtyOnHand), 0);
      const unitPrice = item.itemType === ItemType.CBU_UNIT ? 0 : (priceMap.get(item.id) ?? 0);
      const val = qty * unitPrice;
      totalUnitsOnHand += qty;
      totalValueIdr += val;

      const catName = item.category.name;
      const prev = categoryAgg.get(catName) ?? {
        categoryName: catName,
        skuCount: 0,
        qtyOnHand: 0,
        valueIdr: 0,
      };
      prev.skuCount += 1;
      prev.qtyOnHand += qty;
      prev.valueIdr += val;
      categoryAgg.set(catName, prev);
    }

    const inventoryValuation = {
      totalValueIdr: Math.round(totalValueIdr),
      totalUnitsOnHand: Math.round(totalUnitsOnHand),
      totalSkus: itemsWithStock.length,
      byCategory: Array.from(categoryAgg.values())
        .map((c) => ({
          ...c,
          qtyOnHand: Math.round(c.qtyOnHand),
          valueIdr: Math.round(c.valueIdr),
        }))
        .sort((a, b) => b.valueIdr - a.valueIdr || b.qtyOnHand - a.qtyOnHand)
        .slice(0, 6),
    };

    // Per-Location / Site Consumption & Estimated Cost (WO + SO in periodDays)
    const locMap = new Map<
      string,
      {
        customerId: string;
        customerCode: string;
        customerName: string;
        woCount: number;
        woCompletedCount: number;
        soCount: number;
        totalQtyUsed: number;
        totalEstimatedCostIdr: number;
        skuQty: Map<string, { sku: string; name: string; qty: number }>;
      }
    >();

    const ensureLoc = (c: { id: string; code: string; name: string }) => {
      let entry = locMap.get(c.id);
      if (!entry) {
        entry = {
          customerId: c.id,
          customerCode: c.code,
          customerName: c.name,
          woCount: 0,
          woCompletedCount: 0,
          soCount: 0,
          totalQtyUsed: 0,
          totalEstimatedCostIdr: 0,
          skuQty: new Map(),
        };
        locMap.set(c.id, entry);
      }
      return entry;
    };

    for (const wo of periodWorkOrders) {
      const loc = ensureLoc(wo.customer);
      loc.woCount += 1;
      if (wo.status === WorkOrderStatus.COMPLETED) loc.woCompletedCount += 1;
      for (const it of wo.items) {
        const qty = Number(it.qtyUsed);
        const unitPrice = Number(it.unitPrice) || (priceMap.get(it.itemId) ?? 0);
        loc.totalQtyUsed += qty;
        loc.totalEstimatedCostIdr += qty * unitPrice;
        const prevSku = loc.skuQty.get(it.item.sku) ?? { sku: it.item.sku, name: it.item.name, qty: 0 };
        prevSku.qty += qty;
        loc.skuQty.set(it.item.sku, prevSku);
      }
    }

    for (const so of periodSalesOrders) {
      const loc = ensureLoc(so.customer);
      loc.soCount += 1;
      for (const it of so.items) {
        const qty = Number(it.qtyOrdered);
        const unitPrice = priceMap.get(it.itemId) ?? 0;
        loc.totalQtyUsed += qty;
        loc.totalEstimatedCostIdr += qty * unitPrice;
        const prevSku = loc.skuQty.get(it.item.sku) ?? { sku: it.item.sku, name: it.item.name, qty: 0 };
        prevSku.qty += qty;
        loc.skuQty.set(it.item.sku, prevSku);
      }
    }

    const locationConsumption = Array.from(locMap.values())
      .map((loc) => ({
        customerId: loc.customerId,
        customerCode: loc.customerCode,
        customerName: loc.customerName,
        woCount: loc.woCount,
        woCompletedCount: loc.woCompletedCount,
        soCount: loc.soCount,
        totalQtyUsed: Math.round(loc.totalQtyUsed),
        totalEstimatedCostIdr: Math.round(loc.totalEstimatedCostIdr),
        topItems: Array.from(loc.skuQty.values())
          .sort((a, b) => b.qty - a.qty)
          .slice(0, 3)
          .map((t) => ({ ...t, qty: Math.round(t.qty) })),
      }))
      .sort((a, b) => b.totalEstimatedCostIdr - a.totalEstimatedCostIdr || b.totalQtyUsed - a.totalQtyUsed);

    sendSuccess(res, {
      lowStockItems,
      rejectedGrns,
      stocktakeVariances: stocktakesWithVariance,
      discrepancyInvoices,
      stockVelocity,
      velocitySummary,
      stockDepletionAlerts,
      inventoryValuation,
      locationConsumption,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Formal Report Center endpoint:
 * Supports date range (startDate..endDate), optional warehouseId, and optional customerId.
 * Returns:
 * - stockMovementSummary (Opening -> In -> Out -> Adjust -> Closing per SKU)
 * - stockValuationRows (Position & IDR valuation per SKU & Bin)
 * - woLocationReport (Detailed Work Order & Sparepart Cost report per Location/Site)
 */
export async function getReportCenter(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const now = new Date();
    const defaultStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const defaultEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

    const parseDateBoundary = (raw: unknown, endOfDay: boolean, fallback: Date): Date => {
      if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) return fallback;
      const [y, m, d] = raw.trim().split('-').map(Number);
      const dt = endOfDay
        ? new Date(y, m - 1, d, 23, 59, 59, 999)
        : new Date(y, m - 1, d, 0, 0, 0, 0);
      return Number.isNaN(dt.getTime()) ? fallback : dt;
    };

    let startDate = parseDateBoundary(req.query.startDate, false, defaultStart);
    let endDate = parseDateBoundary(req.query.endDate, true, defaultEnd);
    if (startDate > endDate) {
      const tmp = startDate;
      startDate = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate(), 0, 0, 0, 0);
      endDate = new Date(tmp.getFullYear(), tmp.getMonth(), tmp.getDate(), 23, 59, 59, 999);
    }

    const warehouseId =
      typeof req.query.warehouseId === 'string' && req.query.warehouseId.trim() !== ''
        ? req.query.warehouseId.trim()
        : undefined;
    const customerId =
      typeof req.query.customerId === 'string' && req.query.customerId.trim() !== ''
        ? req.query.customerId.trim()
        : undefined;

    const binWarehouseFilter = warehouseId ? { bin: { warehouseId } } : {};

    const [warehouses, customers, items, periodLedgers, afterEndLedgers, workOrders] = await Promise.all([
      prisma.warehouse.findMany({
        where: { isActive: true },
        select: { id: true, code: true, name: true },
        orderBy: { name: 'asc' },
      }),
      prisma.customer.findMany({
        where: { isActive: true },
        select: { id: true, code: true, name: true },
        orderBy: { name: 'asc' },
      }),
      prisma.item.findMany({
        where: { isActive: true, itemType: { not: ItemType.SERVICE_LTS } },
        select: {
          id: true,
          sku: true,
          name: true,
          itemType: true,
          avgCost: true,
          uom: { select: { code: true } },
          category: { select: { name: true } },
          stockBalances: {
            where: binWarehouseFilter,
            select: {
              qtyOnHand: true,
              qtyReserved: true,
              bin: {
                select: {
                  code: true,
                  warehouse: { select: { code: true } },
                },
              },
            },
          },
        },
        orderBy: { sku: 'asc' },
      }),
      prisma.stockLedger.findMany({
        where: {
          createdAt: { gte: startDate, lte: endDate },
          ...binWarehouseFilter,
        },
        select: { itemId: true, movementType: true, qtyDelta: true },
      }),
      prisma.stockLedger.findMany({
        where: {
          createdAt: { gt: endDate },
          ...binWarehouseFilter,
        },
        select: { itemId: true, qtyDelta: true },
      }),
      prisma.workOrder.findMany({
        where: {
          createdAt: { gte: startDate, lte: endDate },
          ...(customerId ? { customerId } : {}),
        },
        include: {
          customer: { select: { id: true, code: true, name: true } },
          mechanic: { select: { fullName: true } },
          itemUnit: { select: { id: true, vinNo: true } },
          items: {
            include: {
              item: { select: { sku: true, name: true, uom: { select: { code: true } } } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const itemIds = items.map((i) => i.id);
    const unitIds = Array.from(
      new Set(workOrders.map((w) => w.itemUnit?.id).filter((x): x is string => Boolean(x))),
    );

    const [priceMap, plateRows] = await Promise.all([
      getItemPricesBatch(itemIds),
      unitIds.length > 0
        ? prisma
            .$queryRaw<Array<{ unit_id: string; plate_number: string | null }>>`
              SELECT unit_id, plate_number FROM item_unit_profiles WHERE unit_id IN (${Prisma.join(unitIds)})
            `
            .catch(() => [] as Array<{ unit_id: string; plate_number: string | null }>)
        : Promise.resolve([] as Array<{ unit_id: string; plate_number: string | null }>),
    ]);

    const plateByUnit = new Map(plateRows.map((p) => [p.unit_id, p.plate_number]));

    // Aggregate period ledger deltas and post-endDate deltas per item
    const periodMap = new Map<string, { inQty: number; outQty: number; adjQty: number; netDelta: number }>();
    for (const row of periodLedgers) {
      const delta = Number(row.qtyDelta);
      const prev = periodMap.get(row.itemId) ?? { inQty: 0, outQty: 0, adjQty: 0, netDelta: 0 };
      prev.netDelta += delta;
      if (row.movementType === 'ADJUST_IN' || row.movementType === 'ADJUST_OUT') {
        prev.adjQty += delta;
      } else if (delta > 0) {
        prev.inQty += delta;
      } else if (delta < 0) {
        prev.outQty += Math.abs(delta);
      }
      periodMap.set(row.itemId, prev);
    }

    const afterEndMap = new Map<string, number>();
    for (const row of afterEndLedgers) {
      afterEndMap.set(row.itemId, (afterEndMap.get(row.itemId) ?? 0) + Number(row.qtyDelta));
    }

    const stockMovementSummary = items
      .map((item) => {
        const currentQty = item.stockBalances.reduce((s, b) => s + Number(b.qtyOnHand), 0);
        const afterDelta = afterEndMap.get(item.id) ?? 0;
        const closingQty = Number((currentQty - afterDelta).toFixed(4));
        const p = periodMap.get(item.id) ?? { inQty: 0, outQty: 0, adjQty: 0, netDelta: 0 };
        const openingQty = Number((closingQty - p.netDelta).toFixed(4));
        return {
          itemId: item.id,
          sku: item.sku,
          name: item.name,
          categoryName: item.category.name,
          uomCode: item.uom.code,
          openingQty,
          inQty: Number(p.inQty.toFixed(4)),
          outQty: Number(p.outQty.toFixed(4)),
          adjQty: Number(p.adjQty.toFixed(4)),
          closingQty,
        };
      })
      .filter((r) => r.openingQty !== 0 || r.inQty !== 0 || r.outQty !== 0 || r.adjQty !== 0 || r.closingQty !== 0);

    const stockValuationRows = items
      .map((item) => {
        const qtyOnHand = item.stockBalances.reduce((s, b) => s + Number(b.qtyOnHand), 0);
        const qtyReserved = item.stockBalances.reduce((s, b) => s + Number(b.qtyReserved), 0);
        const qtyAvailable = Math.max(0, qtyOnHand - qtyReserved);
        const avgCostNum = Number(item.avgCost ?? 0);
        const unitPriceIdr =
          item.itemType === ItemType.CBU_UNIT
            ? 0
            : avgCostNum > 0
              ? avgCostNum
              : (priceMap.get(item.id) ?? 0);
        const costMethod = avgCostNum > 0 ? 'MOVING_AVG' : 'FALLBACK';
        const totalValueIdr = Math.round(qtyOnHand * unitPriceIdr);
        const binAgg = new Map<string, number>();
        for (const b of item.stockBalances) {
          const q = Number(b.qtyOnHand);
          if (q <= 0) continue;
          const label = `${b.bin.warehouse.code}/${b.bin.code}`;
          binAgg.set(label, (binAgg.get(label) ?? 0) + q);
        }
        const binsSummary = Array.from(binAgg.entries())
          .map(([label, q]) => `${label} (${Math.round(q)})`)
          .join(', ');

        return {
          itemId: item.id,
          sku: item.sku,
          name: item.name,
          categoryName: item.category.name,
          uomCode: item.uom.code,
          binsSummary: binsSummary || '-',
          qtyOnHand: Number(qtyOnHand.toFixed(4)),
          qtyReserved: Number(qtyReserved.toFixed(4)),
          qtyAvailable: Number(qtyAvailable.toFixed(4)),
          unitPriceIdr: Math.round(unitPriceIdr),
          costMethod,
          totalValueIdr,
        };
      })
      .filter((r) => r.qtyOnHand > 0)
      .sort((a, b) => b.totalValueIdr - a.totalValueIdr || a.sku.localeCompare(b.sku));

    const woLocationReport = workOrders.map((wo) => {
      const totalQty = wo.items.reduce((s, it) => s + Number(it.qtyUsed), 0);
      const totalCostIdr = Math.round(
        wo.items.reduce((s, it) => s + Number(it.qtyUsed) * Number(it.unitPrice ?? 0), 0),
      );
      const partsSummary =
        wo.items.length > 0
          ? wo.items.map((it) => `${it.item.sku} ×${Number(it.qtyUsed)} ${it.item.uom.code}`).join(', ')
          : 'Belum ada part diserahkan';
      return {
        woId: wo.id,
        woNumber: wo.woNumber,
        createdAt: wo.createdAt.toISOString(),
        status: wo.status,
        customerCode: wo.customer.code,
        customerName: wo.customer.name,
        plateNumber: wo.itemUnit ? (plateByUnit.get(wo.itemUnit.id) ?? null) : null,
        vinNo: wo.itemUnit?.vinNo ?? null,
        mechanicName: wo.mechanic?.fullName ?? '-',
        itemCount: wo.items.length,
        totalQty: Number(totalQty.toFixed(4)),
        partsSummary,
        totalCostIdr,
      };
    });

    sendSuccess(res, {
      filters: {
        startDate: toDateKey(startDate),
        endDate: toDateKey(endDate),
        warehouseId: warehouseId ?? null,
        customerId: customerId ?? null,
        warehouses,
        customers,
      },
      stockMovementSummary,
      stockValuationRows,
      woLocationReport,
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

type PeriodPreset = 'last_month' | 'this_month' | 'this_week' | 'today' | 'custom';

function resolvePeriodRange(
  rawPreset: unknown,
  rawStart?: unknown,
  rawEnd?: unknown,
): { preset: PeriodPreset; startDate: Date; endDate: Date } {
  const now = new Date();
  const presetStr = typeof rawPreset === 'string' ? rawPreset : 'this_month';
  const preset: PeriodPreset = (['last_month', 'this_month', 'this_week', 'today', 'custom'] as const).includes(
    presetStr as PeriodPreset,
  )
    ? (presetStr as PeriodPreset)
    : 'this_month';

  let startDate: Date;
  let endDate: Date;

  if (preset === 'today') {
    startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    endDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  } else if (preset === 'this_week') {
    const day = now.getDay(); // 0 = Sun
    const diffToMon = day === 0 ? -6 : 1 - day;
    startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMon, 0, 0, 0, 0);
    endDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  } else if (preset === 'last_month') {
    startDate = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
    endDate = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
  } else if (preset === 'custom' && typeof rawStart === 'string' && typeof rawEnd === 'string') {
    const parsedStart = new Date(rawStart);
    const parsedEnd = new Date(rawEnd);
    if (!Number.isNaN(parsedStart.getTime()) && !Number.isNaN(parsedEnd.getTime())) {
      startDate = new Date(
        parsedStart.getFullYear(),
        parsedStart.getMonth(),
        parsedStart.getDate(),
        0,
        0,
        0,
        0,
      );
      endDate = new Date(
        parsedEnd.getFullYear(),
        parsedEnd.getMonth(),
        parsedEnd.getDate(),
        23,
        59,
        59,
        999,
      );
      if (startDate > endDate) {
        const tmp = startDate;
        startDate = endDate;
        endDate = tmp;
      }
    } else {
      startDate = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
      endDate = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    }
  } else {
    // Default: this_month
    startDate = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    endDate = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
  }

  return { preset, startDate, endDate };
}

function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export async function getDashboardSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = req.user!;
    const isSuper = user.role.code === 'SUPER_ADMIN';
    const has = (perm: string) => isSuper || user.permissions.includes(perm);

    const { preset, startDate, endDate } = resolvePeriodRange(
      req.query.period,
      req.query.startDate,
      req.query.endDate,
    );

    // Isolate BARRACK_PIC from global Kudus warehouse stock / PO / SO numbers
    if (user.role.code === 'BARRACK_PIC') {
      const scopedCustomerId = user.customerId ?? '__UNBOUND__';
      const hideBarrackPrice = !user.barrackShowPrice;
      const [woOpen, woWaiting, barrackRecentWos] = await Promise.all([
        prisma.workOrder.count({
          where: { customerId: scopedCustomerId, status: { not: WorkOrderStatus.COMPLETED } },
        }),
        prisma.workOrder.count({
          where: { customerId: scopedCustomerId, status: WorkOrderStatus.WAITING_PARTS },
        }),
        prisma.workOrder.findMany({
          where: { customerId: scopedCustomerId },
          include: {
            customer: { select: { name: true } },
            itemUnit: { select: { vinNo: true } },
            items: { select: { qtyUsed: true, unitPrice: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 6,
        }),
      ]);

      const recentActivities = barrackRecentWos.map((wo) => {
        const totalAmount = wo.items.reduce(
          (sum, it) => sum + Number(it.qtyUsed) * Number(it.unitPrice ?? 0),
          0,
        );
        const totalQty = wo.items.reduce((sum, it) => sum + Number(it.qtyUsed), 0);
        const statusMeta: Record<
          WorkOrderStatus,
          { label: string; tone: 'success' | 'info' | 'warning' | 'danger' | 'neutral' }
        > = {
          OPEN: { label: 'Dibuka', tone: 'neutral' },
          WAITING_PARTS: { label: 'Menunggu Part', tone: 'warning' },
          IN_PROGRESS: { label: 'Dikerjakan', tone: 'info' },
          COMPLETED: { label: 'Selesai', tone: 'success' },
        };
        const st = statusMeta[wo.status];
        return {
          id: `WO:${wo.id}`,
          targetId: wo.id,
          referenceType: 'WORK_ORDER' as const,
          typeLabel: 'Work Order',
          docNumber: wo.woNumber,
          partyName: wo.customer.name,
          date: wo.createdAt.toISOString(),
          amount: !hideBarrackPrice && totalAmount > 0 ? Math.round(totalAmount) : null,
          qtyLabel: totalQty > 0 ? `${Math.round(totalQty)} item` : (wo.itemUnit?.vinNo ?? 'Servis Unit'),
          statusLabel: st.label,
          statusTone: st.tone,
        };
      });

      sendSuccess(res, {
        period: {
          preset,
          startDate: startDate.toISOString().slice(0, 10),
          endDate: endDate.toISOString().slice(0, 10),
        },
        selectedWarehouseId: null,
        warehouses: [],
        purchasingActivity: { total: 0, draft: 0, approved: 0, partialReceived: 0, completed: 0, grnPending: 0 },
        salesActivity: { total: 0, open: 0, reserved: 0, picking: 0, packed: 0, shipped: 0, doCount: 0 },
        inventoryKpis: { onHand: 0, allocated: 0, storedSkus: 0, available: 0, onOrder: 0, inTransit: 0, rejected: 0, deliveries: 0 },
        warehouseDistribution: { mode: 'warehouse', occupancyPercent: 0, occupiedBins: 0, totalBins: 0, slices: [] },
        outboundTrend: [],
        topOutboundSkus: [],
        inboundTrend: [],
        topInboundSkus: [],
        operationalHealth: {
          workshopOpen: woOpen,
          workshopWaitingParts: woWaiting,
          activeStocktakes: 0,
          invoiceDiscrepancy: 0,
          invoiceUnpaid: 0,
        },
        recentLedger: [],
        recentActivities,
      });
      return;
    }
    const warehouseId =
      typeof req.query.warehouseId === 'string' && req.query.warehouseId.trim() !== ''
        ? req.query.warehouseId.trim()
        : undefined;

    const dateFilter = { gte: startDate, lte: endDate };
    const binWarehouseFilter = warehouseId ? { bin: { warehouseId } } : {};

    const [
      warehouses,
      purchases,
      grnPendingCount,
      grnRejectedAgg,
      salesOrders,
      deliveryOrders,
      stockBalances,
      allActiveBins,
      openPurchaseItems,
      inTransitUnitsCount,
      inLedgers,
      outLedgers,
      periodSoItems,
      periodPoItems,
      workshopCounts,
      activeStocktakes,
      invoiceDiscrepancyCount,
      invoiceUnpaidCount,
      recentLedger,
      recentWos,
      recentPos,
      recentGrns,
      recentSos,
      recentInvoices,
    ] = await Promise.all([
      prisma.warehouse.findMany({
        where: { isActive: true },
        select: { id: true, code: true, name: true, warehouseType: true },
        orderBy: { name: 'asc' },
      }),
      has('purchasing:read')
        ? prisma.purchase.findMany({
            where: { createdAt: dateFilter },
            select: { id: true, status: true, createdAt: true },
          })
        : Promise.resolve([]),
      has('receiving:read')
        ? prisma.goodsReceipt.count({
            where: {
              inspectionStatus: InspectionStatus.PENDING,
              ...(warehouseId ? { warehouseId } : {}),
            },
          })
        : Promise.resolve(0),
      has('receiving:read')
        ? prisma.grnItem.aggregate({
            where: {
              qtyRejected: { gt: 0 },
              grn: {
                createdAt: dateFilter,
                ...(warehouseId ? { warehouseId } : {}),
              },
            },
            _sum: { qtyRejected: true },
          })
        : Promise.resolve({ _sum: { qtyRejected: null } }),
      has('outbound:read')
        ? prisma.salesOrder.findMany({
            where: { createdAt: dateFilter },
            select: { id: true, status: true, createdAt: true },
          })
        : Promise.resolve([]),
      has('outbound:read')
        ? prisma.deliveryOrder.findMany({
            where: { createdAt: dateFilter },
            select: { id: true, status: true, createdAt: true },
          })
        : Promise.resolve([]),
      has('inventory:read')
        ? prisma.stockBalance.findMany({
            where: {
              qtyOnHand: { gt: 0 },
              ...binWarehouseFilter,
            },
            select: {
              itemId: true,
              binId: true,
              qtyOnHand: true,
              qtyReserved: true,
              bin: {
                select: {
                  warehouseId: true,
                  warehouse: { select: { id: true, code: true, name: true } },
                },
              },
              item: {
                select: {
                  categoryId: true,
                  category: { select: { id: true, code: true, name: true } },
                },
              },
            },
          })
        : Promise.resolve([]),
      has('inventory:read')
        ? prisma.warehouseBin.count({
            where: {
              isActive: true,
              ...(warehouseId ? { warehouseId } : {}),
            },
          })
        : Promise.resolve(0),
      has('purchasing:read')
        ? prisma.purchaseItem.findMany({
            where: {
              purchase: {
                status: {
                  in: [PurchaseStatus.APPROVED, PurchaseStatus.PARTIAL_RECEIVED],
                },
              },
            },
            select: { qtyOrdered: true, qtyReceived: true },
          })
        : Promise.resolve([]),
      has('inventory:read')
        ? prisma.itemUnit.count({
            where: { currentStatus: ItemUnitStatus.IN_TRANSIT },
          })
        : Promise.resolve(0),
      has('inventory:read')
        ? prisma.stockLedger.findMany({
            where: {
              movementType: 'IN',
              createdAt: dateFilter,
              ...binWarehouseFilter,
            },
            select: { itemId: true, qtyDelta: true, createdAt: true },
          })
        : Promise.resolve([]),
      has('inventory:read')
        ? prisma.stockLedger.findMany({
            where: {
              movementType: 'OUT',
              createdAt: dateFilter,
              ...binWarehouseFilter,
            },
            select: { itemId: true, qtyDelta: true, createdAt: true },
          })
        : Promise.resolve([]),
      has('outbound:read')
        ? prisma.soItem.findMany({
            where: {
              salesOrder: {
                createdAt: dateFilter,
                status: { not: SalesOrderStatus.CANCELLED },
              },
            },
            select: {
              itemId: true,
              qtyOrdered: true,
              salesOrder: { select: { createdAt: true } },
              item: {
                select: {
                  id: true,
                  sku: true,
                  name: true,
                  uom: { select: { code: true } },
                },
              },
            },
          })
        : Promise.resolve([]),
      has('purchasing:read')
        ? prisma.purchaseItem.findMany({
            where: {
              purchase: {
                createdAt: dateFilter,
                status: { not: PurchaseStatus.CANCELLED },
              },
            },
            select: {
              itemId: true,
              qtyOrdered: true,
              purchase: { select: { createdAt: true } },
              item: {
                select: {
                  id: true,
                  sku: true,
                  name: true,
                  uom: { select: { code: true } },
                },
              },
            },
          })
        : Promise.resolve([]),
      has('workshop:read')
        ? prisma.workOrder.groupBy({
            by: ['status'],
            _count: { _all: true },
          })
        : Promise.resolve([]),
      has('stocktake:read')
        ? prisma.stocktake.count({
            where: {
              status: { in: [StocktakeStatus.DRAFT, StocktakeStatus.COUNTING, StocktakeStatus.REVIEW] },
              ...(warehouseId ? { warehouseId } : {}),
            },
          })
        : Promise.resolve(0),
      has('finance.invoice:read')
        ? prisma.supplierInvoice.count({ where: { matchStatus: InvoiceMatchStatus.DISCREPANCY } })
        : Promise.resolve(0),
      has('finance.invoice:read')
        ? prisma.supplierInvoice.count({ where: { paymentStatus: { not: 'PAID' } } })
        : Promise.resolve(0),
      has('inventory:read')
        ? prisma.stockLedger.findMany({
            where: binWarehouseFilter,
            include: {
              item: { select: { id: true, sku: true, name: true } },
              bin: { select: { code: true, warehouse: { select: { code: true } } } },
            },
            orderBy: { createdAt: 'desc' },
            take: 6,
          })
        : Promise.resolve([]),
      has('workshop:read')
        ? prisma.workOrder.findMany({
            include: {
              customer: { select: { name: true } },
              items: { select: { qtyUsed: true, unitPrice: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: 6,
          })
        : Promise.resolve([]),
      has('purchasing:read')
        ? prisma.purchase.findMany({
            include: {
              supplier: { select: { name: true } },
              items: { select: { qtyOrdered: true, unitPrice: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: 6,
          })
        : Promise.resolve([]),
      has('receiving:read')
        ? prisma.goodsReceipt.findMany({
            where: warehouseId ? { warehouseId } : {},
            include: {
              purchase: { select: { supplier: { select: { name: true } } } },
              items: {
                select: {
                  qtyTally: true,
                  purchaseItem: { select: { unitPrice: true } },
                },
              },
            },
            orderBy: { createdAt: 'desc' },
            take: 6,
          })
        : Promise.resolve([]),
      has('outbound:read')
        ? prisma.salesOrder.findMany({
            include: {
              customer: { select: { name: true } },
              items: { select: { qtyOrdered: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: 6,
          })
        : Promise.resolve([]),
      has('finance.invoice:read')
        ? prisma.supplierInvoice.findMany({
            include: {
              purchase: { select: { supplier: { select: { name: true } } } },
            },
            orderBy: { createdAt: 'desc' },
            take: 6,
          })
        : Promise.resolve([]),
    ]);

    // 1. Purchasing Activity Breakdown
    const purchasingActivity = {
      total: purchases.length,
      draft: purchases.filter((p) => p.status === PurchaseStatus.DRAFT).length,
      approved: purchases.filter((p) => p.status === PurchaseStatus.APPROVED).length,
      partialReceived: purchases.filter((p) => p.status === PurchaseStatus.PARTIAL_RECEIVED).length,
      completed: purchases.filter((p) => p.status === PurchaseStatus.COMPLETED).length,
      grnPending: grnPendingCount,
    };

    // 2. Sales / Outbound Activity Breakdown
    const salesActivity = {
      total: salesOrders.length,
      open: salesOrders.filter((s) => s.status === SalesOrderStatus.OPEN).length,
      reserved: salesOrders.filter((s) => s.status === SalesOrderStatus.RESERVED).length,
      picking: salesOrders.filter((s) => s.status === SalesOrderStatus.PICKING).length,
      packed: salesOrders.filter((s) => s.status === SalesOrderStatus.PACKED).length,
      shipped: salesOrders.filter((s) => s.status === SalesOrderStatus.SHIPPED).length,
      doCount: deliveryOrders.length,
    };

    // 3. 8 Compact Inventory KPIs
    let totalOnHand = 0;
    let totalAllocated = 0;
    const distinctItemIds = new Set<string>();
    const occupiedBinIds = new Set<string>();
    const distributionMap = new Map<string, { id: string; name: string; code: string; qty: number }>();

    for (const bal of stockBalances) {
      const onHand = Number(bal.qtyOnHand);
      const reserved = Number(bal.qtyReserved);
      totalOnHand += onHand;
      totalAllocated += reserved;
      if (onHand > 0) {
        distinctItemIds.add(bal.itemId);
        occupiedBinIds.add(bal.binId);
      }

      // Slice by Warehouse if viewing all warehouses, or by Category if filtering a specific warehouse
      const sliceKey = warehouseId ? bal.item.category.id : bal.bin.warehouse.id;
      const sliceName = warehouseId ? bal.item.category.name : bal.bin.warehouse.name;
      const sliceCode = warehouseId ? bal.item.category.code : bal.bin.warehouse.code;
      const existing = distributionMap.get(sliceKey) ?? {
        id: sliceKey,
        name: sliceName,
        code: sliceCode,
        qty: 0,
      };
      existing.qty += onHand;
      distributionMap.set(sliceKey, existing);
    }

    const totalAvailable = Math.max(0, totalOnHand - totalAllocated);
    const totalOnOrder = openPurchaseItems.reduce(
      (sum, pi) => sum + Math.max(0, Number(pi.qtyOrdered) - Number(pi.qtyReceived)),
      0,
    );
    const totalRejected = Number(grnRejectedAgg._sum.qtyRejected ?? 0);
    const dispatchedOrDeliveredDos = deliveryOrders.filter(
      (d) => d.status === DeliveryOrderStatus.DISPATCHED || d.status === DeliveryOrderStatus.DELIVERED,
    ).length;

    const inventoryKpis = {
      onHand: Math.round(totalOnHand),
      allocated: Math.round(totalAllocated),
      storedSkus: distinctItemIds.size,
      available: Math.round(totalAvailable),
      onOrder: Math.round(totalOnOrder),
      inTransit: inTransitUnitsCount + grnPendingCount,
      rejected: Math.round(totalRejected),
      deliveries: dispatchedOrDeliveredDos,
    };

    // 4. Warehouse Distribution Donut
    const occupiedBins = occupiedBinIds.size;
    const totalBins = allActiveBins;
    const occupancyPercent = totalBins > 0 ? Math.round((occupiedBins / totalBins) * 100) : 0;

    const sortedSlices = Array.from(distributionMap.values()).sort((a, b) => b.qty - a.qty);
    const topSlices = sortedSlices.slice(0, 5);
    const othersQty = sortedSlices.slice(5).reduce((sum, s) => sum + s.qty, 0);
    if (othersQty > 0) {
      topSlices.push({ id: 'others', name: 'Lainnya', code: 'OTHER', qty: othersQty });
    }
    const totalSliceQty = topSlices.reduce((sum, s) => sum + s.qty, 0);
    const distributionSlices = topSlices.map((s) => ({
      id: s.id,
      name: s.name,
      code: s.code,
      qty: Math.round(s.qty),
      percentage: totalSliceQty > 0 ? Math.round((s.qty / totalSliceQty) * 100) : 0,
    }));

    // 5. Daily Trend Series (capped to 62 days for smooth rendering)
    const dayKeys: string[] = [];
    const cursor = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
    const lastDay = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate());
    while (cursor <= lastDay && dayKeys.length < 62) {
      dayKeys.push(toDateKey(cursor));
      cursor.setDate(cursor.getDate() + 1);
    }

    const outboundByDay = new Map<string, { qty: number; orders: number }>();
    const inboundByDay = new Map<string, { qty: number; orders: number }>();
    for (const k of dayKeys) {
      outboundByDay.set(k, { qty: 0, orders: 0 });
      inboundByDay.set(k, { qty: 0, orders: 0 });
    }

    // Aggregate outbound qty from StockLedger OUT (or fallback to SoItem ordered qty if ledger is empty)
    if (outLedgers.length > 0) {
      for (const row of outLedgers) {
        const k = toDateKey(row.createdAt);
        const bucket = outboundByDay.get(k);
        if (bucket) {
          bucket.qty += Math.abs(Number(row.qtyDelta));
        }
      }
    } else {
      for (const row of periodSoItems) {
        const k = toDateKey(row.salesOrder.createdAt);
        const bucket = outboundByDay.get(k);
        if (bucket) {
          bucket.qty += Number(row.qtyOrdered);
        }
      }
    }
    for (const so of salesOrders) {
      const k = toDateKey(so.createdAt);
      const bucket = outboundByDay.get(k);
      if (bucket) bucket.orders += 1;
    }

    // Aggregate inbound qty from StockLedger IN (or fallback to PurchaseItem ordered qty if ledger is empty)
    if (inLedgers.length > 0) {
      for (const row of inLedgers) {
        const k = toDateKey(row.createdAt);
        const bucket = inboundByDay.get(k);
        if (bucket) {
          bucket.qty += Math.abs(Number(row.qtyDelta));
        }
      }
    } else {
      for (const row of periodPoItems) {
        const k = toDateKey(row.purchase.createdAt);
        const bucket = inboundByDay.get(k);
        if (bucket) {
          bucket.qty += Number(row.qtyOrdered);
        }
      }
    }
    for (const po of purchases) {
      const k = toDateKey(po.createdAt);
      const bucket = inboundByDay.get(k);
      if (bucket) bucket.orders += 1;
    }

    const outboundTrend = dayKeys.map((date) => {
      const bucket = outboundByDay.get(date)!;
      const dayNum = Number(date.slice(8, 10));
      return { date, label: String(dayNum), qty: Math.round(bucket.qty), orders: bucket.orders };
    });

    const inboundTrend = dayKeys.map((date) => {
      const bucket = inboundByDay.get(date)!;
      const dayNum = Number(date.slice(8, 10));
      return { date, label: String(dayNum), qty: Math.round(bucket.qty), orders: bucket.orders };
    });

    // 6. Top 5 Outbound SKUs
    const outboundSkuMap = new Map<string, { itemId: string; sku: string; name: string; uomCode: string; qty: number }>();
    for (const row of periodSoItems) {
      const prev = outboundSkuMap.get(row.itemId) ?? {
        itemId: row.item.id,
        sku: row.item.sku,
        name: row.item.name,
        uomCode: row.item.uom.code,
        qty: 0,
      };
      prev.qty += Number(row.qtyOrdered);
      outboundSkuMap.set(row.itemId, prev);
    }
    const topOutboundSkus = Array.from(outboundSkuMap.values())
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 5)
      .map((item, idx) => ({ rank: idx + 1, ...item, qty: Math.round(item.qty) }));

    // 7. Top 5 Inbound SKUs
    const inboundSkuMap = new Map<string, { itemId: string; sku: string; name: string; uomCode: string; qty: number }>();
    for (const row of periodPoItems) {
      const prev = inboundSkuMap.get(row.itemId) ?? {
        itemId: row.item.id,
        sku: row.item.sku,
        name: row.item.name,
        uomCode: row.item.uom.code,
        qty: 0,
      };
      prev.qty += Number(row.qtyOrdered);
      inboundSkuMap.set(row.itemId, prev);
    }
    const topInboundSkus = Array.from(inboundSkuMap.values())
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 5)
      .map((item, idx) => ({ rank: idx + 1, ...item, qty: Math.round(item.qty) }));

    // 8. Operational Health (Workshop, Stocktake, Finance)
    const woMap = new Map<WorkOrderStatus, number>();
    for (const w of workshopCounts) {
      woMap.set(w.status, w._count._all);
    }
    const operationalHealth = {
      workshopOpen:
        (woMap.get(WorkOrderStatus.OPEN) ?? 0) +
        (woMap.get(WorkOrderStatus.IN_PROGRESS) ?? 0) +
        (woMap.get(WorkOrderStatus.WAITING_PARTS) ?? 0),
      workshopWaitingParts: woMap.get(WorkOrderStatus.WAITING_PARTS) ?? 0,
      activeStocktakes,
      invoiceDiscrepancy: invoiceDiscrepancyCount,
      invoiceUnpaid: invoiceUnpaidCount,
    };

    // 9. Cross-Module Recent Document Activity (top 6 latest across permitted modules)
    type ActivityTone = 'success' | 'info' | 'warning' | 'danger' | 'neutral';
    interface ActivityEntry {
      id: string;
      targetId: string;
      referenceType: 'WORK_ORDER' | 'PURCHASE' | 'GOODS_RECEIPT' | 'SALES_ORDER' | 'INVOICE';
      typeLabel: string;
      docNumber: string;
      partyName: string;
      date: string;
      sortMs: number;
      amount: number | null;
      qtyLabel: string | null;
      statusLabel: string;
      statusTone: ActivityTone;
    }

    const activityPool: ActivityEntry[] = [];

    for (const inv of recentInvoices) {
      let statusLabel = 'Belum Lunas';
      let statusTone: ActivityTone = 'warning';
      if (inv.matchStatus === InvoiceMatchStatus.DISCREPANCY) {
        statusLabel = 'Selisih';
        statusTone = 'danger';
      } else if (inv.paymentStatus === 'PAID') {
        statusLabel = 'Lunas';
        statusTone = 'success';
      } else if (inv.paymentStatus === 'PARTIAL') {
        statusLabel = 'Parsial';
        statusTone = 'info';
      }
      activityPool.push({
        id: `INV:${inv.id}`,
        targetId: inv.id,
        referenceType: 'INVOICE',
        typeLabel: 'Invoice Supplier',
        docNumber: inv.invoiceNumber,
        partyName: inv.purchase.supplier.name,
        date: inv.createdAt.toISOString(),
        sortMs: inv.createdAt.getTime(),
        amount: Math.round(Number(inv.invoiceAmount)),
        qtyLabel: null,
        statusLabel,
        statusTone,
      });
    }

    for (const po of recentPos) {
      const poAmount = po.items.reduce(
        (sum, it) => sum + Number(it.qtyOrdered) * Number(it.unitPrice),
        0,
      );
      const poQty = po.items.reduce((sum, it) => sum + Number(it.qtyOrdered), 0);
      const poStatusMap: Record<PurchaseStatus, { label: string; tone: ActivityTone }> = {
        DRAFT: { label: 'Draft', tone: 'neutral' },
        APPROVED: { label: 'Disetujui', tone: 'success' },
        PARTIAL_RECEIVED: { label: 'Parsial', tone: 'info' },
        COMPLETED: { label: 'Selesai', tone: 'success' },
        CANCELLED: { label: 'Dibatalkan', tone: 'danger' },
      };
      const st = poStatusMap[po.status];
      activityPool.push({
        id: `PO:${po.id}`,
        targetId: po.id,
        referenceType: 'PURCHASE',
        typeLabel: 'Purchase Order',
        docNumber: po.poNumber,
        partyName: po.supplier.name,
        date: po.createdAt.toISOString(),
        sortMs: po.createdAt.getTime(),
        amount: poAmount > 0 ? Math.round(poAmount) : null,
        qtyLabel: `${Math.round(poQty)} unit`,
        statusLabel: st.label,
        statusTone: st.tone,
      });
    }

    for (const grn of recentGrns) {
      const grnAmount = grn.items.reduce(
        (sum, it) => sum + Number(it.qtyTally) * Number(it.purchaseItem.unitPrice),
        0,
      );
      const grnQty = grn.items.reduce((sum, it) => sum + Number(it.qtyTally), 0);
      const grnStatusMap: Record<InspectionStatus, { label: string; tone: ActivityTone }> = {
        PENDING: { label: 'Menunggu QC', tone: 'warning' },
        PASSED: { label: 'Diterima', tone: 'success' },
        PARTIAL_REJECT: { label: 'Parsial QC', tone: 'info' },
        REJECTED: { label: 'Ditolak', tone: 'danger' },
      };
      const st = grnStatusMap[grn.inspectionStatus];
      activityPool.push({
        id: `GRN:${grn.id}`,
        targetId: grn.id,
        referenceType: 'GOODS_RECEIPT',
        typeLabel: 'Penerimaan GRN',
        docNumber: grn.grnNumber,
        partyName: grn.purchase.supplier.name,
        date: grn.createdAt.toISOString(),
        sortMs: grn.createdAt.getTime(),
        amount: grnAmount > 0 ? Math.round(grnAmount) : null,
        qtyLabel: `${Math.round(grnQty)} unit`,
        statusLabel: st.label,
        statusTone: st.tone,
      });
    }

    for (const wo of recentWos) {
      const woAmount = wo.items.reduce(
        (sum, it) => sum + Number(it.qtyUsed) * Number(it.unitPrice),
        0,
      );
      const woQty = wo.items.reduce((sum, it) => sum + Number(it.qtyUsed), 0);
      const woStatusMap: Record<WorkOrderStatus, { label: string; tone: ActivityTone }> = {
        OPEN: { label: 'Dibuka', tone: 'neutral' },
        WAITING_PARTS: { label: 'Menunggu Part', tone: 'warning' },
        IN_PROGRESS: { label: 'Dikerjakan', tone: 'info' },
        COMPLETED: { label: 'Selesai', tone: 'success' },
      };
      const st = woStatusMap[wo.status];
      activityPool.push({
        id: `WO:${wo.id}`,
        targetId: wo.id,
        referenceType: 'WORK_ORDER',
        typeLabel: 'Work Order',
        docNumber: wo.woNumber,
        partyName: wo.customer.name,
        date: wo.createdAt.toISOString(),
        sortMs: wo.createdAt.getTime(),
        amount: woAmount > 0 ? Math.round(woAmount) : null,
        qtyLabel: woQty > 0 ? `${Math.round(woQty)} item` : 'Servis Unit',
        statusLabel: st.label,
        statusTone: st.tone,
      });
    }

    for (const so of recentSos) {
      const soQty = so.items.reduce((sum, it) => sum + Number(it.qtyOrdered), 0);
      const soStatusMap: Record<SalesOrderStatus, { label: string; tone: ActivityTone }> = {
        OPEN: { label: 'Dibuka', tone: 'warning' },
        RESERVED: { label: 'Reservasi', tone: 'info' },
        PICKING: { label: 'Picking', tone: 'info' },
        PACKED: { label: 'Dikemas', tone: 'info' },
        SHIPPED: { label: 'Terkirim', tone: 'success' },
        CANCELLED: { label: 'Dibatalkan', tone: 'danger' },
      };
      const st = soStatusMap[so.status];
      activityPool.push({
        id: `SO:${so.id}`,
        targetId: so.id,
        referenceType: 'SALES_ORDER',
        typeLabel: 'Sales Order',
        docNumber: so.soNumber,
        partyName: so.customer.name,
        date: so.createdAt.toISOString(),
        sortMs: so.createdAt.getTime(),
        amount: null,
        qtyLabel: `${Math.round(soQty)} unit`,
        statusLabel: st.label,
        statusTone: st.tone,
      });
    }

    const recentActivities = activityPool
      .sort((a, b) => b.sortMs - a.sortMs)
      .slice(0, 6)
      .map(({ sortMs: _ignore, ...rest }) => rest);

    sendSuccess(res, {
      period: {
        preset,
        startDate: toDateKey(startDate),
        endDate: toDateKey(endDate),
      },
      selectedWarehouseId: warehouseId ?? null,
      warehouses,
      purchasingActivity,
      salesActivity,
      inventoryKpis,
      warehouseDistribution: {
        mode: warehouseId ? 'category' : 'warehouse',
        occupancyPercent,
        occupiedBins,
        totalBins,
        slices: distributionSlices,
      },
      outboundTrend,
      topOutboundSkus,
      inboundTrend,
      topInboundSkus,
      operationalHealth,
      recentLedger,
      recentActivities,
    });
  } catch (error) {
    next(error);
  }
}

const ALLOWED_DASHBOARD_WIDGETS = [
  'shortcuts',
  'recent_activity',
  'activity_kpi',
  'warehouse_donut',
  'sales_chart',
  'top_sales_sku',
  'purchase_chart',
  'top_purchase_sku',
  'fsn_alerts',
  'ops_ledger',
] as const;

const DashboardLayoutPayloadSchema = z.object({
  order: z.array(z.enum(ALLOWED_DASHBOARD_WIDGETS)).min(1).max(25),
  hidden: z.array(z.enum(ALLOWED_DASHBOARD_WIDGETS)).max(25).default([]),
  wide: z.array(z.enum(ALLOWED_DASHBOARD_WIDGETS)).max(25).optional().default([]),
  shortcuts: z.array(z.string().trim().min(1).max(40)).max(15).optional(),
  layoutVersion: z.number().int().optional(),
});

let dashboardLayoutTableReady = false;

async function ensureDashboardLayoutTable(): Promise<void> {
  if (dashboardLayoutTableReady) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS user_dashboard_layouts (
      user_id CHAR(36) NOT NULL PRIMARY KEY,
      layout_json LONGTEXT NOT NULL,
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  dashboardLayoutTableReady = true;
}

export async function getDashboardLayout(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!.id;
    await ensureDashboardLayoutTable();

    const rows = await prisma.$queryRaw<Array<{ layout_json: unknown }>>`
      SELECT layout_json FROM user_dashboard_layouts WHERE user_id = ${userId} LIMIT 1
    `;

    if (rows.length === 0) {
      sendSuccess(res, null);
      return;
    }

    const raw = rows[0].layout_json;
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const validated = DashboardLayoutPayloadSchema.safeParse(parsed);

    if (!validated.success) {
      sendSuccess(res, null);
      return;
    }

    const data = validated.data;
    const ver = data.layoutVersion ?? 1;
    if (ver < 3) {
      const migratedHidden =
        ver < 2
          ? Array.from(
              new Set([...data.hidden, 'sales_chart' as const, 'purchase_chart' as const]),
            )
          : data.hidden;
      const migratedOrder = Array.from(
        new Set([
          'shortcuts' as const,
          'recent_activity' as const,
          ...data.order,
        ]),
      );
      sendSuccess(res, {
        ...data,
        order: migratedOrder,
        hidden: migratedHidden,
        layoutVersion: 3,
      });
      return;
    }

    sendSuccess(res, data);
  } catch (error) {
    next(error);
  }
}

export async function saveDashboardLayout(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!.id;
    const parsed = DashboardLayoutPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'Format tata letak dasbor tidak valid.');
    }

    // Deduplicate order while preserving user sequence
    const dedupedOrder = Array.from(new Set(parsed.data.order));
    const dedupedHidden = Array.from(new Set(parsed.data.hidden));
    const dedupedWide = Array.from(new Set(parsed.data.wide));

    const dedupedShortcuts = parsed.data.shortcuts
      ? Array.from(new Set(parsed.data.shortcuts))
      : undefined;

    const payload = {
      order: dedupedOrder,
      hidden: dedupedHidden,
      wide: dedupedWide,
      ...(dedupedShortcuts !== undefined ? { shortcuts: dedupedShortcuts } : {}),
      layoutVersion: 3,
    };
    const serialized = JSON.stringify(payload);

    await ensureDashboardLayoutTable();
    await prisma.$executeRaw`
      INSERT INTO user_dashboard_layouts (user_id, layout_json, updated_at)
      VALUES (${userId}, ${serialized}, NOW(3))
      ON DUPLICATE KEY UPDATE
        layout_json = ${serialized},
        updated_at = NOW(3)
    `;

    sendSuccess(res, payload, { message: 'Tata letak dasbor berhasil disimpan.' });
  } catch (error) {
    next(error);
  }
}

export async function getSystemSettings(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const barrackShowPrice = await getBarrackShowPrice();
    sendSuccess(res, { barrackShowPrice });
  } catch (error) {
    next(error);
  }
}

export async function updateSystemSettings(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (req.user?.role.code !== 'SUPER_ADMIN') {
      throw new AppError(403, 'Hanya Super Admin yang dapat mengubah pengaturan sistem.');
    }
    const barrackShowPrice = Boolean(req.body?.barrackShowPrice);
    await setBarrackShowPrice(barrackShowPrice);
    sendSuccess(
      res,
      { barrackShowPrice },
      { message: 'Pengaturan visibilitas harga untuk PIC Lokasi berhasil disimpan.' },
    );
  } catch (error) {
    next(error);
  }
}
