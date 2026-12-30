import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { allocateStockLines, rankBalancesForPick, type AllocatableBalance } from './allocation';

const TODAY = new Date('2026-12-30T00:00:00Z');

function makeBal(overrides: Partial<AllocatableBalance>): AllocatableBalance {
  return {
    id: 'b1',
    itemId: 'item-1',
    binId: 'bin-1',
    binCode: 'A-01',
    zone: 'A',
    pickSequence: 1,
    warehouseType: 'MAIN',
    isFrozen: false,
    isActive: true,
    batchNo: 'LOT-1',
    vinNo: '',
    qtyOnHand: 10,
    qtyReserved: 0,
    expiryDate: null,
    receivedAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  };
}

describe('allocation (FEFO / FIFO)', () => {
  it('excludes expired batches, frozen bins, and quarantine bins', () => {
    const rows = [
      makeBal({ id: 'expired', batchNo: 'EXP', expiryDate: '2026-12-29' }),
      makeBal({ id: 'frozen', binCode: 'A-02', isFrozen: true, expiryDate: '2027-01-10' }),
      makeBal({ id: 'quarantine', binCode: 'Q-01', warehouseType: 'QUARANTINE', expiryDate: '2027-01-10' }),
      makeBal({ id: 'valid', batchNo: 'OK', expiryDate: '2027-02-01' }),
    ];
    const ranked = rankBalancesForPick(rows, 'FEFO', TODAY);
    assert.deepEqual(ranked.map((r) => r.id), ['valid']);
  });

  it('orders by earliest expiry date first in FEFO, nulls last', () => {
    const rows = [
      makeBal({ id: 'no-exp', expiryDate: null, receivedAt: '2026-01-01' }),
      makeBal({ id: 'exp-late', expiryDate: '2027-06-01' }),
      makeBal({ id: 'exp-soon', expiryDate: '2027-01-15' }),
    ];
    const ranked = rankBalancesForPick(rows, 'FEFO', TODAY);
    assert.deepEqual(ranked.map((r) => r.id), ['exp-soon', 'exp-late', 'no-exp']);
  });

  it('orders by receivedAt in FIFO ignoring expiry date', () => {
    const rows = [
      makeBal({ id: 'newer', expiryDate: '2027-01-05', receivedAt: '2026-10-01' }),
      makeBal({ id: 'older', expiryDate: '2027-12-01', receivedAt: '2026-05-01' }),
    ];
    const ranked = rankBalancesForPick(rows, 'FIFO', TODAY);
    assert.deepEqual(ranked.map((r) => r.id), ['older', 'newer']);
  });

  it('splits allocation across multiple bins and reports shortage', () => {
    const rows = [
      makeBal({ id: 'b1', binCode: 'A-01', qtyOnHand: 6, qtyReserved: 2, expiryDate: '2027-01-10' }),
      makeBal({ id: 'b2', binCode: 'A-02', qtyOnHand: 5, qtyReserved: 0, expiryDate: '2027-02-10' }),
    ];
    const res = allocateStockLines(rows, 12, 'FEFO', TODAY);
    assert.equal(res.allocatedQty, 9);
    assert.equal(res.shortageQty, 3);
    assert.deepEqual(
      res.allocations.map((a) => ({ id: a.balanceId, qty: a.qty })),
      [
        { id: 'b1', qty: 4 },
        { id: 'b2', qty: 5 },
      ],
    );
  });
});
