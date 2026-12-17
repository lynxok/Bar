import { describe, expect, it } from 'vitest';
import type { Product } from '../../src/db/database';
import { planBulkPriceAdjustment } from '../../src/lib/stock';

const sampleProducts: Product[] = [
  { id: 1, name: 'Cerveza Quilmes', sku: 'QUI-1', category: 'Cervezas', provider: 'Quilmes', stock: 10, unit: 'Unidades', price: 2000, takeawayPrice: 1800, cost: 1000, status: 'active' },
  { id: 2, name: 'Cerveza Patagonia', sku: 'PAT-1', category: 'Cervezas', provider: 'quilmes', stock: 10, unit: 'Unidades', price: 2500, takeawayPrice: 2200, cost: 1200, status: 'active' },
  { id: 3, name: 'Coca-Cola 500ml', sku: 'COC-1', category: 'Gaseosas', provider: 'Coca-Cola', stock: 10, unit: 'Unidades', price: 1500, takeawayPrice: 1500, cost: 700, status: 'active' },
  { id: 4, name: 'Hamburguesa', sku: 'HAM-1', category: 'Cocina', stock: 5, unit: 'Unidades', price: 5000, takeawayPrice: 4500, cost: 1000, recipe: [{ ingredientId: 1, name: 'Cerveza Quilmes', quantity: 0.5, unit: 'Unidades' }], status: 'active' },
];

describe('planBulkPriceAdjustment', () => {
  it('ajusta por proveedor en porcentaje con redondeo a $50 (case-insensitive)', () => {
    const plan = planBulkPriceAdjustment(sampleProducts, {
      target: 'both',
      mode: 'percent',
      value: 15,
      scope: { type: 'provider', provider: 'QUILMES' },
      rounding: 50,
    });

    expect(plan.changes).toHaveLength(2);
    expect(plan.changes[0]).toMatchObject({ id: 1, oldPrice: 2000, newPrice: 2300, oldTakeawayPrice: 1800, newTakeawayPrice: 2050 });
    expect(plan.changes[1]).toMatchObject({ id: 2, oldPrice: 2500, newPrice: 2900, oldTakeawayPrice: 2200, newTakeawayPrice: 2550 });
  });

  it('ajusta por categoría en monto fijo ($)', () => {
    const plan = planBulkPriceAdjustment(sampleProducts, {
      target: 'price',
      mode: 'amount',
      value: 300,
      scope: { type: 'category', category: 'Cervezas' },
    });

    expect(plan.changes).toHaveLength(2);
    expect(plan.changes[0]).toMatchObject({ id: 1, oldPrice: 2000, newPrice: 2300 });
    expect(plan.changes[0].newTakeawayPrice).toBeUndefined();
    expect(plan.changes[1]).toMatchObject({ id: 2, oldPrice: 2500, newPrice: 2800 });
  });

  it('ajusta un producto individual y clampa descuentos en 0', () => {
    const plan = planBulkPriceAdjustment(sampleProducts, {
      target: 'takeawayPrice',
      mode: 'amount',
      value: -2000,
      scope: { type: 'single', id: 3 },
    });

    expect(plan.changes).toHaveLength(1);
    expect(plan.changes[0]).toMatchObject({ id: 3, oldTakeawayPrice: 1500, newTakeawayPrice: 0 });
  });

  it('ajusta costos y recalcula recetas cuando target es cost', () => {
    const plan = planBulkPriceAdjustment(sampleProducts, {
      target: 'cost',
      mode: 'percent',
      value: 20,
      scope: { type: 'single', id: 1 },
      recalculateRecipes: true,
    });

    expect(plan.changes).toHaveLength(2);
    expect(plan.changes[0]).toMatchObject({ id: 1, oldCost: 1000, newCost: 1200 });
    expect(plan.changes[1]).toMatchObject({ id: 4, oldCost: 1000, newCost: 600, viaRecipe: true });
  });
});
