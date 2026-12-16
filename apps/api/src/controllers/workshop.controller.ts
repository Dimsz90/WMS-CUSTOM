import { NextFunction, Request, Response } from 'express';
import { ItemType, ItemUnitStatus, Prisma, WorkOrderStatus } from '@prisma/client';
import {
  AddWorkOrderItemInput,
  AddWorkOrderItemsPayload,
  CreateWorkOrderInput,
  UpdateWorkOrderStatusInput,
  WorkOrderQuery,
} from '@wms/shared';
import { prisma } from '../lib/prisma';
import { AppError } from '../middlewares/error.middleware';
import { inventoryService } from '../services/inventory.service';
import { buildPaginationMeta, sendSuccess } from '../utils/response';

const WO_INCLUDE = {
  customer: { select: { id: true, code: true, name: true } },
  itemUnit: {
    select: {
      id: true,
      vinNo: true,
      engineNo: true,
      color: true,
      currentStatus: true,
      item: { select: { id: true, sku: true, name: true } },
    },
  },
  mechanic: { select: { id: true, username: true, fullName: true } },
  items: {
    include: {
      item: { select: { id: true, sku: true, name: true, itemType: true, trackingMode: true } },
      bin: { select: { id: true, code: true, name: true } },
    },
  },
} satisfies Prisma.WorkOrderInclude;

function generateWoNumber(): string {
  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `WO-${stamp}-${rand}`;
}

export async function listWorkOrderAssignees(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 25) || 25));
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const skip = (page - 1) * limit;

    const where: Prisma.UserWhereInput = {
      isActive: true,
      ...(search
        ? {
            OR: [
              { fullName: { contains: search } },
              { username: { contains: search } },
              { role: { name: { contains: search } } },
            ],
          }
        : {}),
    };

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        select: {
          id: true,
          username: true,
          fullName: true,
          role: { select: { code: true, name: true } },
        },
        skip,
        take: limit,
        orderBy: { fullName: 'asc' },
      }),
      prisma.user.count({ where }),
    ]);

    // Prioritize MECHANIC role first so mechanics appear at the top of the assignment picker
    users.sort((a, b) => {
      const aMech = a.role.code === 'MECHANIC' ? 1 : 0;
      const bMech = b.role.code === 'MECHANIC' ? 1 : 0;
      if (bMech !== aMech) return bMech - aMech;
      return a.fullName.localeCompare(b.fullName);
    });

    sendSuccess(res, users, { meta: buildPaginationMeta(page, limit, total) });
  } catch (error) {
    next(error);
  }
}

export async function listWorkOrders(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { page, limit, search, sortBy, sortOrder, customerId, mechanicId, status } =
      req.query as unknown as WorkOrderQuery;
    const skip = (page - 1) * limit;

    const where: Prisma.WorkOrderWhereInput = {
      ...(customerId ? { customerId } : {}),
      ...(mechanicId ? { mechanicId } : {}),
      ...(status ? { status } : {}),
      ...(search
        ? {
            OR: [
              { woNumber: { contains: search } },
              { customer: { name: { contains: search } } },
              { itemUnit: { vinNo: { contains: search } } },
            ],
          }
        : {}),
    };

    const allowedSortFields = new Set(['woNumber', 'status', 'createdAt']);
    const orderField = sortBy && allowedSortFields.has(sortBy) ? sortBy : 'createdAt';

    const [items, total] = await Promise.all([
      prisma.workOrder.findMany({
        where,
        include: WO_INCLUDE,
        skip,
        take: limit,
        orderBy: { [orderField]: sortOrder },
      }),
      prisma.workOrder.count({ where }),
    ]);

    sendSuccess(res, items, { meta: buildPaginationMeta(page, limit, total) });
  } catch (error) {
    next(error);
  }
}

export async function getWorkOrderById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const wo = await prisma.workOrder.findUnique({ where: { id }, include: WO_INCLUDE });
    if (!wo) {
      throw new AppError(404, 'Work Order tidak ditemukan.');
    }
    sendSuccess(res, wo);
  } catch (error) {
    next(error);
  }
}

