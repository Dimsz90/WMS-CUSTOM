import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { classifyAbc, isItemDueForCycleCount } from './abc';

describe('ABC classification & cycle count due check', () => {
  it('classifies items into A, B, C by Pareto cumulative value', () => {
    const res = classifyAbc([
      { itemId: 'low', annualConsumptionValue: 30 },
      { itemId: 'top', annualConsumptionValue: 820 },
      { itemId: 'mid', annualConsumptionValue: 130 },
      { itemId: 'zero', annualConsumptionValue: 0 },
      { itemId: 'tiny', annualConsumptionValue: 20 },
    ]);
    const map = Object.fromEntries(res.map((r) => [r.itemId, r.abcClass]));
    assert.equal(map.top, 'A');
    assert.equal(map.mid, 'B');
    assert.equal(map.low, 'C');
    assert.equal(map.tiny, 'C');
    assert.equal(map.zero, 'C');
  });

  it('determines cycle count due status based on class interval', () => {
    const now = new Date('2026-12-30T00:00:00Z');
    assert.equal(isItemDueForCycleCount('A', null, { A: 30, B: 90, C: 180 }, now).due, true);
    assert.equal(
      isItemDueForCycleCount('A', new Date('2026-12-20T00:00:00Z'), { A: 30, B: 90, C: 180 }, now).due,
      false,
    );
    assert.equal(
      isItemDueForCycleCount('A', new Date('2026-11-25T00:00:00Z'), { A: 30, B: 90, C: 180 }, now).due,
      true,
    );
  });
});
