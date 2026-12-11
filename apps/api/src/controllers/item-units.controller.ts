import { NextFunction, Request, Response } from 'express';
import { ItemUnitStatus, Prisma, TrackingMode } from '@prisma/client';
import { CreateItemUnitInput, ItemUnitQuery, UpdateItemUnitInput } from '@wms/shared';
import { prisma } from '../lib/prisma';
import { AppError } from '../middlewares/error.middleware';
import { buildPaginationMeta, sendSuccess } from '../utils/response';

const UNIT_INCLUDE = {
  item: { select: { id: true, sku: true, name: true, itemType: true, trackingMode: true } },
  currentBin: {
    select: {
      id: true,
      code: true,
      warehouse: { select: { id: true, code: true, name: true } },
    },
  },
  customer: { select: { id: true, code: true, name: true } },
  _count: { select: { workOrders: true } },
} satisfies Prisma.ItemUnitInclude;

export async function listItemUnits(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { page, limit, search, sortBy, sortOrder, itemId, currentStatus, customerId } =
      req.query as unknown as ItemUnitQuery;
    const skip = (page - 1) * limit;

    const where: Prisma.ItemUnitWhereInput = {
      ...(itemId ? { itemId } : {}),
      ...(currentStatus ? { currentStatus } : {}),
      ...(customerId ? { customerId } : {}),
      ...(search
        ? {
            OR: [
              { vinNo: { contains: search } },
              { engineNo: { contains: search } },
              { color: { contains: search } },
              { item: { sku: { contains: search } } },
              { item: { name: { contains: search } } },
            ],
          }
        : {}),
    };

    const allowedSortFields = new Set(['vinNo', 'currentStatus', 'productionYear', 'createdAt']);
    const orderField = sortBy && allowedSortFields.has(sortBy) ? sortBy : 'createdAt';

    const [items, total] = await Promise.all([
      prisma.itemUnit.findMany({
        where,
        include: UNIT_INCLUDE,
        skip,
        take: limit,
        orderBy: { [orderField]: sortOrder },
      }),
      prisma.itemUnit.count({ where }),
    ]);

    sendSuccess(res, items, { meta: buildPaginationMeta(page, limit, total) });
  } catch (error) {
    next(error);
  }
}

export async function getItemUnitById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const unit = await prisma.itemUnit.findUnique({
      where: { id },
      include: {
        ...UNIT_INCLUDE,
        workOrders: {
          orderBy: { createdAt: 'desc' },
          include: {
            customer: { select: { id: true, code: true, name: true } },
            mechanic: { select: { id: true, fullName: true } },
            items: {
              include: {
                item: { select: { sku: true, name: true, itemType: true } },
              },
            },
          },
        },
      },
    });

    if (!unit) {
      throw new AppError(404, 'Unit VIN tidak ditemukan.');
    }

    sendSuccess(res, unit);
  } catch (error) {
    next(error);
  }
}

export async function createItemUnit(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body as CreateItemUnitInput;

    const item = await prisma.item.findUnique({
      where: { id: body.itemId },
      select: { id: true, trackingMode: true, sku: true },
    });
    if (!item) {
      throw new AppError(404, 'Item tidak ditemukan.');
    }
    if (item.trackingMode !== TrackingMode.SERIAL_VIN) {
      throw new AppError(400, `Item ${item.sku} tidak menggunakan mode pelacakan SERIAL_VIN.`);
    }

    const unit = await prisma.itemUnit.create({
      data: {
        itemId: body.itemId,
        vinNo: body.vinNo,
        engineNo: body.engineNo ?? null,
        color: body.color ?? null,
        productionYear: body.productionYear ?? null,
        customerId: body.customerId ?? null,
        currentStatus: ItemUnitStatus.IN_TRANSIT,
      },
      include: UNIT_INCLUDE,
    });

    sendSuccess(res, unit, { statusCode: 201, message: 'Unit CBU (VIN) berhasil didaftarkan.' });
  } catch (error) {
    next(error);
  }
}

export async function updateItemUnit(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const body = req.body as UpdateItemUnitInput;

    const unit = await prisma.itemUnit.update({
      where: { id },
      data: {
        ...(body.engineNo !== undefined ? { engineNo: body.engineNo } : {}),
        ...(body.color !== undefined ? { color: body.color } : {}),
        ...(body.productionYear !== undefined ? { productionYear: body.productionYear } : {}),
        ...(body.customerId !== undefined
          ? body.customerId
            ? { customer: { connect: { id: body.customerId } } }
            : { customer: { disconnect: true } }
          : {}),
      },
      include: UNIT_INCLUDE,
    });

    sendSuccess(res, unit, { message: 'Data unit VIN berhasil diperbarui.' });
  } catch (error) {
    next(error);
  }
}
