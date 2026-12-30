import { ItemType, ItemUnitStatus, Prisma, StockMovementType, TrackingMode, WarehouseType } from '@prisma/client';
import { computeLineTotalCost, computeMovingAverageCost } from '../lib/costing';
import { prisma } from '../lib/prisma';

export type InventoryErrorCode =
  | 'ITEM_NOT_FOUND'
  | 'ITEM_INACTIVE'
  | 'SERVICE_ITEM_NOT_STOCKABLE'
  | 'BIN_NOT_FOUND'
  | 'BIN_INACTIVE'
  | 'BIN_FROZEN'
  | 'BIN_QUARANTINE'
  | 'INVALID_TRACKING_PAYLOAD'
  | 'INVALID_QTY'
  | 'INSUFFICIENT_STOCK'
  | 'INSUFFICIENT_RESERVED_STOCK'
  | 'ITEM_UNIT_NOT_FOUND'
  | 'SAME_BIN_TRANSFER';

export class InventoryError extends Error {
  public readonly code: InventoryErrorCode;

  constructor(code: InventoryErrorCode, message: string) {
    super(message);
    this.name = 'InventoryError';
    this.code = code;
  }
}

interface LockedStockBalanceRow {
  id: string;
  item_id: string;
  bin_id: string;
  batch_no: string;
  vin_no: string;
  qty_on_hand: Prisma.Decimal | string | number;
  qty_reserved: Prisma.Decimal | string | number;
}

export interface MovementInput {
  itemId: string;
  binId: string;
  direction: 'IN' | 'OUT';
  qty: number | string | Prisma.Decimal;
  batchNo?: string | null;
  expiryDate?: Date | null;
  unitCost?: number | string | Prisma.Decimal | null;
  vinNo?: string | null;
  referenceType: string;
  referenceId: string;
  userId: string;
  notes?: string;
  allowFrozenBin?: boolean;
  allowQuarantineBin?: boolean;
  /**
   * Optional override status for SERIAL_VIN outbound (e.g., IN_SERVICE for Work Order, SOLD for DO).
   */
  outboundUnitStatus?: ItemUnitStatus;
  /**
   * When true on an OUT movement, atomically consumes both qty_on_hand and qty_reserved.
   */
  consumeReserved?: boolean;
}

export interface ReserveInput {
  itemId: string;
  binId: string;
  qty: number | string | Prisma.Decimal;
  batchNo?: string | null;
  vinNo?: string | null;
  referenceType: string;
  referenceId: string;
  userId: string;
  notes?: string;
}

export interface TransferInput {
  itemId: string;
  fromBinId: string;
  toBinId: string;
  qty: number | string | Prisma.Decimal;
  batchNo?: string | null;
  vinNo?: string | null;
  referenceType: string;
  referenceId: string;
  userId: string;
  notes?: string;
}

export interface AdjustInput {
  itemId: string;
  binId: string;
  qtyDelta: number | string | Prisma.Decimal;
  batchNo?: string | null;
  vinNo?: string | null;
  referenceType: string;
  referenceId: string;
  userId: string;
  notes?: string;
  allowFrozenBin?: boolean;
  allowQuarantineBin?: boolean;
}

type PrismaTx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

function toDecimal(value: number | string | Prisma.Decimal): Prisma.Decimal {
  return value instanceof Prisma.Decimal ? value : new Prisma.Decimal(value);
}

function normalizeTrackingKeys(
  trackingMode: TrackingMode,
  qty: Prisma.Decimal,
  batchNo?: string | null,
  vinNo?: string | null,
): { batchNo: string; vinNo: string } {
  const cleanBatch = (batchNo ?? '').trim();
  const cleanVin = (vinNo ?? '').trim();

  if (trackingMode === TrackingMode.NONE) {
    if (cleanBatch.length > 0 || cleanVin.length > 0) {
      throw new InventoryError(
        'INVALID_TRACKING_PAYLOAD',
        'Item with tracking_mode=NONE must not specify batch_no or vin_no.',
      );
    }
    return { batchNo: '', vinNo: '' };
  }

  if (trackingMode === TrackingMode.BATCH) {
    if (!cleanBatch) {
      throw new InventoryError('INVALID_TRACKING_PAYLOAD', 'Item with tracking_mode=BATCH requires batch_no.');
    }
    if (cleanVin.length > 0) {
      throw new InventoryError('INVALID_TRACKING_PAYLOAD', 'Item with tracking_mode=BATCH must not specify vin_no.');
    }
    return { batchNo: cleanBatch, vinNo: '' };
  }

  // TrackingMode.SERIAL_VIN
  if (!cleanVin) {
    throw new InventoryError('INVALID_TRACKING_PAYLOAD', 'Item with tracking_mode=SERIAL_VIN requires vin_no.');
  }
  if (cleanBatch.length > 0) {
    throw new InventoryError('INVALID_TRACKING_PAYLOAD', 'Item with tracking_mode=SERIAL_VIN must not specify batch_no.');
  }
  if (!qty.abs().equals(1)) {
    throw new InventoryError('INVALID_QTY', 'SERIAL_VIN items must have exact quantity of 1 per VIN.');
  }
  return { batchNo: '', vinNo: cleanVin };
}

