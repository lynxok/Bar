import { describe, it, expect } from 'vitest';
import {
  isRuleActiveAt,
  resolvePromotionalPrice,
  expandComboComponents,
  type PromotionRule,
} from '../../src/lib/promotions';

describe('promotions', () => {
  const normalRule: PromotionRule = {
    id: 1,
    type: 'happy_hour',
    name: 'After Office',
    active: true,
    daysOfWeek: [5], // Viernes
    startTime: '18:00',
    endTime: '21:00',
    discountPct: 25,
    category: 'Cervezas',
  };

  const overnightRule: PromotionRule = {
    id: 2,
    type: 'happy_hour',
    name: 'Trasnoche',
    active: true,
    daysOfWeek: [5], // Viernes 22:00 -> Sábado 02:00
    startTime: '22:00',
    endTime: '02:00',
    fixedPrice: 3000,
    productIds: [10],
  };

  it('evaluates normal same-day windows accurately', () => {
    // Viernes 19:30 (2026-12-04 es viernes)
    expect(isRuleActiveAt(normalRule, new Date('2026-12-04T19:30:00'))).toBe(true);
    // Viernes 21:00 (fin exclusivo)
    expect(isRuleActiveAt(normalRule, new Date('2026-12-04T21:00:00'))).toBe(false);
    // Jueves 19:30 (día no incluido)
    expect(isRuleActiveAt(normalRule, new Date('2026-12-03T19:30:00'))).toBe(false);
  });

  it('evaluates overnight windows across midnight', () => {
    // Viernes 23:15 -> activo
    expect(isRuleActiveAt(overnightRule, new Date('2026-12-04T23:15:00'))).toBe(true);
    // Sábado 01:30 (pertenece al turno del viernes) -> activo
    expect(isRuleActiveAt(overnightRule, new Date('2026-12-05T01:30:00'))).toBe(true);
    // Sábado 02:00 -> inactivo
    expect(isRuleActiveAt(overnightRule, new Date('2026-12-05T02:00:00'))).toBe(false);
    // Viernes 01:30 (pertenece al jueves, que no está en daysOfWeek) -> inactivo
    expect(isRuleActiveAt(overnightRule, new Date('2026-12-04T01:30:00'))).toBe(false);
  });

  it('resolves the best promotional price among active rules', () => {
    const product = { id: 10, category: 'Cervezas', price: 5000 };
    const betterDiscount: PromotionRule = {
      ...normalRule,
      id: 3,
      discountPct: 50, // 2500 < 3000
    };

    const res = resolvePromotionalPrice(
      product,
      [normalRule, betterDiscount],
      new Date('2026-12-04T19:00:00')
    );

    expect(res.finalPrice).toBe(2500);
    expect(res.discountAmount).toBe(2500);
    expect(res.appliedRule?.id).toBe(3);
  });

  it('returns base price when no rule matches', () => {
    const product = { id: 99, category: 'Comidas', price: 8000 };
    const res = resolvePromotionalPrice(
      product,
      [normalRule, overnightRule],
      new Date('2026-12-04T19:00:00')
    );

    expect(res.finalPrice).toBe(8000);
    expect(res.discountAmount).toBe(0);
    expect(res.appliedRule).toBeNull();
  });

  it('expands combo components by quantity', () => {
    const combo: PromotionRule = {
      id: 4,
      type: 'combo',
      name: '2 Birras + Papas',
      active: true,
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      startTime: '00:00',
      endTime: '23:59',
      fixedPrice: 9500,
      comboItems: [
        { productId: 10, quantity: 2 },
        { productId: 20, quantity: 1 },
      ],
    };

    expect(expandComboComponents(combo, 3)).toEqual([
      { productId: 10, quantity: 6 },
      { productId: 20, quantity: 3 },
    ]);
    expect(expandComboComponents(normalRule, 2)).toEqual([]);
  });
});
