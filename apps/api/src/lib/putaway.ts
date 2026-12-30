export interface PutawayBinCandidate {
  id: string;
  code: string;
  name?: string | null;
  zone?: string | null;
  warehouseId: string;
  warehouseCode?: string;
  warehouseType?: string;
  isActive: boolean;
  isFrozen: boolean;
  maxQty?: number | null;
  pickSequence?: number;
  allowMixedItems?: boolean;
  currentTotalQty: number;
  sameItemQty: number;
  distinctItemCount: number;
}

export interface PutawayContext {
  itemId: string;
  incomingQty: number;
  preferredZone?: string | null;
}

export interface RankedPutawayBin {
  binId: string;
  code: string;
  zone: string | null;
  score: number;
  reason: string;
  availableCapacity: number | null;
}

/**
 * Guided putaway ranking:
 * 1. Exclude inactive, frozen, quarantine bins, bins without capacity headroom, and
 *    non-mixed bins already holding another item.
 * 2. Score priority: same-item consolidation (+100) > preferred zone (+50) > empty bin (+25)
 *    with tie-breakers by lower pickSequence then bin code.
 */
export function rankPutawayBins(
  bins: PutawayBinCandidate[],
  ctx: PutawayContext,
): RankedPutawayBin[] {
  const prefZone = (ctx.preferredZone ?? '').trim().toUpperCase();
  const incoming = Math.max(0, ctx.incomingQty);

  const scored: Array<RankedPutawayBin & { pickSequence: number }> = [];

  for (const bin of bins) {
    if (!bin.isActive || bin.isFrozen) continue;
    if (bin.warehouseType === 'QUARANTINE') continue;

    const hasOtherItems = bin.distinctItemCount > (bin.sameItemQty > 0 ? 1 : 0);
    if (bin.allowMixedItems === false && hasOtherItems) continue;

    const hasCapacityLimit = bin.maxQty !== null && bin.maxQty !== undefined && bin.maxQty > 0;
    const availableCapacity = hasCapacityLimit
      ? Math.max(0, Number(bin.maxQty) - bin.currentTotalQty)
      : null;

    if (availableCapacity !== null && incoming > availableCapacity) continue;

    let score = 0;
    const reasons: string[] = [];

    if (bin.sameItemQty > 0) {
      score += 100;
      reasons.push('Konsolidasi item sama');
    } else if (bin.currentTotalQty <= 0) {
      score += 25;
      reasons.push('Bin kosong');
    }

    if (prefZone && (bin.zone ?? '').trim().toUpperCase() === prefZone) {
      score += 50;
      reasons.push(`Zona ${bin.zone}`);
    }

    if (reasons.length === 0) {
      reasons.push('Tersedia');
    }

    scored.push({
      binId: bin.id,
      code: bin.code,
      zone: bin.zone ?? null,
      score,
      reason: reasons.join(' · '),
      availableCapacity,
      pickSequence: bin.pickSequence ?? 0,
    });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.pickSequence !== b.pickSequence) return a.pickSequence - b.pickSequence;
    return a.code.localeCompare(b.code);
  });

  return scored.map(({ pickSequence: _seq, ...rest }) => rest);
}
