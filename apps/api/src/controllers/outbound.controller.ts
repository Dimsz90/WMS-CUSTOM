import { NextFunction, Request, Response } from 'express';
import { DeliveryOrderStatus, ItemUnitStatus, Prisma, SalesOrderStatus } from '@prisma/client';
import {
  CancelSalesOrderInput,
  CreateDeliveryOrderInput,
  CreateSalesOrderInput,
  DeliveryOrderQuery,
  DispatchDeliveryOrderInput,
  ReserveSalesOrderInput,
  SalesOrderQuery,
} from '@wms/shared';
import { prisma } from '../lib/prisma';
import { AppError } from '../middlewares/error.middleware';
import { inventoryService } from '../services/inventory.service';
import { buildPaginationMeta, sendSuccess } from '../utils/response';

const SO_INCLUDE = {
  customer: { select: { id: true, code: true, name: true } },
  items: {
    include: {
      item: { select: { id: true, sku: true, name: true, trackingMode: true } },
    },
  },
  deliveryOrders: true,
} satisfies Prisma.SalesOrderInclude;

const DO_INCLUDE = {
  salesOrder: {
    select: {
      id: true,
      soNumber: true,
      status: true,
      customer: { select: { id: true, code: true, name: true } },
    },
  },
} satisfies Prisma.DeliveryOrderInclude;

