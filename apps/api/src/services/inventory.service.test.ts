import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { ItemType, Prisma, TrackingMode, WarehouseType } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { InventoryError, InventoryService } from './inventory.service';

describe('InventoryService invariants (mocked Prisma transaction)', () => {
  const originalTransaction = prisma.$transaction;

  afterEach(() => {
    (prisma as unknown as { $transaction: typeof originalTransaction }).$transaction =
      originalTransaction;
  });

  function setupMockTx(opts: {
    trackingMode?: TrackingMode;
    itemType?: ItemType;
    avgCost?: number;
    binFrozen?: boolean;
    warehouseType?: WarehouseType;
    balanceOnHand?: number;
    balanceReserved?: number;
  }) {
    const ledgerCalls: unknown[] = [];
    const itemUpdates: unknown[] = [];
    const batchUpserts: unknown[] = [];

    const tx = {
      item: {
        findUnique: async () => ({
          id: 'item-1',
          sku: 'SKU-01',
          itemType: opts.itemType ?? ItemType.SPAREPART,
          trackingMode: opts.trackingMode ?? TrackingMode.NONE,
          avgCost: new Prisma.Decimal(opts.avgCost ?? 100),
          isActive: true,
        }),
        update: async (args: unknown) => {
          itemUpdates.push(args);
          return {};
        },
      },
      warehouseBin: {
        findUnique: async ({ where }: { where: { id: string } }) => ({
          id: where.id,
          code: `BIN-${where.id}`,
          isFrozen: opts.binFrozen ?? false,
          isActive: true,
          warehouse: {
            id: 'wh-1',
            code: 'WH-01',
            warehouseType: opts.warehouseType ?? WarehouseType.MAIN,
          },
        }),
      },
      $queryRaw: async () => [
        {
          id: 'bal-1',
          item_id: 'item-1',
          bin_id: 'bin-1',
          batch_no: opts.trackingMode === TrackingMode.BATCH ? 'LOT-1' : '',
          vin_no: '',
          qty_on_hand: new Prisma.Decimal(opts.balanceOnHand ?? 10),
          qty_reserved: new Prisma.Decimal(opts.balanceReserved ?? 0),
        },
      ],
      $executeRaw: async () => 1,
      stockBalance: {
        aggregate: async () => ({
          _sum: { qtyOnHand: new Prisma.Decimal(opts.balanceOnHand ?? 10) },
        }),
        update: async () => ({}),
      },
      stockLedger: {
        create: async (args: unknown) => {
          ledgerCalls.push(args);
          return {};
        },
      },
      itemBatch: {
        upsert: async (args: unknown) => {
          batchUpserts.push(args);
          return {};
        },
      },
    };

    (prisma as unknown as { $transaction: (fn: (t: unknown) => Promise<unknown>) => Promise<unknown> }).$transaction =
      async (fn) => fn(tx);
    return { ledgerCalls, itemUpdates, batchUpserts };
  }

  it('prevents negative stock on OUT movement', async () => {
    setupMockTx({ balanceOnHand: 5, balanceReserved: 0 });
    const svc = new InventoryService();
    await assert.rejects(
      () =>
        svc.recordMovement({
          itemId: 'item-1',
          binId: 'bin-1',
          direction: 'OUT',
          qty: 6,
          referenceType: 'DO',
          referenceId: 'DO-1',
          userId: 'u-1',
        }),
      (err: unknown) => err instanceof InventoryError && err.code === 'INSUFFICIENT_STOCK',
    );
  });

  it('rejects frozen bin movement when allowFrozenBin is false', async () => {
    setupMockTx({ binFrozen: true });
    const svc = new InventoryService();
    await assert.rejects(
      () =>
        svc.recordMovement({
          itemId: 'item-1',
          binId: 'bin-1',
          direction: 'IN',
          qty: 2,
          referenceType: 'GRN',
          referenceId: 'GRN-1',
          userId: 'u-1',
        }),
      (err: unknown) => err instanceof InventoryError && err.code === 'BIN_FROZEN',
    );
  });

  it('rejects quarantine bin on reserveStock', async () => {
    setupMockTx({ warehouseType: WarehouseType.QUARANTINE });
    const svc = new InventoryService();
    await assert.rejects(
      () =>
        svc.reserveStock({
          itemId: 'item-1',
          binId: 'bin-1',
          qty: 1,
          referenceType: 'SO',
          referenceId: 'SO-1',
          userId: 'u-1',
        }),
      (err: unknown) => err instanceof InventoryError && err.code === 'BIN_QUARANTINE',
    );
  });

  it('updates moving average cost and upserts ItemBatch on BATCH IN with unitCost', async () => {
    const { itemUpdates, batchUpserts, ledgerCalls } = setupMockTx({
      trackingMode: TrackingMode.BATCH,
      balanceOnHand: 10,
      avgCost: 100,
    });
    const svc = new InventoryService();
    const res = await svc.recordMovement({
      itemId: 'item-1',
      binId: 'bin-1',
      direction: 'IN',
      qty: 10,
      batchNo: 'LOT-1',
      expiryDate: new Date('2027-06-01'),
      unitCost: 200,
      referenceType: 'GRN',
      referenceId: 'GRN-99',
      userId: 'u-1',
    });

    assert.equal(Number(res.qtyOnHand), 20);
    assert.equal(itemUpdates.length, 1);
    assert.equal(batchUpserts.length, 1);
    assert.equal(ledgerCalls.length, 1);
    const updatedAvg = (itemUpdates[0] as { data: { avgCost: Prisma.Decimal } }).data.avgCost;
    assert.equal(Number(updatedAvg), 150);
  });

  it('rejects same-bin transfer', async () => {
    const svc = new InventoryService();
    await assert.rejects(
      () =>
        svc.transferStock({
          itemId: 'item-1',
          fromBinId: 'bin-1',
          toBinId: 'bin-1',
          qty: 1,
          referenceType: 'TRF',
          referenceId: 'TRF-1',
          userId: 'u-1',
        }),
      (err: unknown) => err instanceof InventoryError && err.code === 'SAME_BIN_TRANSFER',
    );
  });
});
