export type KegStatus = 'active' | 'empty' | 'reserve';

export interface Keg {
  id?: number;
  tapNumber: number;
  beerName: string;
  style?: string;
  capacityMl: number;
  remainingMl: number;
  wasteMl: number;
  status: KegStatus;
  tappedAt?: string | number;
  emptiedAt?: string | number;
  updatedAt?: string | number;
}

/**
 * Deducts a pour (plus optional foam percentage) from a keg, returning a new Keg object.
 */
export function pourFromKeg(keg: Keg, ml: number, foamPct = 0): Keg {
  const safeMl = Math.max(0, ml);
  const safeFoamPct = Math.max(0, foamPct);
  const foamMl = safeMl * (safeFoamPct / 100);
  const totalRequested = safeMl + foamMl;

  const actualDeducted = Math.min(Math.max(0, keg.remainingMl), totalRequested);
  const actualFoam =
    totalRequested > 0 ? actualDeducted * (foamMl / totalRequested) : 0;

  const remainingMl = Math.max(0, keg.remainingMl - actualDeducted);
  const wasteMl = keg.wasteMl + actualFoam;
  const now = new Date().toISOString();
  const isEmpty = remainingMl <= 0;

  return {
    ...keg,
    remainingMl,
    wasteMl,
    status: isEmpty ? 'empty' : keg.status,
    emptiedAt: isEmpty ? (keg.emptiedAt ?? now) : keg.emptiedAt,
    updatedAt: now,
  };
}

/**
 * Returns the remaining level of a keg as a percentage (0-100).
 */
export function getKegLevelPct(keg: Keg): number {
  if (keg.capacityMl <= 0) return 0;
  const pct = (keg.remainingMl / keg.capacityMl) * 100;
  return Math.max(0, Math.min(100, pct));
}

/**
 * Returns true if an active keg is at or below the given threshold percentage.
 */
export function isKegLow(keg: Keg, thresholdPct = 20): boolean {
  if (keg.status !== 'active') return false;
  return getKegLevelPct(keg) <= thresholdPct;
}

/**
 * Finds the first active keg matching the given beer name (case-insensitive).
 */
export function findActiveKegForBeer(
  kegs: Keg[],
  beerName: string
): Keg | undefined {
  const normalized = beerName.trim().toLowerCase();
  if (!normalized) return undefined;

  return kegs.find(
    (keg) =>
      keg.status === 'active' &&
      keg.remainingMl > 0 &&
      keg.beerName.trim().toLowerCase() === normalized
  );
}
