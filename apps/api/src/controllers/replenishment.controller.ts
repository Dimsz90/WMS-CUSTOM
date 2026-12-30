import { NextFunction, Request, Response } from 'express';
import { ItemType, Prisma, PurchaseStatus } from '@prisma/client';
import { CreateReplenishmentPoInput } from '@wms/shared';
import { prisma } from '../lib/prisma';
import { computeReplenishmentPlan } from '../lib/replenishment';
import { sendSuccess } from '../utils/response';

function generatePoNumber(): string {
  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `PO-${stamp}-${rand}`;
}

export async function getReplenishmentSuggestions(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const [items, openPoItems, latestPoItems] = await Promise.all([
      prisma.item.findMany({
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
          maxStock: true,
          reorderQty: true,
          avgCost: true,
          uom: { select: { code: true } },
          stockBalances: { select: { qtyOnHand: true, qtyReserved: true } },
        },
        orderBy: { sku: 'asc' },
      }),
      prisma.purchaseItem.findMany({
        where: {
          purchase: {
            status: { in: [PurchaseStatus.DRAFT, PurchaseStatus.APPROVED, PurchaseStatus.PARTIAL_RECEIVED] },
          },
        },
        select: { itemId: true, qtyOrdered: true, qtyReceived: true },
      }),
      prisma.purchaseItem.findMany({
        select: {
          itemId: true,
          unitPrice: true,
          purchase: { select: { supplierId: true, supplier: { select: { name: true } }, createdAt: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 1000,
      }),
    ]);

    const onOrderMap = new Map<string, number>();
    for (const pi of openPoItems) {
      const rem = Math.max(0, Number(pi.qtyOrdered) - Number(pi.qtyReceived));
      onOrderMap.set(pi.itemId, (onOrderMap.get(pi.itemId) ?? 0) + rem);
    }

    const lastSupplierMap = new Map<string, { id: string; name: string; unitPrice: number }>();
    for (const pi of latestPoItems) {
      if (!lastSupplierMap.has(pi.itemId)) {
        lastSupplierMap.set(pi.itemId, {
          id: pi.purchase.supplierId,
          name: pi.purchase.supplier.name,
          unitPrice: Number(pi.unitPrice),
        });
      }
    }

    const plan = computeReplenishmentPlan(
      items.map((it) => {
        const onHand = it.stockBalances.reduce((s, b) => s + Number(b.qtyOnHand), 0);
        const reserved = it.stockBalances.reduce((s, b) => s + Number(b.qtyReserved), 0);
        const lastSup = lastSupplierMap.get(it.id);
        const avgCost = Number(it.avgCost) > 0 ? Number(it.avgCost) : (lastSup?.unitPrice ?? 0);
        return {
          itemId: it.id,
          sku: it.sku,
          name: it.name,
          uomCode: it.uom.code,
          minStock: Number(it.minStock),
          maxStock: Number(it.maxStock),
          reorderQty: Number(it.reorderQty),
          onHand,
          reserved,
          onOrder: onOrderMap.get(it.id) ?? 0,
          avgCost,
          preferredSupplierId: lastSup?.id ?? null,
          preferredSupplierName: lastSup?.name ?? null,
        };
      }),
    );

    sendSuccess(res, plan);
  } catch (error) {
    next(error);
  }
}

export async function createReplenishmentPos(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const body = req.body as CreateReplenishmentPoInput;
    const bySupplier = new Map<string, CreateReplenishmentPoInput['items']>();
    for (const item of body.items) {
      const list = bySupplier.get(item.supplierId) ?? [];
      list.push(item);
      bySupplier.set(item.supplierId, list);
    }

    const createdPos = await prisma.$transaction(async (tx) => {
      const results = [];
      for (const [supplierId, lines] of bySupplier.entries()) {
        const po = await tx.purchase.create({
          data: {
            poNumber: generatePoNumber(),
            supplierId,
            poType: body.poType,
            status: PurchaseStatus.DRAFT,
            notes: body.notes ?? 'Auto-replenishment (Min/Max)',
            items: {
              create: lines.map((l) => ({
                itemId: l.itemId,
                qtyOrdered: new Prisma.Decimal(l.qtyOrdered),
                unitPrice: new Prisma.Decimal(l.unitPrice),
              })),
            },
          },
          include: {
            supplier: { select: { id: true, code: true, name: true } },
            items: { include: { item: { select: { sku: true, name: true } } } },
          },
        });
        results.push(po);
      }
      return results;
    });

    sendSuccess(res, createdPos, {
      statusCode: 201,
      message: `${createdPos.length} Draft PO berhasil dibuat.`,
    });
  } catch (error) {
    next(error);
  }
}
