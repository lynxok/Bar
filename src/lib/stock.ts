// Alertas de stock bajo y lista de compra sugerida.
import type { Product } from '../db/database';

export const LOW_STOCK_KEY = 'bar_lowStockThreshold';
const LOW_STOCK_EVENT = 'lynx-low-stock-threshold-changed';

export function readLowStockThreshold(): number {
  try {
    const v = localStorage.getItem(LOW_STOCK_KEY);
    if (v !== null && v !== '' && !Number.isNaN(Number(v))) return Math.max(0, Number(v));
  } catch { /* sin storage */ }
  return 5;
}

export function saveLowStockThreshold(n: number) {
  const clean = Math.max(0, Number(n) || 0);
  try {
    localStorage.setItem(LOW_STOCK_KEY, String(clean));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(LOW_STOCK_EVENT, { detail: clean }));
    }
  } catch { /* sin storage */ }
}

export function subscribeLowStockThreshold(onChange: (n: number) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => onChange(readLowStockThreshold());
  window.addEventListener(LOW_STOCK_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(LOW_STOCK_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}

/** Mínimo efectivo: el del producto si está cargado, si no el umbral general. */
export const minFor = (p: Pick<Product, 'minStock'>, threshold: number) =>
  p.minStock != null && !Number.isNaN(Number(p.minStock)) ? Number(p.minStock) : threshold;

/** Stock bajo: por debajo de su mínimo (o en el mínimo, si el producto tiene uno propio). */
export function isLowStock(p: Pick<Product, 'stock' | 'minStock'>, threshold: number): boolean {
  const stock = Number(p.stock) || 0;
  return p.minStock != null ? stock <= Number(p.minStock) : stock < threshold;
}

/** Cantidad sugerida para reponer hasta el doble del mínimo. */
export function suggestedQty(p: Pick<Product, 'stock' | 'minStock'>, threshold: number): number {
  const target = Math.max(1, minFor(p, threshold) * 2);
  return Math.max(0, Math.ceil(target - (Number(p.stock) || 0)));
}

export interface PurchaseLine { id?: number; name: string; category: string; unit: string; stock: number; min: number; qty: number; unitCost: number; subtotal: number; }

export function buildPurchaseList(products: Product[], threshold: number): PurchaseLine[] {
  return products
    .filter(p => isLowStock(p, threshold))
    .map(p => {
      const qty = suggestedQty(p, threshold);
      const unitCost = Number(p.cost) || 0;
      return { id: p.id, name: p.name, category: p.category, unit: p.unit, stock: Number(p.stock) || 0, min: minFor(p, threshold), qty, unitCost, subtotal: Math.round(qty * unitCost * 100) / 100 };
    })
    .filter(l => l.qty > 0)
    .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
}

export type CostAdjustmentScope =
  | { type: 'all' }
  | { type: 'category'; category: string }
  | { type: 'ids'; ids: number[] };

export interface CostAdjustmentChange {
  id: number;
  name: string;
  category: string;
  oldCost: number;
  newCost: number;
  viaRecipe?: boolean;
}

export interface CostAdjustmentPlan {
  changes: CostAdjustmentChange[];
  zeroCostSkipped: number;
  recipeSkipped: number;
}

const roundMoney = (n: number) => Math.max(0, Math.round(n * 100) / 100);

/** Calcula el ajuste porcentual de costo de compra para todos o un grupo de productos. */
export function planBulkCostAdjustment(
  products: Product[],
  percent: number,
  scope: CostAdjustmentScope,
  opts: { recalculateRecipes?: boolean } = {}
): CostAdjustmentPlan {
  if (!Number.isFinite(percent) || percent === 0 || percent <= -100) {
    return { changes: [], zeroCostSkipped: 0, recipeSkipped: 0 };
  }
  const factor = 1 + percent / 100;
  const inScope = (p: Product) => {
    if (scope.type === 'all') return true;
    if (scope.type === 'category') return p.category === scope.category;
    return p.id != null && scope.ids.includes(p.id);
  };

  let zeroCostSkipped = 0;
  let recipeSkipped = 0;
  const newCostById = new Map<number, number>();
  const newCostByName = new Map<string, number>();
  const changes: CostAdjustmentChange[] = [];

  for (const p of products) {
    if (p.id == null) continue;
    const hasRecipe = Array.isArray(p.recipe) && p.recipe.length > 0;
    const baseCost = Number(p.cost) || 0;
    if (!inScope(p)) {
      newCostById.set(p.id, baseCost);
      newCostByName.set(p.name, baseCost);
      continue;
    }
    if (hasRecipe) {
      recipeSkipped++;
      newCostById.set(p.id, baseCost);
      newCostByName.set(p.name, baseCost);
      continue;
    }
    if (baseCost <= 0) {
      zeroCostSkipped++;
      newCostById.set(p.id, baseCost);
      newCostByName.set(p.name, baseCost);
      continue;
    }
    const next = roundMoney(baseCost * factor);
    newCostById.set(p.id, next);
    newCostByName.set(p.name, next);
    if (next !== baseCost) {
      changes.push({ id: p.id, name: p.name, category: p.category, oldCost: baseCost, newCost: next });
    }
  }

  if (opts.recalculateRecipes !== false) {
    for (const p of products) {
      if (p.id == null || !Array.isArray(p.recipe) || p.recipe.length === 0) continue;
      const oldCost = Number(p.cost) || 0;
      const computed = roundMoney(
        p.recipe.reduce((acc, ing) => {
          const unitCost =
            (ing.ingredientId ? newCostById.get(ing.ingredientId) : undefined) ??
            newCostByName.get(ing.name) ??
            0;
          return acc + (Number(ing.quantity) || 0) * unitCost;
        }, 0)
      );
      if (computed !== oldCost) {
        changes.push({ id: p.id, name: p.name, category: p.category, oldCost, newCost: computed, viaRecipe: true });
      }
    }
  }

  return { changes, zeroCostSkipped, recipeSkipped };
}

export type PriceAdjustmentTarget = 'both' | 'price' | 'takeawayPrice' | 'cost';
export type PriceAdjustmentMode = 'percent' | 'amount';
export type PriceRoundingStep = 0 | 10 | 50 | 100;

export type PriceAdjustmentScope =
  | { type: 'all' }
  | { type: 'provider'; provider: string }
  | { type: 'category'; category: string }
  | { type: 'single'; id: number }
  | { type: 'ids'; ids: number[] };

export interface PriceAdjustmentChange {
  id: number;
  name: string;
  category: string;
  provider?: string;
  oldPrice?: number;
  newPrice?: number;
  oldTakeawayPrice?: number;
  newTakeawayPrice?: number;
  oldCost?: number;
  newCost?: number;
  viaRecipe?: boolean;
}

export interface PriceAdjustmentPlan {
  changes: PriceAdjustmentChange[];
  zeroSkipped: number;
  recipeSkipped: number;
}

const applyAdjustmentValue = (
  base: number,
  mode: PriceAdjustmentMode,
  value: number,
  rounding: PriceRoundingStep
): number => {
  const raw = mode === 'percent' ? base * (1 + value / 100) : base + value;
  const clamped = Math.max(0, raw);
  if (rounding > 0) {
    return Math.max(0, Math.round(clamped / rounding) * rounding);
  }
  return roundMoney(clamped);
};

/** Calcula el ajuste masivo o individual de precios (salón, takeaway, ambos o costo) en % o $. */
export function planBulkPriceAdjustment(
  products: Product[],
  params: {
    target: PriceAdjustmentTarget;
    mode: PriceAdjustmentMode;
    value: number;
    scope: PriceAdjustmentScope;
    rounding?: PriceRoundingStep;
    recalculateRecipes?: boolean;
  }
): PriceAdjustmentPlan {
  const { target, mode, value, scope, rounding = 0, recalculateRecipes = true } = params;
  if (!Number.isFinite(value) || value === 0 || (mode === 'percent' && value <= -100)) {
    return { changes: [], zeroSkipped: 0, recipeSkipped: 0 };
  }

  const inScope = (p: Product): boolean => {
    if (scope.type === 'all') return true;
    if (scope.type === 'provider') {
      return (p.provider || '').trim().toLowerCase() === scope.provider.trim().toLowerCase();
    }
    if (scope.type === 'category') return p.category === scope.category;
    if (scope.type === 'single') return p.id === scope.id;
    return p.id != null && scope.ids.includes(p.id);
  };

  let zeroSkipped = 0;
  let recipeSkipped = 0;
  const changes: PriceAdjustmentChange[] = [];

  if (target === 'cost') {
    const newCostById = new Map<number, number>();
    const newCostByName = new Map<string, number>();

    for (const p of products) {
      if (p.id == null) continue;
      const hasRecipe = Array.isArray(p.recipe) && p.recipe.length > 0;
      const baseCost = Number(p.cost) || 0;
      if (!inScope(p)) {
        newCostById.set(p.id, baseCost);
        newCostByName.set(p.name, baseCost);
        continue;
      }
      if (hasRecipe) {
        recipeSkipped++;
        newCostById.set(p.id, baseCost);
        newCostByName.set(p.name, baseCost);
        continue;
      }
      if (mode === 'percent' && baseCost <= 0) {
        zeroSkipped++;
        newCostById.set(p.id, baseCost);
        newCostByName.set(p.name, baseCost);
        continue;
      }
      const next = applyAdjustmentValue(baseCost, mode, value, rounding);
      newCostById.set(p.id, next);
      newCostByName.set(p.name, next);
      if (next !== baseCost) {
        changes.push({
          id: p.id,
          name: p.name,
          category: p.category,
          provider: p.provider,
          oldCost: baseCost,
          newCost: next,
        });
      }
    }

    if (recalculateRecipes) {
      for (const p of products) {
        if (p.id == null || !Array.isArray(p.recipe) || p.recipe.length === 0) continue;
        const oldCost = Number(p.cost) || 0;
        const computed = roundMoney(
          p.recipe.reduce((acc, ing) => {
            const unitCost =
              (ing.ingredientId ? newCostById.get(ing.ingredientId) : undefined) ??
              newCostByName.get(ing.name) ??
              0;
            return acc + (Number(ing.quantity) || 0) * unitCost;
          }, 0)
        );
        if (computed !== oldCost) {
          changes.push({
            id: p.id,
            name: p.name,
            category: p.category,
            provider: p.provider,
            oldCost,
            newCost: computed,
            viaRecipe: true,
          });
        }
      }
    }

    return { changes, zeroSkipped, recipeSkipped };
  }

  for (const p of products) {
    if (p.id == null || !inScope(p)) continue;
    const oldPrice = Number(p.price) || 0;
    const oldTakeaway = Number(p.takeawayPrice) || 0;
    const updateSalon = target === 'both' || target === 'price';
    const updateTakeaway = target === 'both' || target === 'takeawayPrice';

    let newPrice = oldPrice;
    let newTakeaway = oldTakeaway;
    let skippedZero = false;

    if (updateSalon) {
      if (mode === 'percent' && oldPrice <= 0) {
        skippedZero = true;
      } else {
        newPrice = applyAdjustmentValue(oldPrice, mode, value, rounding);
      }
    }
    if (updateTakeaway) {
      if (mode === 'percent' && oldTakeaway <= 0) {
        skippedZero = true;
      } else {
        newTakeaway = applyAdjustmentValue(oldTakeaway, mode, value, rounding);
      }
    }

    const salonChanged = updateSalon && newPrice !== oldPrice;
    const takeawayChanged = updateTakeaway && newTakeaway !== oldTakeaway;

    if (!salonChanged && !takeawayChanged) {
      if (skippedZero) zeroSkipped++;
      continue;
    }

    changes.push({
      id: p.id,
      name: p.name,
      category: p.category,
      provider: p.provider,
      ...(salonChanged ? { oldPrice, newPrice } : {}),
      ...(takeawayChanged ? { oldTakeawayPrice: oldTakeaway, newTakeawayPrice: newTakeaway } : {}),
    });
  }

  return { changes, zeroSkipped, recipeSkipped };
}