async function validateItemAndBin(
  tx: PrismaTx,
  itemId: string,
  binId: string,
  allowFrozenBin = false,
  allowQuarantineBin = true,
) {
  const item = await tx.item.findUnique({
    where: { id: itemId },
    select: { id: true, sku: true, itemType: true, trackingMode: true, avgCost: true, isActive: true },
  });

  if (!item) {
    throw new InventoryError('ITEM_NOT_FOUND', `Item ${itemId} not found.`);
  }
  if (!item.isActive) {
    throw new InventoryError('ITEM_INACTIVE', `Item ${item.sku} is inactive.`);
  }
  if (item.itemType === ItemType.SERVICE_LTS) {
    throw new InventoryError('SERVICE_ITEM_NOT_STOCKABLE', `Service item ${item.sku} does not track warehouse stock.`);
  }

  const bin = await tx.warehouseBin.findUnique({
    where: { id: binId },
    select: {
      id: true,
      code: true,
      isFrozen: true,
      isActive: true,
      warehouse: { select: { id: true, code: true, warehouseType: true } },
    },
  });

  if (!bin) {
    throw new InventoryError('BIN_NOT_FOUND', `Warehouse bin ${binId} not found.`);
  }
  if (!bin.isActive) {
    throw new InventoryError('BIN_INACTIVE', `Warehouse bin ${bin.code} is inactive.`);
  }
  if (bin.isFrozen && !allowFrozenBin) {
    throw new InventoryError('BIN_FROZEN', `Warehouse bin ${bin.code} is frozen for stocktake.`);
  }
  if (bin.warehouse.warehouseType === WarehouseType.QUARANTINE && !allowQuarantineBin) {
    throw new InventoryError(
      'BIN_QUARANTINE',
      `Bin ${bin.code} berada di gudang KARANTINA (${bin.warehouse.code}) dan tidak boleh dialokasikan untuk penjualan atau bengkel.`,
    );
  }

  return { item, bin };
}

async function lockOrCreateStockBalance(
  tx: PrismaTx,
  itemId: string,
  binId: string,
  batchNo: string,
  vinNo: string,
  createIfMissing: boolean,
): Promise<LockedStockBalanceRow> {
  const rows = await tx.$queryRaw<LockedStockBalanceRow[]>`
    SELECT id, item_id, bin_id, batch_no, vin_no, qty_on_hand, qty_reserved
    FROM stock_balances
    WHERE item_id = ${itemId}
      AND bin_id = ${binId}
      AND batch_no = ${batchNo}
      AND vin_no = ${vinNo}
    FOR UPDATE
  `;

  if (rows.length > 0) {
    return rows[0];
  }

  if (!createIfMissing) {
    throw new InventoryError(
      'INSUFFICIENT_STOCK',
      `No stock balance found for item=${itemId}, bin=${binId}, batch="${batchNo}", vin="${vinNo}".`,
    );
  }

  // Insert atomically; if a concurrent transaction inserted first, ignore and re-lock via FOR UPDATE.
  await tx.$executeRaw`
    INSERT INTO stock_balances (id, item_id, bin_id, batch_no, vin_no, qty_on_hand, qty_reserved, updated_at)
    VALUES (UUID(), ${itemId}, ${binId}, ${batchNo}, ${vinNo}, 0, 0, NOW(3))
    ON DUPLICATE KEY UPDATE id = id
  `;

  const lockedRows = await tx.$queryRaw<LockedStockBalanceRow[]>`
    SELECT id, item_id, bin_id, batch_no, vin_no, qty_on_hand, qty_reserved
    FROM stock_balances
    WHERE item_id = ${itemId}
      AND bin_id = ${binId}
      AND batch_no = ${batchNo}
      AND vin_no = ${vinNo}
    FOR UPDATE
  `;

  if (lockedRows.length === 0) {
    throw new InventoryError('INSUFFICIENT_STOCK', 'Failed to lock newly created stock balance row.');
  }

  return lockedRows[0];
}

