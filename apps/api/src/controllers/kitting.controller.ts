import { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { AssembleKitInput, SaveBomInput } from '@wms/shared';
import { allocateStockLines } from '../lib/allocation';
import { prisma } from '../lib/prisma';
import { AppError } from '../middlewares/error.middleware';
import { inventoryService } from '../services/inventory.service';
import { sendSuccess } from '../utils/response';

function generateAssemblyNumber(): string {
  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `KIT-${stamp}-${rand}`;
}

export async function getBomByKitItem(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const kit = await prisma.item.findUnique({
      where: { id },
      select: { id: true, sku: true, name: true, avgCost: true, uom: { select: { code: true } } },
    });
    if (!kit) throw new AppError(404, 'Item kit tidak ditemukan.');

    const components = await prisma.bomComponent.findMany({
      where: { kitItemId: id },
      include: {
        componentItem: {
          select: {
            id: true,
            sku: true,
            name: true,
            avgCost: true,
            uom: { select: { code: true } },
            stockBalances: { select: { qtyOnHand: true, qtyReserved: true } },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    const rows = components.map((c) => {
      const available = c.componentItem.stockBalances.reduce(
        (s, b) => s + Math.max(0, Number(b.qtyOnHand) - Number(b.qtyReserved)),
        0,
      );
      return {
        id: c.id,
        componentItemId: c.componentItemId,
        qtyPerKit: Number(c.qtyPerKit),
        notes: c.notes,
        componentItem: {
          id: c.componentItem.id,
          sku: c.componentItem.sku,
          name: c.componentItem.name,
          uomCode: c.componentItem.uom.code,
          avgCost: Number(c.componentItem.avgCost ?? 0),
          availableQty: available,
        },
      };
    });

    const estimatedKitUnitCost = rows.reduce(
      (sum, r) => sum + r.qtyPerKit * r.componentItem.avgCost,
      0,
    );

    sendSuccess(res, {
      kit,
      components: rows,
      estimatedKitUnitCost: Math.round(estimatedKitUnitCost * 100) / 100,
    });
  } catch (error) {
    next(error);
  }
}

export async function saveBomForKitItem(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const body = req.body as SaveBomInput;

    const kit = await prisma.item.findUnique({ where: { id }, select: { id: true } });
    if (!kit) throw new AppError(404, 'Item kit tidak ditemukan.');

    for (const c of body.components) {
      if (c.componentItemId === id) {
        throw new AppError(400, 'Item kit tidak boleh menjadi komponen dirinya sendiri.');
      }
    }

    await prisma.$transaction(async (tx) => {
      await tx.bomComponent.deleteMany({ where: { kitItemId: id } });
      if (body.components.length > 0) {
        await tx.bomComponent.createMany({
          data: body.components.map((c) => ({
            kitItemId: id,
            componentItemId: c.componentItemId,
            qtyPerKit: new Prisma.Decimal(c.qtyPerKit),
            notes: c.notes ?? null,
          })),
        });
      }
    });

    sendSuccess(res, { kitItemId: id, count: body.components.length }, { message: 'BOM disimpan.' });
  } catch (error) {
    next(error);
  }
}

export async function listKitAssemblies(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const assemblies = await prisma.kitAssembly.findMany({
      include: {
        kitItem: { select: { id: true, sku: true, name: true, uom: { select: { code: true } } } },
        targetBin: { select: { id: true, code: true, warehouse: { select: { code: true, name: true } } } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    sendSuccess(res, assemblies);
  } catch (error) {
    next(error);
  }
}

export async function assembleKit(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body as AssembleKitInput;
    const components = await prisma.bomComponent.findMany({
      where: { kitItemId: body.kitItemId },
      include: {
        componentItem: { select: { id: true, sku: true, name: true, avgCost: true, pickStrategy: true } },
      },
    });

    if (components.length === 0) {
      throw new AppError(400, 'Item ini belum memiliki definisi BOM komponen.');
    }

    const assemblyNumber = generateAssemblyNumber();
    const plannedDeductions: Array<{
      itemId: string;
      binId: string;
      batchNo: string;
      vinNo: string;
      qty: number;
      unitCost: number;
    }> = [];

    for (const comp of components) {
      const needed = Number((Number(comp.qtyPerKit) * body.qtyToAssemble).toFixed(4));
      const balances = await prisma.stockBalance.findMany({
        where: {
          itemId: comp.componentItemId,
          qtyOnHand: { gt: 0 },
          ...(body.warehouseId ? { bin: { warehouseId: body.warehouseId } } : {}),
        },
        include: {
          bin: {
            select: {
              id: true,
              code: true,
              zone: true,
              pickSequence: true,
              isFrozen: true,
              isActive: true,
              warehouse: { select: { code: true, warehouseType: true } },
            },
          },
        },
      });

      const alloc = allocateStockLines(
        balances.map((b) => ({
          id: b.id,
          itemId: b.itemId,
          binId: b.binId,
          binCode: b.bin.code,
          zone: b.bin.zone,
          pickSequence: b.bin.pickSequence,
          warehouseCode: b.bin.warehouse.code,
          warehouseType: b.bin.warehouse.warehouseType,
          isFrozen: b.bin.isFrozen,
          isActive: b.bin.isActive,
          batchNo: b.batchNo,
          vinNo: b.vinNo,
          qtyOnHand: Number(b.qtyOnHand),
          qtyReserved: Number(b.qtyReserved),
          expiryDate: b.expiryDate,
          receivedAt: b.receivedAt ?? b.updatedAt,
        })),
        needed,
        comp.componentItem.pickStrategy,
      );

      if (alloc.shortageQty > 0) {
        throw new AppError(
          409,
          `Stok komponen ${comp.componentItem.sku} kurang ${alloc.shortageQty} (butuh ${needed}).`,
        );
      }

      for (const a of alloc.allocations) {
        plannedDeductions.push({
          itemId: a.itemId,
          binId: a.binId,
          batchNo: a.batchNo,
          vinNo: a.vinNo,
          qty: a.qty,
          unitCost: Number(comp.componentItem.avgCost ?? 0),
        });
      }
    }

    let totalComponentCost = 0;
    for (const d of plannedDeductions) {
      await inventoryService.recordMovement({
        itemId: d.itemId,
        binId: d.binId,
        direction: 'OUT',
        qty: d.qty,
        batchNo: d.batchNo || null,
        vinNo: d.vinNo || null,
        referenceType: 'KIT_ASSEMBLY',
        referenceId: assemblyNumber,
        userId: req.user!.id,
        notes: `Konsumsi komponen perakitan ${assemblyNumber}`,
      });
      totalComponentCost += d.qty * d.unitCost;
    }

    const kitUnitCost = Math.round((totalComponentCost / body.qtyToAssemble) * 100) / 100;

    await inventoryService.recordMovement({
      itemId: body.kitItemId,
      binId: body.targetBinId,
      direction: 'IN',
      qty: body.qtyToAssemble,
      batchNo: body.batchNo ?? null,
      expiryDate: body.expiryDate ?? null,
      unitCost: kitUnitCost,
      referenceType: 'KIT_ASSEMBLY',
      referenceId: assemblyNumber,
      userId: req.user!.id,
      notes: `Hasil perakitan kit ${assemblyNumber}`,
    });

    const record = await prisma.kitAssembly.create({
      data: {
        assemblyNumber,
        kitItemId: body.kitItemId,
        targetBinId: body.targetBinId,
        qtyAssembled: new Prisma.Decimal(body.qtyToAssemble),
        unitCost: new Prisma.Decimal(kitUnitCost),
        notes: body.notes ?? null,
        createdBy: req.user!.id,
      },
      include: {
        kitItem: { select: { id: true, sku: true, name: true } },
        targetBin: { select: { id: true, code: true, warehouse: { select: { code: true, name: true } } } },
      },
    });

    sendSuccess(res, record, {
      statusCode: 201,
      message: `Perakitan ${assemblyNumber} selesai.`,
    });
  } catch (error) {
    next(error);
  }
}
