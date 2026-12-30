import crypto from 'node:crypto';
import { NextFunction, Request, Response } from 'express';
import { DocumentReferenceType, Prisma } from '@prisma/client';
import {
  CreateItemInput,
  ItemCompatibilityInput,
  ItemQuery,
  SaveItemUomConversionsInput,
  UpdateItemInput,
} from '@wms/shared';
import { getItemPricesBatch, upsertItemPrice } from '../lib/barrack-settings';
import { prisma } from '../lib/prisma';
import { AppError } from '../middlewares/error.middleware';
import { buildPaginationMeta, sendSuccess } from '../utils/response';

const ITEM_INCLUDE = {
  category: { select: { id: true, code: true, name: true } },
  uom: { select: { id: true, code: true, name: true } },
} satisfies Prisma.ItemInclude;

let itemCompatTableReady = false;

async function ensureItemCompatibilitiesTable(): Promise<void> {
  if (itemCompatTableReady) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS item_compatibilities (
      id CHAR(36) NOT NULL PRIMARY KEY,
      parent_item_id CHAR(36) NOT NULL,
      child_item_id CHAR(36) NOT NULL,
      qty_per_unit DECIMAL(18, 4) NULL,
      position_notes VARCHAR(160) NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      UNIQUE KEY uq_item_compat_pair (parent_item_id, child_item_id),
      INDEX idx_item_compat_parent (parent_item_id),
      INDEX idx_item_compat_child (child_item_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  itemCompatTableReady = true;
}

interface RawCompatRow {
  id: string;
  parent_item_id: string;
  child_item_id: string;
  qty_per_unit: Prisma.Decimal | string | number | null;
  position_notes: string | null;
}

async function syncItemCompatibilities(
  childItemId: string,
  entries: ItemCompatibilityInput[],
): Promise<void> {
  await ensureItemCompatibilitiesTable();

  // Deduplicate by parentItemId and disallow self-reference
  const deduped = new Map<string, ItemCompatibilityInput>();
  for (const entry of entries) {
    if (entry.parentItemId === childItemId) continue;
    deduped.set(entry.parentItemId, entry);
  }

  await prisma.$executeRaw`
    DELETE FROM item_compatibilities WHERE child_item_id = ${childItemId}
  `;

  for (const entry of deduped.values()) {
    const rowId = crypto.randomUUID();
    const qtyVal = entry.qtyPerUnit !== undefined && entry.qtyPerUnit !== null ? Number(entry.qtyPerUnit) : null;
    const notesVal = entry.positionNotes?.trim() || null;
    await prisma.$executeRaw`
      INSERT INTO item_compatibilities (id, parent_item_id, child_item_id, qty_per_unit, position_notes, created_at)
      VALUES (${rowId}, ${entry.parentItemId}, ${childItemId}, ${qtyVal}, ${notesVal}, NOW(3))
    `;
  }
}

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
    const {
      page,
      limit,
      search,
      sortBy,
      sortOrder,
      categoryId,
      parentItemId,
      itemType,
      trackingMode,
      movementClass,
      isActive,
    } = req.query as unknown as ItemQuery;
    const skip = (page - 1) * limit;

    await ensureItemCompatibilitiesTable();

    let compatibleChildIds: string[] | null = null;
    if (parentItemId) {
      const compatRows = await prisma.$queryRaw<Array<{ child_item_id: string }>>`
        SELECT child_item_id FROM item_compatibilities WHERE parent_item_id = ${parentItemId}
      `;
      compatibleChildIds = compatRows.map((r) => r.child_item_id);
    }

    const where: Prisma.ItemWhereInput = {
      ...(categoryId ? { categoryId } : {}),
      ...(compatibleChildIds !== null ? { id: { in: compatibleChildIds } } : {}),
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

    // Attach parentUnits & childPartsCount to each returned item in 1 batch query
    const itemIds = items.map((it) => it.id);
    const parentMap = new Map<
      string,
      Array<{
        id: string;
        parentItemId: string;
        sku: string;
        name: string;
        itemType: string;
        qtyPerUnit: number | null;
        positionNotes: string | null;
      }>
    >();
    const childCountMap = new Map<string, number>();

    if (itemIds.length > 0) {
      const [asChildRows, asParentCounts] = await Promise.all([
        prisma.$queryRaw<RawCompatRow[]>`
          SELECT id, parent_item_id, child_item_id, qty_per_unit, position_notes
          FROM item_compatibilities
          WHERE child_item_id IN (${Prisma.join(itemIds)})
        `,
        prisma.$queryRaw<Array<{ parent_item_id: string; cnt: bigint | number }>>`
          SELECT parent_item_id, COUNT(*) AS cnt
          FROM item_compatibilities
          WHERE parent_item_id IN (${Prisma.join(itemIds)})
          GROUP BY parent_item_id
        `,
      ]);

      for (const row of asParentCounts) {
        childCountMap.set(row.parent_item_id, Number(row.cnt));
      }

      if (asChildRows.length > 0) {
        const parentIds = Array.from(new Set(asChildRows.map((r) => r.parent_item_id)));
        const parentItems = await prisma.item.findMany({
          where: { id: { in: parentIds } },
          select: { id: true, sku: true, name: true, itemType: true },
        });
        const parentById = new Map(parentItems.map((p) => [p.id, p]));

        for (const r of asChildRows) {
          const parent = parentById.get(r.parent_item_id);
          if (!parent) continue;
          const list = parentMap.get(r.child_item_id) ?? [];
          list.push({
            id: r.id,
            parentItemId: parent.id,
            sku: parent.sku,
            name: parent.name,
            itemType: parent.itemType,
            qtyPerUnit: r.qty_per_unit !== null ? Number(r.qty_per_unit) : null,
            positionNotes: r.position_notes,
          });
          parentMap.set(r.child_item_id, list);
        }
      }
    }

    const hidePriceForBarrack =
      req.user?.role.code === 'BARRACK_PIC' && !req.user.barrackShowPrice;
    const priceMap = hidePriceForBarrack ? new Map<string, number>() : await getItemPricesBatch(itemIds);

    const enriched = items.map((it) => ({
      ...it,
      defaultPrice:
        it.itemType === 'CBU_UNIT' || hidePriceForBarrack
          ? null
          : (priceMap.get(it.id) ?? 0),
      parentUnits: parentMap.get(it.id) ?? [],
      childPartsCount: childCountMap.get(it.id) ?? 0,
    }));

    sendSuccess(res, enriched, { meta: buildPaginationMeta(page, limit, total) });
  } catch (error) {
    next(error);
  }
}

export async function getItemById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    await ensureItemCompatibilitiesTable();

    const [item, attachments, parentCompatRows, childCompatRows] = await Promise.all([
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
      prisma.$queryRaw<RawCompatRow[]>`
        SELECT id, parent_item_id, child_item_id, qty_per_unit, position_notes
        FROM item_compatibilities
        WHERE child_item_id = ${id}
        ORDER BY created_at ASC
      `,
      prisma.$queryRaw<RawCompatRow[]>`
        SELECT id, parent_item_id, child_item_id, qty_per_unit, position_notes
        FROM item_compatibilities
        WHERE parent_item_id = ${id}
        ORDER BY created_at ASC
      `,
    ]);

    if (!item) {
      throw new AppError(404, 'Item tidak ditemukan.');
    }

    const [parentRecords, childRecords] = await Promise.all([
      parentCompatRows.length > 0
        ? prisma.item.findMany({
            where: { id: { in: parentCompatRows.map((r) => r.parent_item_id) } },
            select: { id: true, sku: true, name: true, itemType: true },
          })
        : Promise.resolve([]),
      childCompatRows.length > 0
        ? prisma.item.findMany({
            where: { id: { in: childCompatRows.map((r) => r.child_item_id) } },
            select: {
              id: true,
              sku: true,
              name: true,
              itemType: true,
              minStock: true,
              uom: { select: { code: true } },
              stockBalances: { select: { qtyOnHand: true, qtyReserved: true } },
            },
          })
        : Promise.resolve([]),
    ]);

    const parentRecordMap = new Map(parentRecords.map((p) => [p.id, p]));
    const childRecordMap = new Map(childRecords.map((c) => [c.id, c]));

    const parentUnits = parentCompatRows
      .map((r) => {
        const p = parentRecordMap.get(r.parent_item_id);
        if (!p) return null;
        return {
          id: r.id,
          parentItemId: p.id,
          sku: p.sku,
          name: p.name,
          itemType: p.itemType,
          qtyPerUnit: r.qty_per_unit !== null ? Number(r.qty_per_unit) : null,
          positionNotes: r.position_notes,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const childParts = childCompatRows
      .map((r) => {
        const c = childRecordMap.get(r.child_item_id);
        if (!c) return null;
        const totalOnHand = c.stockBalances.reduce((s, b) => s + Number(b.qtyOnHand), 0);
        const totalReserved = c.stockBalances.reduce((s, b) => s + Number(b.qtyReserved), 0);
        return {
          id: r.id,
          childItemId: c.id,
          sku: c.sku,
          name: c.name,
          itemType: c.itemType,
          uomCode: c.uom.code,
          qtyPerUnit: r.qty_per_unit !== null ? Number(r.qty_per_unit) : null,
          positionNotes: r.position_notes,
          totalOnHand,
          available: Math.max(0, totalOnHand - totalReserved),
          minStock: Number(c.minStock),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const hidePriceForBarrack =
      req.user?.role.code === 'BARRACK_PIC' && !req.user.barrackShowPrice;
    const priceMap =
      item.itemType === 'CBU_UNIT' || hidePriceForBarrack
        ? new Map<string, number>()
        : await getItemPricesBatch([id]);

    sendSuccess(res, {
      ...item,
      defaultPrice:
        item.itemType === 'CBU_UNIT' || hidePriceForBarrack ? null : (priceMap.get(id) ?? 0),
      attachments,
      parentUnits,
      childParts,
    });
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
        maxStock: body.maxStock ?? 0,
        reorderQty: body.reorderQty ?? 0,
        pickStrategy: body.pickStrategy ?? 'FEFO',
        preferredZone: body.preferredZone ?? null,
        weightKg: body.weightKg ?? null,
        lengthCm: body.lengthCm ?? null,
        widthCm: body.widthCm ?? null,
        heightCm: body.heightCm ?? null,
        isActive: body.isActive ?? true,
      },
      include: ITEM_INCLUDE,
    });

    if (body.compatibilities && body.compatibilities.length > 0) {
      await syncItemCompatibilities(item.id, body.compatibilities);
    }

    if (item.itemType !== 'CBU_UNIT' && body.defaultPrice !== undefined) {
      await upsertItemPrice(item.id, body.defaultPrice);
    }

    sendSuccess(
      res,
      {
        ...item,
        defaultPrice: item.itemType === 'CBU_UNIT' ? null : (body.defaultPrice ?? 0),
      },
      { statusCode: 201, message: 'Item berhasil dibuat.' },
    );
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
        ...(body.maxStock !== undefined ? { maxStock: body.maxStock } : {}),
        ...(body.reorderQty !== undefined ? { reorderQty: body.reorderQty } : {}),
        ...(body.pickStrategy !== undefined ? { pickStrategy: body.pickStrategy } : {}),
        ...(body.preferredZone !== undefined ? { preferredZone: body.preferredZone } : {}),
        ...(body.weightKg !== undefined ? { weightKg: body.weightKg } : {}),
        ...(body.lengthCm !== undefined ? { lengthCm: body.lengthCm } : {}),
        ...(body.widthCm !== undefined ? { widthCm: body.widthCm } : {}),
        ...(body.heightCm !== undefined ? { heightCm: body.heightCm } : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      },
      include: ITEM_INCLUDE,
    });

    if (body.compatibilities !== undefined) {
      await syncItemCompatibilities(id, body.compatibilities);
    }

    if (item.itemType === 'CBU_UNIT') {
      await upsertItemPrice(id, null);
    } else if (body.defaultPrice !== undefined) {
      await upsertItemPrice(id, body.defaultPrice);
    }

    const updatedPriceMap = item.itemType === 'CBU_UNIT' ? new Map<string, number>() : await getItemPricesBatch([id]);

    sendSuccess(
      res,
      {
        ...item,
        defaultPrice: item.itemType === 'CBU_UNIT' ? null : (updatedPriceMap.get(id) ?? 0),
      },
      { message: 'Item berhasil diperbarui.' },
    );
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

export async function listItemUomConversions(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const item = await prisma.item.findUnique({
      where: { id },
      select: { id: true, sku: true, name: true, uom: { select: { id: true, code: true, name: true } } },
    });
    if (!item) throw new AppError(404, 'Item tidak ditemukan.');

    const conversions = await prisma.itemUomConversion.findMany({
      where: { itemId: id },
      include: { uom: { select: { id: true, code: true, name: true } } },
      orderBy: { factorToBase: 'asc' },
    });

    sendSuccess(res, { baseUom: item.uom, conversions });
  } catch (error) {
    next(error);
  }
}

export async function saveItemUomConversions(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const body = req.body as SaveItemUomConversionsInput;

    const item = await prisma.item.findUnique({ where: { id }, select: { id: true, uomId: true } });
    if (!item) throw new AppError(404, 'Item tidak ditemukan.');

    const filtered = body.conversions.filter((c) => c.uomId !== item.uomId);

    const saved = await prisma.$transaction(async (tx) => {
      await tx.itemUomConversion.deleteMany({ where: { itemId: id } });
      if (filtered.length > 0) {
        await tx.itemUomConversion.createMany({
          data: filtered.map((c) => ({
            itemId: id,
            uomId: c.uomId,
            factorToBase: new Prisma.Decimal(c.factorToBase),
            barcode: c.barcode?.trim() || null,
            isDefaultPurchase: c.isDefaultPurchase ?? false,
            isDefaultSales: c.isDefaultSales ?? false,
          })),
        });
      }
      return tx.itemUomConversion.findMany({
        where: { itemId: id },
        include: { uom: { select: { id: true, code: true, name: true } } },
        orderBy: { factorToBase: 'asc' },
      });
    });

    sendSuccess(res, saved, { message: 'Konversi satuan disimpan.' });
  } catch (error) {
    next(error);
  }
}