async function syncSerialUnitStatus(
  tx: PrismaTx,
  itemId: string,
  vinNo: string,
  newStatus: ItemUnitStatus,
  newBinId: string | null,
  allowedFromStatuses?: ItemUnitStatus[],
): Promise<void> {
  const unit = await tx.itemUnit.findUnique({
    where: { vinNo },
    select: { id: true, itemId: true, currentStatus: true },
  });

  if (!unit || unit.itemId !== itemId) {
    throw new InventoryError('ITEM_UNIT_NOT_FOUND', `ItemUnit with VIN "${vinNo}" not found for item ${itemId}.`);
  }

  if (allowedFromStatuses && !allowedFromStatuses.includes(unit.currentStatus)) {
    throw new InventoryError(
      'INVALID_TRACKING_PAYLOAD',
      `ItemUnit with VIN "${vinNo}" has status ${unit.currentStatus}, cannot transition to ${newStatus}.`,
    );
  }

  await tx.itemUnit.update({
    where: { id: unit.id },
    data: {
      currentStatus: newStatus,
      currentBinId: newBinId,
    },
  });
}

async function applyBalanceUpdateAndLedger(
  tx: PrismaTx,
  params: {
    balanceRow: LockedStockBalanceRow;
    qtyDelta: Prisma.Decimal;
    qtyReservedDelta: Prisma.Decimal;
    movementType: StockMovementType;
    referenceType: string;
    referenceId: string;
    userId: string;
    notes?: string;
    expiryDate?: Date | null;
    setReceivedAtIfInbound?: boolean;
    unitCost?: Prisma.Decimal | null;
  },
): Promise<{ qtyOnHand: Prisma.Decimal; qtyReserved: Prisma.Decimal }> {
  const currentOnHand = toDecimal(params.balanceRow.qty_on_hand);
  const currentReserved = toDecimal(params.balanceRow.qty_reserved);

  const nextOnHand = currentOnHand.plus(params.qtyDelta);
  const nextReserved = currentReserved.plus(params.qtyReservedDelta);

  if (nextOnHand.lessThan(0)) {
    throw new InventoryError(
      'INSUFFICIENT_STOCK',
      `Negative stock prevented: current=${currentOnHand.toString()}, delta=${params.qtyDelta.toString()}.`,
    );
  }
  if (nextReserved.lessThan(0)) {
    throw new InventoryError(
      'INSUFFICIENT_RESERVED_STOCK',
      `Negative reserved stock prevented: reserved=${currentReserved.toString()}, delta=${params.qtyReservedDelta.toString()}.`,
    );
  }
  if (nextOnHand.lessThan(nextReserved)) {
    throw new InventoryError(
      'INSUFFICIENT_STOCK',
      `Stock on hand (${nextOnHand.toString()}) cannot be less than reserved (${nextReserved.toString()}).`,
    );
  }

  await tx.stockBalance.update({
    where: { id: params.balanceRow.id },
    data: {
      qtyOnHand: nextOnHand,
      qtyReserved: nextReserved,
      ...(params.expiryDate !== undefined ? { expiryDate: params.expiryDate } : {}),
      ...(params.setReceivedAtIfInbound ? { receivedAt: new Date() } : {}),
    },
  });

  const resolvedUnitCost = params.unitCost ?? null;
  const resolvedTotalCost =
    resolvedUnitCost !== null
      ? new Prisma.Decimal(computeLineTotalCost(Number(params.qtyDelta), Number(resolvedUnitCost)))
      : null;

  await tx.stockLedger.create({
    data: {
      itemId: params.balanceRow.item_id,
      binId: params.balanceRow.bin_id,
      batchNo: params.balanceRow.batch_no,
      vinNo: params.balanceRow.vin_no,
      movementType: params.movementType,
      referenceType: params.referenceType,
      referenceId: params.referenceId,
      qtyDelta: params.qtyDelta,
      qtyReservedDelta: params.qtyReservedDelta,
      balanceAfter: nextOnHand,
      reservedAfter: nextReserved,
      unitCost: resolvedUnitCost,
      totalCost: resolvedTotalCost,
      notes: params.notes,
      createdBy: params.userId,
    },
  });

  return { qtyOnHand: nextOnHand, qtyReserved: nextReserved };
}

