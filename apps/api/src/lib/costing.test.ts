import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { computeLineTotalCost, computeMovingAverageCost } from './costing';

describe('costing (moving average)', () => {
  it('sets average cost to incoming unit cost when stock is zero', () => {
    assert.equal(computeMovingAverageCost(0, 0, 10, 50_000), 50_000);
  });

  it('computes weighted moving average across receipts', () => {
    // 10 units @ 50,000 + 10 units @ 70,000 => 60,000
    assert.equal(computeMovingAverageCost(10, 50_000, 10, 70_000), 60_000);
    // 3 units @ 100 + 2 units @ 250 => (300 + 500) / 5 = 160
    assert.equal(computeMovingAverageCost(3, 100, 2, 250), 160);
  });

  it('rounds to 2 decimal places', () => {
    // (1*100 + 2*101)/3 = 302/3 = 100.6666...
    assert.equal(computeMovingAverageCost(1, 100, 2, 101), 100.67);
  });

  it('keeps current average cost when incoming qty is 0', () => {
    assert.equal(computeMovingAverageCost(5, 12_500, 0, 99_000), 12_500);
  });

  it('computes positive total cost for negative outbound qty deltas', () => {
    assert.equal(computeLineTotalCost(-4, 25_000), 100_000);
  });
});
