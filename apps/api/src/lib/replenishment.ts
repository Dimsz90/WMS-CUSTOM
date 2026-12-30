export interface ReplenishmentInputRow {
  itemId: string;
  sku: string;
  name: string;
  uomCode: string;
  minStock: number;
  maxStock: number;
  reorderQty: number;
  onHand: number;
  reserved: number;
  onOrder: number;
  avgCost: number;
  preferredSupplierId?: string | null;
  preferredSupplierName?: string | null;
}

export interface ReplenishmentSuggestion {
  itemId: string;
  sku: string;
  name: string;
  uomCode: string;
  minStock: number;
  maxStock: number;
  targetStock: number;
  onHand: number;
  reserved: number;
  available: number;
  onOrder: number;
  projectedStock: number;
  suggestedQty: number;
  estimatedCost: number;
  preferredSupplierId: string | null;
  preferredSupplierName: string | null;
}

/**
 * Computes replenishment needs for items whose projected stock (available + onOrder)
 * is at or below minStock (with minStock > 0).
 * Target stock = max(maxStock, minStock * 2).
 * Rounds up to multiples of reorderQty when reorderQty > 0.
 */
export function computeReplenishmentPlan(
  rows: ReplenishmentInputRow[],
): ReplenishmentSuggestion[] {
  const suggestions: ReplenishmentSuggestion[] = [];

  for (const row of rows) {
    if (row.minStock <= 0) continue;

    const available = Math.max(0, row.onHand - row.reserved);
    const projectedStock = available + Math.max(0, row.onOrder);

    if (projectedStock > row.minStock) continue;

    const targetStock = Math.max(row.maxStock, row.minStock * 2);
    const rawNeed = Math.max(0, targetStock - projectedStock);
    if (rawNeed <= 0) continue;

    const suggestedQty =
      row.reorderQty > 0
        ? Math.ceil(rawNeed / row.reorderQty) * row.reorderQty
        : Math.ceil(rawNeed);

    suggestions.push({
      itemId: row.itemId,
      sku: row.sku,
      name: row.name,
      uomCode: row.uomCode,
      minStock: row.minStock,
      maxStock: row.maxStock,
      targetStock,
      onHand: row.onHand,
      reserved: row.reserved,
      available,
      onOrder: row.onOrder,
      projectedStock,
      suggestedQty,
      estimatedCost: Math.round(suggestedQty * Math.max(0, row.avgCost) * 100) / 100,
      preferredSupplierId: row.preferredSupplierId ?? null,
      preferredSupplierName: row.preferredSupplierName ?? null,
    });
  }

  suggestions.sort((a, b) => {
    const ratioA = a.minStock > 0 ? a.projectedStock / a.minStock : 1;
    const ratioB = b.minStock > 0 ? b.projectedStock / b.minStock : 1;
    return ratioA - ratioB;
  });

  return suggestions;
}