function generateDocNumber(prefix: string): string {
  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${stamp}-${rand}`;
}

export async function listSalesOrders(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { page, limit, search, sortBy, sortOrder, customerId, status } =
      req.query as unknown as SalesOrderQuery;
    const skip = (page - 1) * limit;

    const where: Prisma.SalesOrderWhereInput = {
      ...(customerId ? { customerId } : {}),
      ...(status ? { status } : {}),
      ...(search
        ? {
            OR: [
              { soNumber: { contains: search } },
              { customer: { name: { contains: search } } },
            ],
          }
        : {}),
    };

    const allowedSortFields = new Set(['soNumber', 'status', 'createdAt']);
    const orderField = sortBy && allowedSortFields.has(sortBy) ? sortBy : 'createdAt';

    const [items, total] = await Promise.all([
      prisma.salesOrder.findMany({
        where,
        include: SO_INCLUDE,
        skip,
        take: limit,
        orderBy: { [orderField]: sortOrder },
      }),
      prisma.salesOrder.count({ where }),
    ]);

    sendSuccess(res, items, { meta: buildPaginationMeta(page, limit, total) });
  } catch (error) {
    next(error);
  }
}

export async function getSalesOrderById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const so = await prisma.salesOrder.findUnique({ where: { id }, include: SO_INCLUDE });
    if (!so) {
      throw new AppError(404, 'Sales Order tidak ditemukan.');
    }
    sendSuccess(res, so);
  } catch (error) {
    next(error);
  }
}

export async function createSalesOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body as CreateSalesOrderInput;
    const so = await prisma.salesOrder.create({
      data: {
        soNumber: body.soNumber || generateDocNumber('SO'),
        customerId: body.customerId,
        status: SalesOrderStatus.OPEN,
        notes: body.notes ?? null,
        items: {
          create: body.items.map((item) => ({
            itemId: item.itemId,
            qtyOrdered: new Prisma.Decimal(item.qtyOrdered),
          })),
        },
      },
      include: SO_INCLUDE,
    });

    sendSuccess(res, so, { statusCode: 201, message: 'Sales Order berhasil dibuat.' });
  } catch (error) {
    next(error);
  }
}

export async function reserveSalesOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const body = req.body as ReserveSalesOrderInput;

    const so = await prisma.salesOrder.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!so) {
      throw new AppError(404, 'Sales Order tidak ditemukan.');
    }
    if (so.status !== SalesOrderStatus.OPEN && so.status !== SalesOrderStatus.RESERVED) {
      throw new AppError(409, `Sales Order berstatus ${so.status} tidak dapat direservasi.`);
    }

    const soItemMap = new Map(so.items.map((item) => [item.id, item]));
    for (const alloc of body.allocations) {
      const soItem = soItemMap.get(alloc.soItemId);
      if (!soItem) {
        throw new AppError(400, `SO Item ${alloc.soItemId} tidak termasuk dalam Sales Order ini.`);
      }
      const remainingToReserve = Number(soItem.qtyOrdered) - Number(soItem.qtyReserved);
      if (alloc.qty > remainingToReserve) {
        throw new AppError(400, `Qty reservasi (${alloc.qty}) melebihi sisa order (${remainingToReserve}).`);
      }
    }

    for (const alloc of body.allocations) {
      const soItem = soItemMap.get(alloc.soItemId)!;
      await inventoryService.reserveStock({
        itemId: soItem.itemId,
        binId: alloc.binId,
        qty: alloc.qty,
        batchNo: alloc.batchNo ?? null,
        vinNo: alloc.vinNo ?? null,
        referenceType: 'SALES_ORDER',
        referenceId: so.soNumber,
        userId: req.user!.id,
        notes: `Reservasi SO ${so.soNumber}`,
      });
    }

    const updated = await prisma.$transaction(async (tx) => {
      for (const alloc of body.allocations) {
        await tx.soItem.update({
          where: { id: alloc.soItemId },
          data: { qtyReserved: { increment: new Prisma.Decimal(alloc.qty) } },
        });
      }

      const expiresAt =
        body.reservationExpiresAt !== undefined
          ? body.reservationExpiresAt
          : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

      return tx.salesOrder.update({
        where: { id },
        data: {
          status: SalesOrderStatus.RESERVED,
          reservationExpiresAt: expiresAt,
        },
        include: SO_INCLUDE,
      });
    });

    sendSuccess(res, updated, { message: 'Stok Sales Order berhasil direservasi.' });
  } catch (error) {
    next(error);
  }
}

export async function cancelSalesOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const body = req.body as CancelSalesOrderInput;

    const so = await prisma.salesOrder.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!so) {
      throw new AppError(404, 'Sales Order tidak ditemukan.');
    }
    if (so.status === SalesOrderStatus.SHIPPED || so.status === SalesOrderStatus.CANCELLED) {
      throw new AppError(409, `Sales Order berstatus ${so.status} tidak dapat dibatalkan.`);
    }

    const soItemMap = new Map(so.items.map((item) => [item.id, item]));
    const allocationsToRelease = [...(body.allocationsToRelease ?? [])];

    // If caller didn't specify explicit allocations, auto-discover active reserved balances for this SO
    if (allocationsToRelease.length === 0) {
      const ledgerBins = await prisma.stockLedger.findMany({
        where: {
          referenceType: 'SALES_ORDER',
          referenceId: so.soNumber,
          movementType: 'RESERVE',
        },
        select: { binId: true, itemId: true, batchNo: true, vinNo: true },
      });
      const preferredKeys = new Set(
        ledgerBins.map((l) => `${l.itemId}|${l.binId}|${l.batchNo}|${l.vinNo}`),
      );

      for (const soItem of so.items) {
        let remaining = Number(soItem.qtyReserved);
        if (remaining <= 0) continue;

        const reservedRows = await prisma.stockBalance.findMany({
          where: {
            itemId: soItem.itemId,
            qtyReserved: { gt: 0 },
          },
          orderBy: { updatedAt: 'desc' },
        });

        // Prioritize rows that were reserved by this SO in stock ledger
        reservedRows.sort((a, b) => {
          const aPref = preferredKeys.has(`${a.itemId}|${a.binId}|${a.batchNo}|${a.vinNo}`) ? 0 : 1;
          const bPref = preferredKeys.has(`${b.itemId}|${b.binId}|${b.batchNo}|${b.vinNo}`) ? 0 : 1;
          return aPref - bPref;
        });

        for (const row of reservedRows) {
          if (remaining <= 0) break;
          const canRelease = Math.min(remaining, Number(row.qtyReserved));
          if (canRelease > 0) {
            allocationsToRelease.push({
              soItemId: soItem.id,
              binId: row.binId,
              qty: canRelease,
              batchNo: row.batchNo || null,
              vinNo: row.vinNo || null,
            });
            remaining -= canRelease;
          }
        }
      }
    }

    for (const alloc of allocationsToRelease) {
      const soItem = soItemMap.get(alloc.soItemId);
      if (!soItem) {
        throw new AppError(400, `SO Item ${alloc.soItemId} tidak ditemukan.`);
      }
      await inventoryService.releaseReservation({
        itemId: soItem.itemId,
        binId: alloc.binId,
        qty: alloc.qty,
        batchNo: alloc.batchNo ?? null,
        vinNo: alloc.vinNo ?? null,
        referenceType: 'SALES_ORDER_CANCEL',
        referenceId: so.soNumber,
        userId: req.user!.id,
        notes: `Rilis reservasi pembatalan SO ${so.soNumber}`,
      });
    }

    const updated = await prisma.$transaction(async (tx) => {
      for (const alloc of allocationsToRelease) {
        await tx.soItem.update({
          where: { id: alloc.soItemId },
          data: { qtyReserved: { decrement: new Prisma.Decimal(alloc.qty) } },
        });
      }

      return tx.salesOrder.update({
        where: { id },
        data: { status: SalesOrderStatus.CANCELLED },
        include: SO_INCLUDE,
      });
    });

    sendSuccess(res, updated, { message: 'Sales Order berhasil dibatalkan.' });
  } catch (error) {
    next(error);
  }
}

export async function listDeliveryOrders(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { page, limit, search, sortBy, sortOrder, soId, status } =
      req.query as unknown as DeliveryOrderQuery;
    const skip = (page - 1) * limit;

    const where: Prisma.DeliveryOrderWhereInput = {
      ...(soId ? { soId } : {}),
      ...(status ? { status } : {}),
      ...(search
        ? {
            OR: [
              { doNumber: { contains: search } },
              { salesOrder: { soNumber: { contains: search } } },
            ],
          }
        : {}),
    };

    const allowedSortFields = new Set(['doNumber', 'shippingDate', 'status', 'createdAt']);
    const orderField = sortBy && allowedSortFields.has(sortBy) ? sortBy : 'createdAt';

    const [items, total] = await Promise.all([
      prisma.deliveryOrder.findMany({
        where,
        include: DO_INCLUDE,
        skip,
        take: limit,
        orderBy: { [orderField]: sortOrder },
      }),
      prisma.deliveryOrder.count({ where }),
    ]);

    sendSuccess(res, items, { meta: buildPaginationMeta(page, limit, total) });
  } catch (error) {
    next(error);
  }
}

export async function getDeliveryOrderById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const deliveryOrder = await prisma.deliveryOrder.findUnique({ where: { id }, include: DO_INCLUDE });
    if (!deliveryOrder) {
      throw new AppError(404, 'Delivery Order tidak ditemukan.');
    }
    sendSuccess(res, deliveryOrder);
  } catch (error) {
    next(error);
  }
}

export async function createDeliveryOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body as CreateDeliveryOrderInput;
    const so = await prisma.salesOrder.findUnique({ where: { id: body.soId } });
    if (!so) {
      throw new AppError(404, 'Sales Order tidak ditemukan.');
    }
    if (so.status === SalesOrderStatus.CANCELLED || so.status === SalesOrderStatus.OPEN) {
      throw new AppError(409, `Sales Order berstatus ${so.status} belum siap dibuatkan Delivery Order.`);
    }

    const deliveryOrder = await prisma.deliveryOrder.create({
      data: {
        doNumber: body.doNumber || generateDocNumber('DO'),
        soId: body.soId,
        shippingDate: body.shippingDate,
        driverInfo: body.driverInfo ?? null,
        status: DeliveryOrderStatus.DRAFT,
      },
      include: DO_INCLUDE,
    });

    sendSuccess(res, deliveryOrder, { statusCode: 201, message: 'Draft Delivery Order berhasil dibuat.' });
  } catch (error) {
    next(error);
  }
}

export async function dispatchDeliveryOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const body = req.body as DispatchDeliveryOrderInput;

    const deliveryOrder = await prisma.deliveryOrder.findUnique({
      where: { id },
      include: { salesOrder: { include: { items: true } } },
    });
    if (!deliveryOrder) {
      throw new AppError(404, 'Delivery Order tidak ditemukan.');
    }
    if (deliveryOrder.status !== DeliveryOrderStatus.DRAFT) {
      throw new AppError(409, `Delivery Order sudah berstatus ${deliveryOrder.status}.`);
    }

    const soItemMap = new Map(deliveryOrder.salesOrder.items.map((item) => [item.id, item]));
    for (const alloc of body.allocations) {
      const soItem = soItemMap.get(alloc.soItemId);
      if (!soItem) {
        throw new AppError(400, `SO Item ${alloc.soItemId} tidak termasuk dalam Sales Order terkait.`);
      }
      await inventoryService.consumeReserved({
        itemId: soItem.itemId,
        binId: alloc.binId,
        qty: alloc.qty,
        batchNo: alloc.batchNo ?? null,
        vinNo: alloc.vinNo ?? null,
        referenceType: 'DELIVERY_ORDER',
        referenceId: deliveryOrder.doNumber,
        userId: req.user!.id,
        outboundUnitStatus: ItemUnitStatus.SOLD,
        notes: `Pengiriman DO ${deliveryOrder.doNumber}`,
      });
    }

    const updated = await prisma.$transaction(async (tx) => {
      for (const alloc of body.allocations) {
        await tx.soItem.update({
          where: { id: alloc.soItemId },
          data: {
            qtyReserved: { decrement: new Prisma.Decimal(alloc.qty) },
            qtyPicked: { increment: new Prisma.Decimal(alloc.qty) },
          },
        });
      }

      await tx.salesOrder.update({
        where: { id: deliveryOrder.soId },
        data: { status: SalesOrderStatus.SHIPPED },
      });

      return tx.deliveryOrder.update({
        where: { id },
        data: { status: DeliveryOrderStatus.DISPATCHED },
        include: DO_INCLUDE,
      });
    });

    sendSuccess(res, updated, { message: 'Delivery Order berhasil diberangkatkan (DISPATCHED).' });
  } catch (error) {
    next(error);
  }
}

export async function deliverDeliveryOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const existing = await prisma.deliveryOrder.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'Delivery Order tidak ditemukan.');
    }
    if (existing.status !== DeliveryOrderStatus.DISPATCHED) {
      throw new AppError(409, 'Hanya Delivery Order berstatus DISPATCHED yang dapat ditandai DELIVERED.');
    }

    const updated = await prisma.deliveryOrder.update({
      where: { id },
      data: { status: DeliveryOrderStatus.DELIVERED },
      include: DO_INCLUDE,
    });

    sendSuccess(res, updated, { message: 'Delivery Order telah diterima pelanggan (DELIVERED).' });
  } catch (error) {
    next(error);
  }
}

export async function releaseExpiredReservations(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const now = new Date();
    const expiredOrders = await prisma.salesOrder.findMany({
      where: {
        status: SalesOrderStatus.RESERVED,
        reservationExpiresAt: { not: null, lt: now },
      },
      include: { items: true },
    });

    const releasedOrderNumbers: string[] = [];

    for (const so of expiredOrders) {
      const ledgerBins = await prisma.stockLedger.findMany({
        where: {
          referenceType: 'SALES_ORDER',
          referenceId: so.soNumber,
          movementType: 'RESERVE',
        },
        select: { binId: true, itemId: true, batchNo: true, vinNo: true },
      });
      const preferredKeys = new Set(
        ledgerBins.map((l) => `${l.itemId}|${l.binId}|${l.batchNo}|${l.vinNo}`),
      );

      for (const soItem of so.items) {
        let remaining = Number(soItem.qtyReserved);
        if (remaining <= 0) continue;

        const reservedRows = await prisma.stockBalance.findMany({
          where: { itemId: soItem.itemId, qtyReserved: { gt: 0 } },
          orderBy: { updatedAt: 'desc' },
        });
        reservedRows.sort((a, b) => {
          const aPref = preferredKeys.has(`${a.itemId}|${a.binId}|${a.batchNo}|${a.vinNo}`) ? 0 : 1;
          const bPref = preferredKeys.has(`${b.itemId}|${b.binId}|${b.batchNo}|${b.vinNo}`) ? 0 : 1;
          return aPref - bPref;
        });

        for (const row of reservedRows) {
          if (remaining <= 0) break;
          const canRelease = Math.min(remaining, Number(row.qtyReserved));
          if (canRelease > 0) {
            await inventoryService.releaseReservation({
              itemId: soItem.itemId,
              binId: row.binId,
              qty: canRelease,
              batchNo: row.batchNo || null,
              vinNo: row.vinNo || null,
              referenceType: 'RESERVATION_EXPIRED',
              referenceId: so.soNumber,
              userId: req.user!.id,
              notes: `Rilis otomatis reservasi kedaluwarsa SO ${so.soNumber}`,
            });
            remaining -= canRelease;
          }
        }
      }

      await prisma.$transaction(async (tx) => {
        await tx.soItem.updateMany({
          where: { soId: so.id },
          data: { qtyReserved: new Prisma.Decimal(0) },
        });
        await tx.salesOrder.update({
          where: { id: so.id },
          data: { status: SalesOrderStatus.OPEN, reservationExpiresAt: null },
        });
      });

      releasedOrderNumbers.push(so.soNumber);
    }

    sendSuccess(
      res,
      { releasedCount: releasedOrderNumbers.length, soNumbers: releasedOrderNumbers },
      {
        message:
          releasedOrderNumbers.length > 0
            ? `${releasedOrderNumbers.length} reservasi kedaluwarsa dilepas.`
            : 'Tidak ada reservasi yang kedaluwarsa.',
      },
    );
  } catch (error) {
    next(error);
  }
}
