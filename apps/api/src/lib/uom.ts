/**
 * Multi-level UoM conversion & cubic volume helpers.
 */
export function toBaseQty(qty: number, factorToBase: number): number {
  if (!Number.isFinite(qty) || !Number.isFinite(factorToBase) || factorToBase <= 0) {
    throw new Error('Invalid UoM conversion factor.');
  }
  return Number((qty * factorToBase).toFixed(4));
}

export function fromBaseQty(baseQty: number, factorToBase: number): number {
  if (!Number.isFinite(baseQty) || !Number.isFinite(factorToBase) || factorToBase <= 0) {
    throw new Error('Invalid UoM conversion factor.');
  }
  return Number((baseQty / factorToBase).toFixed(4));
}

export function computeVolumeCbm(
  lengthCm?: number | null,
  widthCm?: number | null,
  heightCm?: number | null,
): number | null {
  if (!lengthCm || !widthCm || !heightCm || lengthCm <= 0 || widthCm <= 0 || heightCm <= 0) {
    return null;
  }
  return Number(((lengthCm * widthCm * heightCm) / 1_000_000).toFixed(6));
}
