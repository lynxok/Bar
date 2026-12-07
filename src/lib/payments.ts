// Clasificación única de medios de pago para el cierre de caja.
export type PaymentBucket = 'cash' | 'card' | 'transfer';

/** Efectivo, tarjeta o digital (transferencia, QR, billetera, Mercado Pago). */
export function classifyPaymentMethod(method?: string): PaymentBucket {
  const m = (method || '').toLowerCase().trim();
  if (!m || m.includes('efectivo') || m === 'cash') return 'cash';
  if (m.includes('tarjeta') || m === 'card' || m.includes('débito') || m.includes('debito') || m.includes('crédito') || m.includes('credito')) return 'card';
  return 'transfer';
}

export interface CashMovement {
  id: string;
  type: 'in' | 'out';
  amount: number;
  reason: string;
  user: string;
  timestamp: string;
}

export function sumByPaymentBucket(orders: { paymentMethod?: string; total: number; status?: string }[]) {
  return orders.reduce((acc, o) => {
    if (o.status === 'voided') return acc;
    acc[classifyPaymentMethod(o.paymentMethod)] += o.total || 0;
    return acc;
  }, { cash: 0, card: 0, transfer: 0 });
}

/**
 * Resumen de caja de un turno. Las propinas se informan aparte; las propinas en efectivo
 * están físicamente en la caja, por eso se suman al efectivo esperado.
 * Excluye órdenes anuladas (`status === 'voided'`) e incluye movimientos intermedios de caja.
 */
export function summarizeShift(
  orders: { paymentMethod?: string; total: number; tip?: number; status?: string; closedBy?: string }[],
  initialCash: number,
  movements: CashMovement[] = []
) {
  const activeOrders = orders.filter(o => o.status !== 'voided');
  const sales = sumByPaymentBucket(activeOrders);
  const tips = { cash: 0, card: 0, transfer: 0, total: 0 };
  const tipsByWaiter: Record<string, { cash: number; card: number; transfer: number; total: number }> = {};

  for (const o of activeOrders) {
    const t = Number(o.tip) || 0;
    if (!t) continue;
    const bucket = classifyPaymentMethod(o.paymentMethod);
    tips[bucket] += t;
    tips.total += t;

    const waiter = o.closedBy?.trim() || 'Sin asignar';
    if (!tipsByWaiter[waiter]) {
      tipsByWaiter[waiter] = { cash: 0, card: 0, transfer: 0, total: 0 };
    }
    tipsByWaiter[waiter][bucket] += t;
    tipsByWaiter[waiter].total += t;
  }

  const movementsNet = movements.reduce((acc, m) => {
    const amt = Number(m.amount) || 0;
    return acc + (m.type === 'in' ? amt : -amt);
  }, 0);

  return {
    sales,
    tips,
    tipsByWaiter,
    movementsNet,
    expectedCash: initialCash + sales.cash + tips.cash + movementsNet,
  };
}
