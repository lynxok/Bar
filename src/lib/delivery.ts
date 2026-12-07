export type DeliveryType = 'takeaway' | 'delivery';

export type DeliveryStatus =
  | 'pending'
  | 'preparing'
  | 'ready'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled';

export interface DeliveryOrderItem {
  productId?: number;
  name: string;
  qty: number;
  price: number;
  takeawayPrice?: number;
  notes?: string;
}

export interface DeliveryOrder {
  id?: number;
  type: DeliveryType;
  status: DeliveryStatus;
  customerName: string;
  phone?: string;
  address?: string;
  driverName?: string;
  deliveryFee: number;
  items: DeliveryOrderItem[];
  subtotal: number;
  total: number;
  notes?: string;
  comandaId?: number;
  createdAt: string;
  updatedAt: string;
}

export interface DeliverySummary {
  totalOrders: number;
  activeOrders: number;
  takeawayCount: number;
  deliveryCount: number;
  deliveredCount: number;
  cancelledCount: number;
  totalRevenue: number;
  byStatus: Record<DeliveryStatus, number>;
}

export const DELIVERY_STATUS_LABEL: Record<DeliveryStatus, string> = {
  pending: 'Pendiente',
  preparing: 'Preparando',
  ready: 'Listo',
  out_for_delivery: 'En camino',
  delivered: 'Entregado',
  cancelled: 'Cancelado',
};

const TAKEAWAY_FLOW: Record<DeliveryStatus, DeliveryStatus | null> = {
  pending: 'preparing',
  preparing: 'ready',
  ready: 'delivered',
  out_for_delivery: 'delivered',
  delivered: null,
  cancelled: null,
};

const DELIVERY_FLOW: Record<DeliveryStatus, DeliveryStatus | null> = {
  pending: 'preparing',
  preparing: 'ready',
  ready: 'out_for_delivery',
  out_for_delivery: 'delivered',
  delivered: null,
  cancelled: null,
};

/** Returns the next status in the workflow for a given order type, or null if terminal. */
export function getNextDeliveryStatus(
  status: DeliveryStatus,
  type: DeliveryType
): DeliveryStatus | null {
  return type === 'takeaway' ? TAKEAWAY_FLOW[status] : DELIVERY_FLOW[status];
}

/** Calculates subtotal, deliveryFee, and total using takeawayPrice ?? price per item. */
export function calcDeliveryTotal(
  items: Array<Pick<DeliveryOrderItem, 'qty' | 'price' | 'takeawayPrice'>>,
  deliveryFee = 0
): { subtotal: number; deliveryFee: number; total: number } {
  const subtotal = items.reduce((acc, item) => {
    const unitPrice = item.takeawayPrice ?? item.price;
    const qty = Math.max(0, item.qty || 0);
    return acc + Math.max(0, unitPrice || 0) * qty;
  }, 0);
  const fee = Math.max(0, deliveryFee || 0);
  return {
    subtotal,
    deliveryFee: fee,
    total: subtotal + fee,
  };
}

/** Summarizes a list of delivery/takeaway orders by type, status, and non-cancelled revenue. */
export function summarizeDeliveryOrders(orders: DeliveryOrder[]): DeliverySummary {
  const byStatus: Record<DeliveryStatus, number> = {
    pending: 0,
    preparing: 0,
    ready: 0,
    out_for_delivery: 0,
    delivered: 0,
    cancelled: 0,
  };

  let activeOrders = 0;
  let takeawayCount = 0;
  let deliveryCount = 0;
  let totalRevenue = 0;

  for (const order of orders) {
    byStatus[order.status] = (byStatus[order.status] || 0) + 1;
    if (order.type === 'takeaway') takeawayCount += 1;
    else deliveryCount += 1;

    if (order.status !== 'cancelled') {
      totalRevenue += order.total || 0;
      if (order.status !== 'delivered') {
        activeOrders += 1;
      }
    }
  }

  return {
    totalOrders: orders.length,
    activeOrders,
    takeawayCount,
    deliveryCount,
    deliveredCount: byStatus.delivered,
    cancelledCount: byStatus.cancelled,
    totalRevenue,
    byStatus,
  };
}
