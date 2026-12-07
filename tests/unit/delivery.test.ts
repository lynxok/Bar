import { describe, expect, it } from 'vitest';
import {
  calcDeliveryTotal,
  getNextDeliveryStatus,
  summarizeDeliveryOrders,
  type DeliveryOrder,
} from '../../src/lib/delivery';

describe('getNextDeliveryStatus', () => {
  it('follows takeaway flow skipping out_for_delivery', () => {
    expect(getNextDeliveryStatus('pending', 'takeaway')).toBe('preparing');
    expect(getNextDeliveryStatus('preparing', 'takeaway')).toBe('ready');
    expect(getNextDeliveryStatus('ready', 'takeaway')).toBe('delivered');
    expect(getNextDeliveryStatus('delivered', 'takeaway')).toBeNull();
    expect(getNextDeliveryStatus('cancelled', 'takeaway')).toBeNull();
  });

  it('follows delivery flow including out_for_delivery', () => {
    expect(getNextDeliveryStatus('pending', 'delivery')).toBe('preparing');
    expect(getNextDeliveryStatus('preparing', 'delivery')).toBe('ready');
    expect(getNextDeliveryStatus('ready', 'delivery')).toBe('out_for_delivery');
    expect(getNextDeliveryStatus('out_for_delivery', 'delivery')).toBe('delivered');
    expect(getNextDeliveryStatus('delivered', 'delivery')).toBeNull();
    expect(getNextDeliveryStatus('cancelled', 'delivery')).toBeNull();
  });
});

describe('calcDeliveryTotal', () => {
  it('uses takeawayPrice when present and falls back to price', () => {
    const res = calcDeliveryTotal(
      [
        { qty: 2, price: 5000, takeawayPrice: 4500 },
        { qty: 1, price: 3000 },
      ],
      1200
    );
    expect(res).toEqual({
      subtotal: 12000,
      deliveryFee: 1200,
      total: 13200,
    });
  });

  it('clamps negative quantities and deliveryFee to zero', () => {
    const res = calcDeliveryTotal([{ qty: -2, price: 1000 }], -500);
    expect(res).toEqual({ subtotal: 0, deliveryFee: 0, total: 0 });
  });
});

describe('summarizeDeliveryOrders', () => {
  const base: Omit<DeliveryOrder, 'id' | 'type' | 'status' | 'total'> = {
    customerName: 'Cliente',
    deliveryFee: 0,
    items: [],
    subtotal: 0,
    createdAt: '2026-01-01T12:00:00.000Z',
    updatedAt: '2026-01-01T12:00:00.000Z',
  };

  it('aggregates counts and excludes cancelled orders from revenue and active', () => {
    const orders: DeliveryOrder[] = [
      { ...base, id: 1, type: 'takeaway', status: 'pending', total: 4500 },
      { ...base, id: 2, type: 'delivery', status: 'out_for_delivery', total: 8000 },
      { ...base, id: 3, type: 'delivery', status: 'delivered', total: 6000 },
      { ...base, id: 4, type: 'takeaway', status: 'cancelled', total: 9999 },
    ];

    const summary = summarizeDeliveryOrders(orders);
    expect(summary.totalOrders).toBe(4);
    expect(summary.activeOrders).toBe(2);
    expect(summary.takeawayCount).toBe(2);
    expect(summary.deliveryCount).toBe(2);
    expect(summary.deliveredCount).toBe(1);
    expect(summary.cancelledCount).toBe(1);
    expect(summary.totalRevenue).toBe(18500);
    expect(summary.byStatus.pending).toBe(1);
    expect(summary.byStatus.out_for_delivery).toBe(1);
    expect(summary.byStatus.delivered).toBe(1);
    expect(summary.byStatus.cancelled).toBe(1);
  });
});
