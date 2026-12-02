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