export async function createWorkOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body as CreateWorkOrderInput;
    const wo = await prisma.workOrder.create({
      data: {
        woNumber: body.woNumber || generateWoNumber(),
        itemUnitId: body.itemUnitId ?? null,
        customerId: body.customerId,
        mechanicId: body.mechanicId ?? null,
        complaintNotes: body.complaintNotes ?? null,
        status: WorkOrderStatus.OPEN,
      },
      include: WO_INCLUDE,
    });

    sendSuccess(res, wo, { statusCode: 201, message: 'Work Order berhasil dibuat.' });
  } catch (error) {
    next(error);
  }
}

export async function addWorkOrderItem(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const body = req.body as AddWorkOrderItemsPayload;
    const isBatch = 'items' in body;
    const entries: AddWorkOrderItemInput[] = isBatch ? body.items : [body];

    const wo = await prisma.workOrder.findUnique({ where: { id } });
    if (!wo) {
      throw new AppError(404, 'Work Order tidak ditemukan.');
    }
    if (wo.status === WorkOrderStatus.COMPLETED) {
      throw new AppError(409, 'Work Order yang sudah COMPLETED tidak dapat ditambah item.');
    }

    // Pre-validate all items before mutating stock
    const uniqueItemIds = Array.from(new Set(entries.map((e) => e.itemId)));
    const dbItems = await prisma.item.findMany({
      where: { id: { in: uniqueItemIds } },
      select: { id: true, itemType: true, sku: true, name: true },
    });
    const itemMap = new Map(dbItems.map((it) => [it.id, it]));

    for (let idx = 0; idx < entries.length; idx++) {
      const entry = entries[idx];
      const item = itemMap.get(entry.itemId);
      if (!item) {
        throw new AppError(404, `Item pada baris #${idx + 1} tidak ditemukan.`);
      }
      if (item.itemType !== ItemType.SERVICE_LTS && !entry.binId) {
        throw new AppError(
          400,
          `Bin sumber wajib diisi untuk sparepart/consumable "${item.sku}" (baris #${idx + 1}).`,
        );
      }
    }

    const createdItems = [];
    for (const entry of entries) {
      const item = itemMap.get(entry.itemId)!;
      const isService = item.itemType === ItemType.SERVICE_LTS;

      if (!isService) {
        await inventoryService.recordMovement({
          itemId: entry.itemId,
          binId: entry.binId!,
          direction: 'OUT',
          qty: entry.qtyUsed,
          batchNo: entry.batchNo || null,
          referenceType: 'WORK_ORDER',
          referenceId: wo.woNumber,
          userId: req.user!.id,
          outboundUnitStatus: ItemUnitStatus.IN_SERVICE,
          notes: `Pemakaian Work Order ${wo.woNumber}`,
        });
      }

      const woItem = await prisma.woItem.create({
        data: {
          woId: id,
          itemId: entry.itemId,
          batchNo: isService ? '' : (entry.batchNo ?? ''),
          binId: isService ? null : (entry.binId ?? null),
          qtyUsed: new Prisma.Decimal(entry.qtyUsed),
          unitPrice: new Prisma.Decimal(entry.unitPrice),
        },
        include: {
          item: { select: { id: true, sku: true, name: true, itemType: true } },
          bin: { select: { id: true, code: true, name: true } },
        },
      });
      createdItems.push(woItem);
    }

    sendSuccess(res, isBatch ? createdItems : createdItems[0], {
      statusCode: 201,
      message: isBatch
        ? `${createdItems.length} sparepart/jasa berhasil ditambahkan ke Work Order.`
        : itemMap.get(entries[0].itemId)?.itemType === ItemType.SERVICE_LTS
          ? 'Jasa service (LTS) berhasil ditambahkan ke Work Order.'
          : 'Pemakaian sparepart berhasil dicatat dan stok gudang telah dipotong.',
    });
  } catch (error) {
    next(error);
  }
}

export async function updateWorkOrderStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const body = req.body as UpdateWorkOrderStatusInput;

    const existing = await prisma.workOrder.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'Work Order tidak ditemukan.');
    }

    const updated = await prisma.workOrder.update({
      where: { id },
      data: {
        status: body.status,
        ...(body.mechanicId !== undefined
          ? body.mechanicId
            ? { mechanic: { connect: { id: body.mechanicId } } }
            : { mechanic: { disconnect: true } }
          : {}),
      },
      include: WO_INCLUDE,
    });

    sendSuccess(res, updated, { message: 'Status Work Order berhasil diperbarui.' });
  } catch (error) {
    next(error);
  }
}
