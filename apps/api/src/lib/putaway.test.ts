import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { rankPutawayBins, type PutawayBinCandidate } from './putaway';

function makeBin(overrides: Partial<PutawayBinCandidate>): PutawayBinCandidate {
  return {
    id: 'bin-1',
    code: 'A-01',
    zone: 'A',
    warehouseId: 'wh-1',
    warehouseType: 'MAIN',
    isActive: true,
    isFrozen: false,
    maxQty: null,
    pickSequence: 1,
    allowMixedItems: true,
    currentTotalQty: 0,
    sameItemQty: 0,
    distinctItemCount: 0,
    ...overrides,
  };
}

describe('putaway ranking', () => {
  it('prioritizes same-item consolidation over preferred zone and empty bin', () => {
    const bins = [
      makeBin({ id: 'empty', code: 'A-03', zone: 'B', currentTotalQty: 0 }),
      makeBin({ id: 'zone-match', code: 'A-02', zone: 'A', currentTotalQty: 0 }),
      makeBin({ id: 'consolidate', code: 'B-01', zone: 'B', currentTotalQty: 5, sameItemQty: 5, distinctItemCount: 1 }),
    ];
    const ranked = rankPutawayBins(bins, { itemId: 'item-1', incomingQty: 10, preferredZone: 'A' });
    assert.deepEqual(ranked.map((b) => b.binId), ['consolidate', 'zone-match', 'empty']);
  });

  it('excludes frozen, quarantine, full-capacity, and non-mixed occupied bins', () => {
    const bins = [
      makeBin({ id: 'frozen', isFrozen: true }),
      makeBin({ id: 'quarantine', warehouseType: 'QUARANTINE' }),
      makeBin({ id: 'full', maxQty: 10, currentTotalQty: 8 }),
      makeBin({ id: 'no-mix', allowMixedItems: false, currentTotalQty: 2, sameItemQty: 0, distinctItemCount: 1 }),
      makeBin({ id: 'ok', code: 'A-09', maxQty: 20, currentTotalQty: 5 }),
    ];
    const ranked = rankPutawayBins(bins, { itemId: 'item-1', incomingQty: 5 });
    assert.deepEqual(ranked.map((b) => b.binId), ['ok']);
    assert.equal(ranked[0].availableCapacity, 15);
  });
});
