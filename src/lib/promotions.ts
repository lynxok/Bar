import type { Product } from '../db/database';

export interface ComboItem {
  productId: number;
  quantity: number;
}

export interface PromotionRule {
  id?: number;
  type: 'happy_hour' | 'combo';
  name: string;
  active: boolean;
  daysOfWeek: number[]; // 0 (Dom) - 6 (Sáb)
  startTime: string;    // "HH:MM"
  endTime: string;      // "HH:MM"
  discountPct?: number;
  fixedPrice?: number;
  productIds?: number[];
  category?: string;
  comboItems?: ComboItem[];
  updatedAt?: string;
}

export interface PromotionalPriceResult {
  finalPrice: number;
  appliedRule: PromotionRule | null;
  discountAmount: number;
}

function parseTimeToMinutes(timeStr: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(timeStr.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/**
 * Checks whether a promotion rule is active at the given date/time.
 * Supports overnight time windows (e.g., 22:00 - 02:00).
 */
export function isRuleActiveAt(rule: PromotionRule, date: Date = new Date()): boolean {
  if (!rule.active) return false;
  if (!rule.daysOfWeek || rule.daysOfWeek.length === 0) return false;

  const startMinutes = parseTimeToMinutes(rule.startTime);
  const endMinutes = parseTimeToMinutes(rule.endTime);
  if (startMinutes === null || endMinutes === null) return false;

  const currentDay = date.getDay();
  const currentMinutes = date.getHours() * 60 + date.getMinutes();

  if (startMinutes <= endMinutes) {
    // Normal same-day window [start, end)
    return (
      rule.daysOfWeek.includes(currentDay) &&
      currentMinutes >= startMinutes &&
      currentMinutes < endMinutes
    );
  }

  // Overnight window (e.g., 22:00 -> 02:00)
  if (currentMinutes >= startMinutes) {
    return rule.daysOfWeek.includes(currentDay);
  }
  if (currentMinutes < endMinutes) {
    const yesterday = (currentDay + 6) % 7;
    return rule.daysOfWeek.includes(yesterday);
  }
  return false;
}

function ruleMatchesProduct(
  rule: PromotionRule,
  product: Pick<Product, 'id' | 'category'>
): boolean {
  const hasProductFilter = Boolean(rule.productIds && rule.productIds.length > 0);
  const hasCategoryFilter = Boolean(rule.category && rule.category.trim().length > 0);

  if (!hasProductFilter && !hasCategoryFilter) {
    return true;
  }
  if (hasProductFilter && product.id !== undefined && rule.productIds!.includes(product.id)) {
    return true;
  }
  if (hasCategoryFilter && rule.category === product.category) {
    return true;
  }
  return false;
}

/**
 * Resolves the best active Happy Hour promotional price for a product at a given date.
 */
export function resolvePromotionalPrice(
  product: Pick<Product, 'id' | 'category' | 'price'>,
  rules: PromotionRule[],
  date: Date = new Date()
): PromotionalPriceResult {
  const basePrice = Math.max(0, product.price);
  let bestPrice = basePrice;
  let appliedRule: PromotionRule | null = null;

  for (const rule of rules) {
    if (rule.type !== 'happy_hour') continue;
    if (!isRuleActiveAt(rule, date)) continue;
    if (!ruleMatchesProduct(rule, product)) continue;

    let candidate = basePrice;
    if (typeof rule.fixedPrice === 'number' && rule.fixedPrice >= 0) {
      candidate = Math.min(basePrice, rule.fixedPrice);
    } else if (typeof rule.discountPct === 'number' && rule.discountPct > 0) {
      const clampedPct = Math.min(100, rule.discountPct);
      candidate = Math.max(0, Math.round(basePrice * (1 - clampedPct / 100) * 100) / 100);
    }

    if (candidate < bestPrice) {
      bestPrice = candidate;
      appliedRule = rule;
    }
  }

  return {
    finalPrice: bestPrice,
    appliedRule,
    discountAmount: Math.max(0, Math.round((basePrice - bestPrice) * 100) / 100),
  };
}

/**
 * Expands a combo rule into its component product quantities for stock deduction or order prep.
 */
export function expandComboComponents(
  rule: PromotionRule,
  qty: number = 1
): ComboItem[] {
  if (rule.type !== 'combo' || !rule.comboItems || qty <= 0) {
    return [];
  }
  return rule.comboItems
    .filter((item) => item.quantity > 0)
    .map((item) => ({
      productId: item.productId,
      quantity: item.quantity * qty,
    }));
}
