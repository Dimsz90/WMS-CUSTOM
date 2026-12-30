/**
 * Moving Average Costing (IDR, 2 decimal places).
 * Pure function — safe to unit-test without a database.
 */
export function computeMovingAverageCost(
  currentTotalQty: number,
  currentAvgCost: number,
  incomingQty: number,
  incomingUnitCost: number,
): number {
  const safeCurQty = Math.max(0, Number.isFinite(currentTotalQty) ? currentTotalQty : 0);
  const safeCurCost = Math.max(0, Number.isFinite(currentAvgCost) ? currentAvgCost : 0);
  const safeInQty = Math.max(0, Number.isFinite(incomingQty) ? incomingQty : 0);
  const safeInCost = Math.max(0, Number.isFinite(incomingUnitCost) ? incomingUnitCost : 0);

  if (safeInQty <= 0) {
    return round2(safeCurCost);
  }
  if (safeCurQty <= 0) {
    return round2(safeInCost);
  }

  const totalValue = safeCurQty * safeCurCost + safeInQty * safeInCost;
  const totalQty = safeCurQty + safeInQty;
  return round2(totalValue / totalQty);
}

export function computeLineTotalCost(qty: number, unitCost: number): number {
  const q = Number.isFinite(qty) ? Math.abs(qty) : 0;
  const c = Number.isFinite(unitCost) ? Math.max(0, unitCost) : 0;
  return round2(q * c);
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}