export class InventoryService {
  /**
   * Records an inbound (IN) or outbound (OUT) stock movement inside a pessimistic-locked transaction.
   */
  async recordMovement(input: MovementInput) {
    const qty = toDecimal(input.qty);
    if (qty.lessThanOrEqualTo(0)) {
      throw new InventoryError('INVALID_QTY', 'Movement quantity must be greater than zero.');
    }
    if (input.direction === 'IN' && input.consumeReserved) {
      throw new InventoryError('INVALID_QTY', 'consumeReserved is only valid for outbound (OUT) movements.');
    }

    return prisma.$transaction(async (tx) => {
      const isInbound = input.direction === 'IN';
      const allowQuarantine = input.allowQuarantineBin ?? isInbound;
      const { item } = await validateItemAndBin(tx, input.itemId, input.binId, input.allowFrozenBin, allowQuarantine);
      const { batchNo, vinNo } = normalizeTrackingKeys(item.trackingMode, qty, input.batchNo, input.vinNo);

      const balanceRow = await lockOrCreateStockBalance(tx, input.itemId, input.binId, batchNo, vinNo, isInbound);

      // Compute moving average cost on IN when unitCost is provided; snapshot avgCost on OUT
      let ledgerUnitCost: Prisma.Decimal | null = null;
      if (isInbound && input.unitCost !== undefined && input.unitCost !== null) {
        const incomingCostNum = Number(input.unitCost);
        if (Number.isFinite(incomingCostNum) && incomingCostNum >= 0) {
          ledgerUnitCost = new Prisma.Decimal(incomingCostNum);
          const agg = await tx.stockBalance.aggregate({
            where: { itemId: input.itemId },
            _sum: { qtyOnHand: true },
          });
          const totalOnHandBefore = Number(agg._sum.qtyOnHand ?? 0);
          const currentAvg = Number(item.avgCost ?? 0);
          const nextAvg = computeMovingAverageCost(totalOnHandBefore, currentAvg, Number(qty), incomingCostNum);
          await tx.item.update({
            where: { id: input.itemId },
            data: { avgCost: new Prisma.Decimal(nextAvg) },
          });
        }
      } else if (!isInbound) {
        const currentAvg = Number(item.avgCost ?? 0);
        if (currentAvg > 0) {
          ledgerUnitCost = new Prisma.Decimal(currentAvg);
        }
      }

      // Upsert ItemBatch metadata when inbound carries a batchNo
      if (isInbound && batchNo) {
        await tx.itemBatch.upsert({
          where: { itemId_batchNo: { itemId: input.itemId, batchNo } },
          create: {
            itemId: input.itemId,
            batchNo,
            expiryDate: input.expiryDate ?? null,
            receivedAt: new Date(),
            unitCost: ledgerUnitCost,
          },
          update: {
            ...(input.expiryDate !== undefined ? { expiryDate: input.expiryDate } : {}),
            ...(ledgerUnitCost !== null ? { unitCost: ledgerUnitCost } : {}),
          },
        });
      }

      const qtyDelta = isInbound ? qty : qty.negated();
      const qtyReservedDelta =
        !isInbound && input.consumeReserved ? qty.negated() : new Prisma.Decimal(0);
      const movementType = isInbound ? StockMovementType.IN : StockMovementType.OUT;

      const updated = await applyBalanceUpdateAndLedger(tx, {
        balanceRow,
        qtyDelta,
        qtyReservedDelta,
        movementType,
        referenceType: input.referenceType,
        referenceId: input.referenceId,
        userId: input.userId,
        notes: input.notes,
        expiryDate: isInbound ? input.expiryDate : undefined,
        setReceivedAtIfInbound: isInbound,
        unitCost: ledgerUnitCost,
      });

      if (item.trackingMode === TrackingMode.SERIAL_VIN) {
        const nextStatus = isInbound
          ? ItemUnitStatus.IN_STOCK
          : (input.outboundUnitStatus ?? ItemUnitStatus.SOLD);
        const nextBinId = isInbound ? input.binId : null;
        const allowedFromStatuses = isInbound
          ? [ItemUnitStatus.IN_TRANSIT, ItemUnitStatus.SOLD, ItemUnitStatus.IN_SERVICE]
          : input.consumeReserved
            ? [ItemUnitStatus.RESERVED]
            : [ItemUnitStatus.IN_STOCK];
        await syncSerialUnitStatus(tx, input.itemId, vinNo, nextStatus, nextBinId, allowedFromStatuses);
      }

      return updated;
    });
  }

