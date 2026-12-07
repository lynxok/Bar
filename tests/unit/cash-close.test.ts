import { describe, it, expect } from 'vitest';
import { summarizeShift, sumByPaymentBucket, type CashMovement } from '../../src/lib/payments';

describe('cash-close: summarizeShift & sumByPaymentBucket', () => {
  it('excluye órdenes voided de ventas, propinas y efectivo esperado', () => {
    const orders = [
      { paymentMethod: 'Efectivo', total: 1000, tip: 100, status: 'closed', closedBy: 'Ana' },
      { paymentMethod: 'Efectivo', total: 500, tip: 50, status: 'voided', closedBy: 'Ana' },
      { paymentMethod: 'Tarjeta', total: 2000, tip: 200, status: 'closed', closedBy: 'Luis' },
    ];
    const bucket = sumByPaymentBucket(orders);
    expect(bucket).toEqual({ cash: 1000, card: 2000, transfer: 0 });

    const summary = summarizeShift(orders, 500);
    expect(summary.sales.cash).toBe(1000);
    expect(summary.tips.total).toBe(300);
    expect(summary.tips.cash).toBe(100);
    expect(summary.expectedCash).toBe(500 + 1000 + 100);
  });

  it('refleja cashMovements (ingresos y retiros) en expectedCash', () => {
    const orders = [{ paymentMethod: 'Efectivo', total: 1000, tip: 0, status: 'closed' }];
    const movements: CashMovement[] = [
      { id: '1', type: 'out', amount: 300, reason: 'Pago hielo', user: 'Cajero', timestamp: '2026-01-01T12:00:00Z' },
      { id: '2', type: 'in', amount: 150, reason: 'Cambio', user: 'Cajero', timestamp: '2026-01-01T13:00:00Z' },
    ];
    const summary = summarizeShift(orders, 500, movements);
    expect(summary.movementsNet).toBe(-150);
    expect(summary.expectedCash).toBe(500 + 1000 - 150);
  });

  it('desglosa propinas por mozo (closedBy)', () => {
    const orders = [
      { paymentMethod: 'Efectivo', total: 1000, tip: 100, status: 'closed', closedBy: 'Ana' },
      { paymentMethod: 'Tarjeta', total: 2000, tip: 250, status: 'closed', closedBy: 'Ana' },
      { paymentMethod: 'Transferencia', total: 1500, tip: 150, status: 'closed', closedBy: 'Luis' },
    ];
    const summary = summarizeShift(orders, 0);
    expect(summary.tipsByWaiter['Ana']).toEqual({ cash: 100, card: 250, transfer: 0, total: 350 });
    expect(summary.tipsByWaiter['Luis']).toEqual({ cash: 0, card: 0, transfer: 150, total: 150 });
  });
});
