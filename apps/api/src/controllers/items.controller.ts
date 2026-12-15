import { NextFunction, Request, Response } from 'express';
import { DocumentReferenceType, Prisma } from '@prisma/client';
import { CreateItemInput, ItemQuery, UpdateItemInput } from '@wms/shared';
import { prisma } from '../lib/prisma';
import { AppError } from '../middlewares/error.middleware';
import { buildPaginationMeta, sendSuccess } from '../utils/response';

const ITEM_INCLUDE = {
  category: { select: { id: true, code: true, name: true } },
  uom: { select: { id: true, code: true, name: true } },
} satisfies Prisma.ItemInclude;

function generateInternalEan13(): string {
  // Prefix 899 (Indonesia internal) + 9 digits from timestamp/random + EAN-13 check digit
  const timePart = String(Date.now()).slice(-6);
  const randPart = String(Math.floor(100 + Math.random() * 900));
  const base12 = `899${timePart}${randPart}`;
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const digit = Number(base12[i]);
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  const checkDigit = (10 - (sum % 10)) % 10;
  return `${base12}${checkDigit}`;
}

async function generateUniqueBarcode(): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const candidate = generateInternalEan13();
    const existing = await prisma.item.findUnique({
      where: { barcode: candidate },
      select: { id: true },
    });
    if (!existing) {
      return candidate;
    }
  }
  return generateInternalEan13();
}

export async function listItems(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { page, limit, search, sortBy, sortOrder, categoryId, itemType, trackingMode, movementClass, isActive } =
      req.query as unknown as ItemQuery;
    const skip = (page - 1) * limit;

    const where: Prisma.ItemWhereInput = {
      ...(categoryId ? { categoryId } : {}),
      ...(itemType ? { itemType } : {}),
      ...(trackingMode ? { trackingMode } : {}),
      ...(movementClass ? { movementClass } : {}),
      ...(isActive !== undefined ? { isActive } : {}),
      ...(search
        ? {
            OR: [
              { sku: { contains: search } },
              { barcode: { contains: search } },
              { name: { contains: search } },
            ],
          }
        : {}),
    };

    const allowedSortFields = new Set(['sku', 'name', 'itemType', 'trackingMode', 'movementClass', 'createdAt', 'isActive']);
    const orderField = sortBy && allowedSortFields.has(sortBy) ? sortBy : 'createdAt';

    const [items, total] = await Promise.all([
      prisma.item.findMany({
        where,
        include: ITEM_INCLUDE,
        skip,
        take: limit,
        orderBy: { [orderField]: sortOrder },
      }),
      prisma.item.count({ where }),
    ]);

    sendSuccess(res, items, { meta: buildPaginationMeta(page, limit, total) });
  } catch (error) {
    next(error);
  }
}

export async function getItemById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const [item, attachments] = await Promise.all([
      prisma.item.findUnique({
        where: { id },
        include: {
          ...ITEM_INCLUDE,
          stockBalances: {
            include: {
              bin: {
                select: {
                  id: true,
                  code: true,
                  name: true,
                  isFrozen: true,
                  warehouse: { select: { id: true, code: true, name: true, warehouseType: true } },
                },
              },
            },
            orderBy: { updatedAt: 'desc' },
          },
          stockLedgers: {
            include: {
              bin: { select: { id: true, code: true, warehouse: { select: { code: true } } } },
            },
            orderBy: { createdAt: 'desc' },
            take: 15,
          },
          itemUnits: {
            include: {
              currentBin: { select: { id: true, code: true } },
              customer: { select: { id: true, code: true, name: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: 50,
          },
        },
      }),
      prisma.documentAttachment.findMany({
        where: { referenceType: DocumentReferenceType.ITEM, referenceId: id },
        select: {
          id: true,
          referenceType: true,
          referenceId: true,
          docCategory: true,
          originalName: true,
          mimeType: true,
          fileSize: true,
          createdAt: true,
          uploader: { select: { id: true, username: true, fullName: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    if (!item) {
      throw new AppError(404, 'Item tidak ditemukan.');
    }
    sendSuccess(res, { ...item, attachments });
  } catch (error) {
    next(error);
  }
}

export async function createItem(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body as CreateItemInput;
    const trimmedBarcode = body.barcode?.trim() || null;
    const resolvedBarcode =
      trimmedBarcode ?? (body.itemType === 'SERVICE_LTS' ? null : await generateUniqueBarcode());

    const item = await prisma.item.create({
      data: {
        sku: body.sku,
        barcode: resolvedBarcode,
        name: body.name,
        description: body.description ?? null,
        specifications:
          body.specifications && body.specifications.length > 0
            ? (body.specifications as unknown as Prisma.InputJsonValue)
            : Prisma.JsonNull,
        categoryId: body.categoryId,
        uomId: body.uomId,
        itemType: body.itemType,
        trackingMode: body.trackingMode ?? 'NONE',
        movementClass: body.movementClass ?? 'AUTO',
        minStock: body.minStock ?? 0,
        isActive: body.isActive ?? true,
      },
      include: ITEM_INCLUDE,
    });
    sendSuccess(res, item, { statusCode: 201, message: 'Item berhasil dibuat.' });
  } catch (error) {
    next(error);
  }
}

export async function updateItem(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const body = req.body as UpdateItemInput;

    if (body.trackingMode !== undefined) {
      const existing = await prisma.item.findUnique({
        where: { id },
        select: { id: true, trackingMode: true },
      });

      if (!existing) {
        throw new AppError(404, 'Item tidak ditemukan.');
      }

      if (body.trackingMode !== existing.trackingMode) {
        const [balanceCount, ledgerCount] = await Promise.all([
          prisma.stockBalance.count({ where: { itemId: id } }),
          prisma.stockLedger.count({ where: { itemId: id } }),
        ]);

        if (balanceCount > 0 || ledgerCount > 0) {
          throw new AppError(
            409,
            'Mode pelacakan (trackingMode) tidak dapat diubah karena item sudah memiliki riwayat stok.',
          );
        }
      }
    }

    const item = await prisma.item.update({
      where: { id },
      data: {
        ...(body.sku !== undefined ? { sku: body.sku } : {}),
        ...(body.barcode !== undefined ? { barcode: body.barcode } : {}),
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.specifications !== undefined
          ? {
              specifications:
                body.specifications && body.specifications.length > 0
                  ? (body.specifications as unknown as Prisma.InputJsonValue)
                  : Prisma.JsonNull,
            }
          : {}),
        ...(body.categoryId !== undefined ? { category: { connect: { id: body.categoryId } } } : {}),
        ...(body.uomId !== undefined ? { uom: { connect: { id: body.uomId } } } : {}),
        ...(body.itemType !== undefined ? { itemType: body.itemType } : {}),
        ...(body.trackingMode !== undefined ? { trackingMode: body.trackingMode } : {}),
        ...(body.movementClass !== undefined ? { movementClass: body.movementClass } : {}),
        ...(body.minStock !== undefined ? { minStock: body.minStock } : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      },
      include: ITEM_INCLUDE,
    });
    sendSuccess(res, item, { message: 'Item berhasil diperbarui.' });
  } catch (error) {
    next(error);
  }
}

export async function deactivateItem(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const item = await prisma.item.update({
      where: { id },
      data: { isActive: false },
      include: ITEM_INCLUDE,
    });
    sendSuccess(res, item, { message: 'Item berhasil dinonaktifkan.' });
  } catch (error) {
    next(error);
  }
}