  /**
   * Atomically consumes previously reserved stock for picking/outbound (decrements both qty_on_hand and qty_reserved).
   */
  async consumeReserved(
    input: ReserveInput & { outboundUnitStatus?: ItemUnitStatus },
  ) {
    return this.recordMovement({
      ...input,
      direction: 'OUT',
      consumeReserved: true,
    });
  }

  /**
   * Reserves available stock (qty_on_hand - qty_reserved >= qty).
   */
  async reserveStock(input: ReserveInput) {
    const qty = toDecimal(input.qty);
    if (qty.lessThanOrEqualTo(0)) {
      throw new InventoryError('INVALID_QTY', 'Reserve quantity must be greater than zero.');
    }

    return prisma.$transaction(async (tx) => {
      const { item } = await validateItemAndBin(tx, input.itemId, input.binId, false, false);
      const { batchNo, vinNo } = normalizeTrackingKeys(item.trackingMode, qty, input.batchNo, input.vinNo);

      const balanceRow = await lockOrCreateStockBalance(tx, input.itemId, input.binId, batchNo, vinNo, false);

      const updated = await applyBalanceUpdateAndLedger(tx, {
        balanceRow,
        qtyDelta: new Prisma.Decimal(0),
        qtyReservedDelta: qty,
        movementType: StockMovementType.RESERVE,
        referenceType: input.referenceType,
        referenceId: input.referenceId,
        userId: input.userId,
        notes: input.notes,
      });

      if (item.trackingMode === TrackingMode.SERIAL_VIN) {
        await syncSerialUnitStatus(tx, input.itemId, vinNo, ItemUnitStatus.RESERVED, input.binId, [
          ItemUnitStatus.IN_STOCK,
        ]);
      }

      return updated;
    });
  }

  /**
   * Releases previously reserved stock.
   */
  async releaseReservation(input: ReserveInput) {
    const qty = toDecimal(input.qty);
    if (qty.lessThanOrEqualTo(0)) {
      throw new InventoryError('INVALID_QTY', 'Release quantity must be greater than zero.');
    }

    return prisma.$transaction(async (tx) => {
      const { item } = await validateItemAndBin(tx, input.itemId, input.binId, false, false);
      const { batchNo, vinNo } = normalizeTrackingKeys(item.trackingMode, qty, input.batchNo, input.vinNo);

      const balanceRow = await lockOrCreateStockBalance(tx, input.itemId, input.binId, batchNo, vinNo, false);

      const updated = await applyBalanceUpdateAndLedger(tx, {
        balanceRow,
        qtyDelta: new Prisma.Decimal(0),
        qtyReservedDelta: qty.negated(),
        movementType: StockMovementType.RELEASE,
        referenceType: input.referenceType,
        referenceId: input.referenceId,
        userId: input.userId,
        notes: input.notes,
      });

      if (item.trackingMode === TrackingMode.SERIAL_VIN) {
        await syncSerialUnitStatus(tx, input.itemId, vinNo, ItemUnitStatus.IN_STOCK, input.binId, [
          ItemUnitStatus.RESERVED,
        ]);
      }

      return updated;
    });
  }

