export type AbcGrade = 'A' | 'B' | 'C';

export interface AbcInputEntry {
  itemId: string;
  annualConsumptionValue: number;
}

export interface AbcClassifiedEntry {
  itemId: string;
  annualConsumptionValue: number;
  cumulativeShare: number;
  abcClass: AbcGrade;
}

export interface CycleCountPolicy {
  A: number;
  B: number;
  C: number;
}

export const DEFAULT_CYCLE_POLICY: CycleCountPolicy = {
  A: 30,
  B: 90,
  C: 180,
};

/**
 * Pareto ABC classification by annual consumption value:
 * - Class A: top items up to `aCum` (default 80%) of total value
 * - Class B: next items up to `bCum` (default 95%) of total value
 * - Class C: remaining items (and all zero-value items)
 */
export function classifyAbc(
  entries: AbcInputEntry[],
  thresholds: { aCum?: number; bCum?: number } = {},
): AbcClassifiedEntry[] {
  const aCum = thresholds.aCum ?? 0.8;
  const bCum = thresholds.bCum ?? 0.95;

  const sorted = [...entries].sort(
    (a, b) => Math.max(0, b.annualConsumptionValue) - Math.max(0, a.annualConsumptionValue),
  );
  const totalValue = sorted.reduce((sum, e) => sum + Math.max(0, e.annualConsumptionValue), 0);

  if (totalValue <= 0) {
    return sorted.map((e) => ({
      itemId: e.itemId,
      annualConsumptionValue: 0,
      cumulativeShare: 0,
      abcClass: 'C',
    }));
  }

  let running = 0;
  return sorted.map((e) => {
    const val = Math.max(0, e.annualConsumptionValue);
    if (val <= 0) {
      return {
        itemId: e.itemId,
        annualConsumptionValue: 0,
        cumulativeShare: 1,
        abcClass: 'C',
      };
    }
    const prevShare = running / totalValue;
    running += val;
    const cumulativeShare = running / totalValue;

    let abcClass: AbcGrade = 'C';
    if (prevShare < aCum) {
      abcClass = 'A';
    } else if (prevShare < bCum) {
      abcClass = 'B';
    }

    return {
      itemId: e.itemId,
      annualConsumptionValue: val,
      cumulativeShare: Number(cumulativeShare.toFixed(4)),
      abcClass,
    };
  });
}

/**
 * Determines whether an item is due for a cycle count given its ABC class and last count date.
 */
export function isItemDueForCycleCount(
  abcClass: AbcGrade | null | undefined,
  lastCountedAt: Date | string | null | undefined,
  policy: CycleCountPolicy = DEFAULT_CYCLE_POLICY,
  now: Date = new Date(),
): { due: boolean; daysSinceLastCount: number | null; intervalDays: number } {
  const grade: AbcGrade = abcClass ?? 'C';
  const intervalDays = policy[grade] ?? DEFAULT_CYCLE_POLICY[grade];

  if (!lastCountedAt) {
    return { due: true, daysSinceLastCount: null, intervalDays };
  }

  const last = lastCountedAt instanceof Date ? lastCountedAt : new Date(lastCountedAt);
  if (Number.isNaN(last.getTime())) {
    return { due: true, daysSinceLastCount: null, intervalDays };
  }

  const diffMs = now.getTime() - last.getTime();
  const daysSince = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  return {
    due: daysSince >= intervalDays,
    daysSinceLastCount: daysSince,
    intervalDays,
  };
}
