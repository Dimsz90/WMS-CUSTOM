import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { computeVolumeCbm, fromBaseQty, toBaseQty } from './uom';

describe('UoM conversions & volume', () => {
  it('converts between pack UoM and base UoM', () => {
    assert.equal(toBaseQty(3, 12), 36);
    assert.equal(fromBaseQty(36, 12), 3);
    assert.throws(() => toBaseQty(1, 0));
  });

  it('computes cubic meters from cm dimensions', () => {
    assert.equal(computeVolumeCbm(100, 50, 40), 0.2);
    assert.equal(computeVolumeCbm(0, 50, 40), null);
  });
});