  /**
   * Atomically transfers stock between two bins with deterministic lock ordering to avoid deadlocks.
   */
  async transferStock(input: TransferInput) {
    if (input.fromBinId === input.toBinId) {
      throw new InventoryError('SAME_BIN_TRANSFER', 'Source and destination bin must be different.');
    }

    const qty = toDecimal(input.qty);
    if (qty.lessThanOrEqualTo(0)) {
      throw new InventoryError('INVALID_QTY', 'Transfer quantity must be greater than zero.');
    }

    return prisma.$transaction(async (tx) => {
      const { item } = await validateItemAndBin(tx, input.itemId, input.fromBinId, false);
      await validateItemAndBin(tx, input.itemId, input.toBinId, false);
      const { batchNo, vinNo } = normalizeTrackingKeys(item.trackingMode, qty, input.batchNo, input.vinNo);

      // Lock bins in deterministic order to prevent MySQL InnoDB deadlocks.
      const lockFromFirst = input.fromBinId < input.toBinId;
      let fromBalance: LockedStockBalanceRow;
      let toBalance: LockedStockBalanceRow;

      if (lockFromFirst) {
        fromBalance = await lockOrCreateStockBalance(tx, input.itemId, input.fromBinId, batchNo, vinNo, false);
        toBalance = await lockOrCreateStockBalance(tx, input.itemId, input.toBinId, batchNo, vinNo, true);
      } else {
        toBalance = await lockOrCreateStockBalance(tx, input.itemId, input.toBinId, batchNo, vinNo, true);
        fromBalance = await lockOrCreateStockBalance(tx, input.itemId, input.fromBinId, batchNo, vinNo, false);
      }

      const sourceAfter = await applyBalanceUpdateAndLedger(tx, {
        balanceRow: fromBalance,
        qtyDelta: qty.negated(),
        qtyReservedDelta: new Prisma.Decimal(0),
        movementType: StockMovementType.TRANSFER_OUT,
        referenceType: input.referenceType,
        referenceId: input.referenceId,
        userId: input.userId,
        notes: input.notes,
      });

      const destAfter = await applyBalanceUpdateAndLedger(tx, {
        balanceRow: toBalance,
        qtyDelta: qty,
        qtyReservedDelta: new Prisma.Decimal(0),
        movementType: StockMovementType.TRANSFER_IN,
        referenceType: input.referenceType,
        referenceId: input.referenceId,
        userId: input.userId,
        notes: input.notes,
      });

      if (item.trackingMode === TrackingMode.SERIAL_VIN) {
        await syncSerialUnitStatus(tx, input.itemId, vinNo, ItemUnitStatus.IN_STOCK, input.toBinId, [
          ItemUnitStatus.IN_STOCK,
        ]);
      }

      return { source: sourceAfter, destination: destAfter };
    });
  }

  /**
   * Adjusts stock up or down (positive or negative delta). Supports frozen bins only when allowFrozenBin=true (stocktake finalization).
   */
  async adjustStock(input: AdjustInput) {
    const qtyDelta = toDecimal(input.qtyDelta);
    if (qtyDelta.equals(0)) {
      throw new InventoryError('INVALID_QTY', 'Adjustment delta must not be zero.');
    }

    return prisma.$transaction(async (tx) => {
      const { item } = await validateItemAndBin(tx, input.itemId, input.binId, input.allowFrozenBin);
      const { batchNo, vinNo } = normalizeTrackingKeys(item.trackingMode, qtyDelta, input.batchNo, input.vinNo);

      const isPositive = qtyDelta.greaterThan(0);
      const balanceRow = await lockOrCreateStockBalance(tx, input.itemId, input.binId, batchNo, vinNo, isPositive);

      const updated = await applyBalanceUpdateAndLedger(tx, {
        balanceRow,
        qtyDelta,
        qtyReservedDelta: new Prisma.Decimal(0),
        movementType: isPositive ? StockMovementType.ADJUST_IN : StockMovementType.ADJUST_OUT,
        referenceType: input.referenceType,
        referenceId: input.referenceId,
        userId: input.userId,
        notes: input.notes,
      });

      if (item.trackingMode === TrackingMode.SERIAL_VIN) {
        await syncSerialUnitStatus(
          tx,
          input.itemId,
          vinNo,
          isPositive ? ItemUnitStatus.IN_STOCK : ItemUnitStatus.SOLD,
          isPositive ? input.binId : null,
          isPositive
            ? [ItemUnitStatus.IN_TRANSIT, ItemUnitStatus.SOLD, ItemUnitStatus.IN_SERVICE]
            : [ItemUnitStatus.IN_STOCK],
        );
      }

      return updated;
    });
  }
}

export const inventoryService = new InventoryService();
