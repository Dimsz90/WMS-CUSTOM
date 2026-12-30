export type AllocationStrategy = 'FEFO' | 'FIFO' | 'NONE';

export interface AllocatableBalance {
  id: string;
  itemId: string;
  binId: string;
  binCode: string;
  zone?: string | null;
  pickSequence?: number;
  warehouseCode?: string;
  warehouseType?: string;
  isFrozen?: boolean;
  isActive?: boolean;
  batchNo: string;
  vinNo: string;
  qtyOnHand: number;
  qtyReserved: number;
  expiryDate?: Date | string | null;
  receivedAt?: Date | string | null;
}

export interface AllocatedPickLine {
  balanceId: string;
  itemId: string;
  binId: string;
  binCode: string;
  zone: string | null;
  pickSequence: number;
  batchNo: string;
  vinNo: string;
  expiryDate: Date | null;
  qty: number;
}

function toDateOrNull(val?: Date | string | null): Date | null {
  if (!val) return null;
  const d = val instanceof Date ? val : new Date(val);
  return Number.isNaN(d.getTime()) ? null : d;
}

function startOfDayUtc(date: Date): number {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

/**
 * Ranks stock balances for picking according to FEFO (soonest non-expired expiryDate first,
 * nulls last), then FIFO (oldest receivedAt first), then bin pick route (pickSequence, zone, binCode).
 * Excludes frozen/inactive/quarantine bins, zero-available rows, and already-expired batches.
 */
export function rankBalancesForPick(
  rows: AllocatableBalance[],
  strategy: AllocationStrategy = 'FEFO',
  today: Date = new Date(),
): AllocatableBalance[] {
  const todayFloor = startOfDayUtc(today);

  const eligible = rows.filter((r) => {
    if (r.isFrozen) return false;
    if (r.isActive === false) return false;
    if (r.warehouseType === 'QUARANTINE') return false;
    const available = r.qtyOnHand - r.qtyReserved;
    if (available <= 0) return false;
    const exp = toDateOrNull(r.expiryDate);
    if (exp && startOfDayUtc(exp) < todayFloor) return false;
    return true;
  });

  return eligible.sort((a, b) => {
    if (strategy === 'FEFO') {
      const expA = toDateOrNull(a.expiryDate);
      const expB = toDateOrNull(b.expiryDate);
      if (expA && expB && expA.getTime() !== expB.getTime()) {
        return expA.getTime() - expB.getTime();
      }
      if (expA && !expB) return -1;
      if (!expA && expB) return 1;
    }

    if (strategy === 'FEFO' || strategy === 'FIFO') {
      const recA = toDateOrNull(a.receivedAt);
      const recB = toDateOrNull(b.receivedAt);
      if (recA && recB && recA.getTime() !== recB.getTime()) {
        return recA.getTime() - recB.getTime();
      }
      if (recA && !recB) return -1;
      if (!recA && recB) return 1;
    }

    const seqA = a.pickSequence ?? 0;
    const seqB = b.pickSequence ?? 0;
    if (seqA !== seqB) return seqA - seqB;

    const zoneCmp = (a.zone ?? '').localeCompare(b.zone ?? '');
    if (zoneCmp !== 0) return zoneCmp;

    return a.binCode.localeCompare(b.binCode);
  });
}

/**
 * Allocates `qtyNeeded` across eligible stock balances in ranked FEFO/FIFO order.
 */
export function allocateStockLines(
  rows: AllocatableBalance[],
  qtyNeeded: number,
  strategy: AllocationStrategy = 'FEFO',
  today: Date = new Date(),
): {
  allocations: AllocatedPickLine[];
  allocatedQty: number;
  shortageQty: number;
} {
  const ranked = rankBalancesForPick(rows, strategy, today);
  let remaining = Math.max(0, qtyNeeded);
  const allocations: AllocatedPickLine[] = [];

  for (const row of ranked) {
    if (remaining <= 0) break;
    const available = Math.max(0, row.qtyOnHand - row.qtyReserved);
    if (available <= 0) continue;
    const take = Math.min(remaining, available);
    allocations.push({
      balanceId: row.id,
      itemId: row.itemId,
      binId: row.binId,
      binCode: row.binCode,
      zone: row.zone ?? null,
      pickSequence: row.pickSequence ?? 0,
      batchNo: row.batchNo,
      vinNo: row.vinNo,
      expiryDate: toDateOrNull(row.expiryDate),
      qty: take,
    });
    remaining = Math.max(0, Number((remaining - take).toFixed(4)));
  }

  const allocatedQty = Number((Math.max(0, qtyNeeded) - remaining).toFixed(4));
  return {
    allocations,
    allocatedQty,
    shortageQty: remaining,
  };
}
