// Tope de descuento por rol. La misma regla se aplica en el servidor local (electron/auth.cjs).
// Admin y Superadmin no tienen tope; el resto usa lo configurado en loyaltyConfig.staffDiscountLimits.

export type StaffDiscountLimits = { cajero?: number; mozo?: number; cocinero?: number };

export const DEFAULT_DISCOUNT_LIMITS: Required<StaffDiscountLimits> = { cajero: 100, mozo: 10, cocinero: 0 };

const clampPct = (n: unknown, fallback: number) => {
  if (n === undefined || n === null || n === '') return fallback;
  const v = Number(n);
  return Number.isFinite(v) ? Math.min(100, Math.max(0, v)) : fallback;
};

export function discountLimitFor(role: string | undefined, limits?: StaffDiscountLimits | null): number {
  const r = String(role || '').toLowerCase().trim();
  if (r === 'admin' || r === 'superadmin') return 100;
  const key = (r === 'cajero' || r === 'cocinero') ? r : 'mozo';
  return clampPct(limits?.[key], DEFAULT_DISCOUNT_LIMITS[key]);
}

export function assertDiscountAllowed(discountPct: number, role: string | undefined, limits?: StaffDiscountLimits | null) {
  const max = discountLimitFor(role, limits);
  if (discountPct > max) {
    throw new Error(max === 0
      ? 'Tu usuario no puede aplicar descuentos. Pedile a un encargado.'
      : `Tu usuario puede aplicar hasta ${max}% de descuento. Para más, pedile a un encargado.`);
  }
}
