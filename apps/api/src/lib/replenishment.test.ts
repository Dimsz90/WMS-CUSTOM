import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { computeReplenishmentPlan } from './replenishment';

describe('replenishment plan', () => {
  it('suggests reorder rounded up to reorderQty and subtracts onOrder', () => {
    const plan = computeReplenishmentPlan([
      {
        itemId: 'i1',
        sku: 'FLT-01',
        name: 'Filter Oli',
        uomCode: 'PCS',
        minStock: 10,
        maxStock: 30,
        reorderQty: 12,
        onHand: 8,
        reserved: 3,
        onOrder: 4,
        avgCost: 50_000,
      },
      {
        itemId: 'i2',
        sku: 'BRK-02',
        name: 'Kampas Rem',
        uomCode: 'SET',
        minStock: 5,
        maxStock: 20,
        reorderQty: 0,
        onHand: 20,
        reserved: 0,
        onOrder: 0,
        avgCost: 100_000,
      },
    ]);

    assert.equal(plan.length, 1);
    assert.equal(plan[0].itemId, 'i1');
    // available=5, projected=9 <= minStock(10), target=30, rawNeed=21, ceil(21/12)*12 = 24
    assert.equal(plan[0].suggestedQty, 24);
    assert.equal(plan[0].estimatedCost, 1_200_000);
  });
});
