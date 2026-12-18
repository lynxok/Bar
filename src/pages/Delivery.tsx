import { useMemo, useState, type FormEvent } from 'react';
import { filterKitchenItems } from '../lib/comandas';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowRight,
  Bike,
  CheckCircle2,
  MapPin,
  Minus,
  Package,
  Phone,
  Plus,
  ShoppingBag,
  Trash2,
  User,
  X,
  XCircle,
} from 'lucide-react';
import { db, type Product } from '../db/database';
import {
  calcDeliveryTotal,
  DELIVERY_STATUS_LABEL,
  getNextDeliveryStatus,
  summarizeDeliveryOrders,
  type DeliveryOrder,
  type DeliveryOrderItem,
  type DeliveryStatus,
  type DeliveryType,
} from '../lib/delivery';

const STATUS_BADGE_CLASS: Record<DeliveryStatus, string> = {
  pending: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  preparing: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  ready: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  out_for_delivery: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
  delivered: 'bg-zinc-700/40 text-zinc-300 border-zinc-600/40',
  cancelled: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
};

const ALL_STATUSES: DeliveryStatus[] = [
  'pending',
  'preparing',
  'ready',
  'out_for_delivery',
  'delivered',
  'cancelled',
];

function getDeliveryOrdersTable() {
  return (db as unknown as { table: (name: string) => any }).table('deliveryOrders');
}

export default function Delivery() {
  const [typeFilter, setTypeFilter] = useState<'all' | DeliveryType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | DeliveryStatus>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [dbError, setDbError] = useState('');

  // Form state
  const [orderType, setOrderType] = useState<DeliveryType>('takeaway');
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [driverName, setDriverName] = useState('');
  const [deliveryFee, setDeliveryFee] = useState('0');
  const [notes, setNotes] = useState('');
  const [sendToKitchen, setSendToKitchen] = useState(true);
  const [cart, setCart] = useState<DeliveryOrderItem[]>([]);
  const [productSearch, setProductSearch] = useState('');
  const [formError, setFormError] = useState('');

  const orders =
    useLiveQuery(async () => {
      try {
        const rows = (await getDeliveryOrdersTable().toArray()) as DeliveryOrder[];
        return rows.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      } catch {
        return [] as DeliveryOrder[];
      }
    }, []) || [];

  const products =
    useLiveQuery(async () => {
      try {
        return (await db.products.toArray()) as Product[];
      } catch {
        return [] as Product[];
      }
    }, []) || [];

  const summary = useMemo(() => summarizeDeliveryOrders(orders), [orders]);

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (typeFilter !== 'all' && o.type !== typeFilter) return false;
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      return true;
    });
  }, [orders, typeFilter, statusFilter]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return products
      .filter((p) => p.status !== 'inactive')
      .filter((p) => !q || p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q));
  }, [products, productSearch]);

  const feeNumber = orderType === 'delivery' ? Math.max(0, Number(deliveryFee) || 0) : 0;
  const totals = useMemo(() => calcDeliveryTotal(cart, feeNumber), [cart, feeNumber]);

  const resetForm = () => {
    setOrderType('takeaway');
    setCustomerName('');
    setPhone('');
    setAddress('');
    setDriverName('');
    setDeliveryFee('0');
    setNotes('');
    setSendToKitchen(true);
    setCart([]);
    setProductSearch('');
    setFormError('');
  };

  const addProductToCart = (product: Product) => {
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.productId === product.id && i.name === product.name);
      if (idx >= 0) {
        return prev.map((item, i) => (i === idx ? { ...item, qty: item.qty + 1 } : item));
      }
      return [
        ...prev,
        {
          productId: product.id,
          name: product.name,
          qty: 1,
          price: product.price,
          takeawayPrice: product.takeawayPrice > 0 ? product.takeawayPrice : product.price,
        },
      ];
    });
  };

  const updateCartQty = (index: number, delta: number) => {
    setCart((prev) =>
      prev
        .map((item, i) => (i === index ? { ...item, qty: item.qty + delta } : item))
        .filter((item) => item.qty > 0)
    );
  };

  const handleCreateOrder = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    setDbError('');

    if (!customerName.trim()) {
      setFormError('Ingresá el nombre del cliente.');
      return;
    }
    if (orderType === 'delivery' && !address.trim()) {
      setFormError('Ingresá la dirección para envíos a domicilio.');
      return;
    }
    if (cart.length === 0) {
      setFormError('Agregá al menos un producto al pedido.');
      return;
    }

    const now = new Date().toISOString();
    let comandaId: number | undefined;

    if (sendToKitchen) {
      const kitchenCart = filterKitchenItems(cart as any[], products);
      if (kitchenCart.length > 0) {
        try {
          const id = await db.comandas.add({
            tableId: orderType === 'takeaway' ? 'TAKEAWAY' : 'DELIVERY',
            items: kitchenCart.map((i) => ({
              name: i.name,
              qty: i.qty,
              price: (i.takeawayPrice && i.takeawayPrice > 0) ? i.takeawayPrice : i.price,
              notes: i.notes,
            })),
            status: 'pending',
            timestamp: now,
          });
          comandaId = Number(id);
        } catch {
          // Non-blocking if comandas table is unavailable
        }
      }
    }

    const newOrder: DeliveryOrder = {
      type: orderType,
      status: 'pending',
      customerName: customerName.trim(),
      phone: phone.trim() || undefined,
      address: orderType === 'delivery' ? address.trim() : undefined,
      driverName: orderType === 'delivery' && driverName.trim() ? driverName.trim() : undefined,
      deliveryFee: totals.deliveryFee,
      items: cart,
      subtotal: totals.subtotal,
      total: totals.total,
      notes: notes.trim() || undefined,
      comandaId,
      createdAt: now,
      updatedAt: now,
    };

    try {
      await getDeliveryOrdersTable().add(newOrder);
      resetForm();
      setModalOpen(false);
    } catch {
      setFormError('No se pudo guardar: la tabla deliveryOrders aún no está disponible.');
    }
  };

  const handleAdvanceStatus = async (order: DeliveryOrder) => {
    if (!order.id) return;
    const next = getNextDeliveryStatus(order.status, order.type);
    if (!next) return;
    setDbError('');
    try {
      await getDeliveryOrdersTable().update(order.id, {
        status: next,
        updatedAt: new Date().toISOString(),
      });
    } catch {
      setDbError('No se pudo actualizar el estado en deliveryOrders.');
    }
  };

  const handleCancelOrder = async (order: DeliveryOrder) => {
    if (!order.id || order.status === 'delivered' || order.status === 'cancelled') return;
    setDbError('');
    try {
      await getDeliveryOrdersTable().update(order.id, {
        status: 'cancelled',
        updatedAt: new Date().toISOString(),
      });
    } catch {
      setDbError('No se pudo cancelar el pedido en deliveryOrders.');
    }
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 p-4 md:p-6 space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-zinc-800 pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-100">
            Takeaway &amp; Delivery
          </h1>
          <p className="text-sm text-zinc-400">
            Gestión de pedidos para retirar y envíos a domicilio
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            resetForm();
            setModalOpen(true);
          }}
          aria-label="Nuevo pedido"
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold px-4 py-2.5 min-h-[44px] min-w-[44px] transition-colors"
        >
          <Plus className="w-5 h-5" />
          <span>Nuevo pedido</span>
        </button>
      </header>

      {dbError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
        >
          {dbError}
        </div>
      )}

      {/* Summary KPIs */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
          <div className="text-xs uppercase tracking-wider text-zinc-400">Activos</div>
          <div className="mt-1 text-2xl font-bold text-amber-400">{summary.activeOrders}</div>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
          <div className="text-xs uppercase tracking-wider text-zinc-400">Takeaway</div>
          <div className="mt-1 text-2xl font-bold text-zinc-100">{summary.takeawayCount}</div>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
          <div className="text-xs uppercase tracking-wider text-zinc-400">Delivery</div>
          <div className="mt-1 text-2xl font-bold text-zinc-100">{summary.deliveryCount}</div>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
          <div className="text-xs uppercase tracking-wider text-zinc-400">Facturación</div>
          <div className="mt-1 text-2xl font-bold text-emerald-400">
            ${summary.totalRevenue.toLocaleString('es-AR')}
          </div>
        </div>
      </section>

      {/* Filters */}
      <section className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por tipo">
          {(
            [
              { id: 'all', label: 'Todos' },
              { id: 'takeaway', label: 'Takeaway' },
              { id: 'delivery', label: 'Delivery' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTypeFilter(t.id)}
              aria-label={`Filtrar por ${t.label}`}
              className={`px-4 py-2 rounded-lg text-sm font-medium min-h-[44px] min-w-[44px] border transition-colors ${
                typeFilter === t.id
                  ? 'bg-amber-500 text-zinc-950 border-amber-500'
                  : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-zinc-700'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por estado">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            aria-label="Todos los estados"
            className={`px-3 py-2 rounded-lg text-xs font-medium min-h-[44px] min-w-[44px] border transition-colors ${
              statusFilter === 'all'
                ? 'bg-zinc-100 text-zinc-950 border-zinc-100'
                : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:border-zinc-700'
            }`}
          >
            Todos ({orders.length})
          </button>
          {ALL_STATUSES.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              aria-label={`Estado ${DELIVERY_STATUS_LABEL[st]}`}
              className={`px-3 py-2 rounded-lg text-xs font-medium min-h-[44px] min-w-[44px] border transition-colors ${
                statusFilter === st
                  ? 'bg-zinc-100 text-zinc-950 border-zinc-100'
                  : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:border-zinc-700'
              }`}
            >
              {DELIVERY_STATUS_LABEL[st]} ({summary.byStatus[st]})
            </button>
          ))}
        </div>
      </section>

      {/* Orders Grid */}
      {filteredOrders.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-10 text-center">
          <Package className="w-10 h-10 text-zinc-500 mx-auto mb-3" />
          <p className="text-zinc-300 font-medium">No hay pedidos para mostrar</p>
          <p className="text-sm text-zinc-500 mt-1">
            Creá un nuevo pedido de Takeaway o Delivery para comenzar.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredOrders.map((order) => {
            const nextStatus = getNextDeliveryStatus(order.status, order.type);
            return (
              <article
                key={order.id ?? `${order.customerName}-${order.createdAt}`}
                className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-zinc-800 text-amber-400">
                        {order.type === 'delivery' ? (
                          <Bike className="w-5 h-5" />
                        ) : (
                          <ShoppingBag className="w-5 h-5" />
                        )}
                      </span>
                      <div>
                        <h2 className="font-semibold text-zinc-100 leading-tight">
                          {order.customerName}
                        </h2>
                        <span className="text-xs text-zinc-400 uppercase tracking-wide">
                          {order.type === 'delivery' ? 'Delivery' : 'Takeaway'}
                          {order.id ? ` #${order.id}` : ''}
                        </span>
                      </div>
                    </div>
                    <span
                      className={`text-xs font-medium px-2.5 py-1 rounded-full border ${
                        STATUS_BADGE_CLASS[order.status]
                      }`}
                    >
                      {DELIVERY_STATUS_LABEL[order.status]}
                    </span>
                  </div>

                  <div className="space-y-1 text-xs text-zinc-400">
                    {order.phone && (
                      <div className="flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5 text-zinc-500" />
                        <span>{order.phone}</span>
                      </div>
                    )}
                    {order.address && (
                      <div className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-zinc-500" />
                        <span>{order.address}</span>
                      </div>
                    )}
                    {order.driverName && (
                      <div className="flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-zinc-500" />
                        <span>Repartidor: {order.driverName}</span>
                      </div>
                    )}
                  </div>

                  <ul className="border-t border-zinc-800 pt-2 space-y-1 text-sm">
                    {order.items.map((item, idx) => (
                      <li key={idx} className="flex justify-between text-zinc-300">
                        <span>
                          {item.qty}x {item.name}
                        </span>
                        <span className="text-zinc-400">
                          ${(((item.takeawayPrice && item.takeawayPrice > 0) ? item.takeawayPrice : item.price) * item.qty).toLocaleString('es-AR')}
                        </span>
                      </li>
                    ))}
                    {order.deliveryFee > 0 && (
                      <li className="flex justify-between text-xs text-zinc-400 pt-1">
                        <span>Envío</span>
                        <span>${order.deliveryFee.toLocaleString('es-AR')}</span>
                      </li>
                    )}
                  </ul>
                </div>

                <div className="border-t border-zinc-800 pt-3 flex items-center justify-between gap-2">
                  <div className="text-lg font-bold text-zinc-100">
                    ${order.total.toLocaleString('es-AR')}
                  </div>
                  <div className="flex items-center gap-2">
                    {order.status !== 'delivered' && order.status !== 'cancelled' && (
                      <button
                        type="button"
                        onClick={() => handleCancelOrder(order)}
                        aria-label={`Cancelar pedido de ${order.customerName}`}
                        className="inline-flex items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-rose-500/20 hover:border-rose-500/40 text-zinc-300 hover:text-rose-200 min-h-[44px] min-w-[44px] px-3 transition-colors"
                      >
                        <XCircle className="w-4 h-4" />
                      </button>
                    )}
                    {nextStatus ? (
                      <button
                        type="button"
                        onClick={() => handleAdvanceStatus(order)}
                        aria-label={`Avanzar a ${DELIVERY_STATUS_LABEL[nextStatus]}`}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-sm min-h-[44px] min-w-[44px] px-3.5 transition-colors"
                      >
                        <span>{DELIVERY_STATUS_LABEL[nextStatus]}</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs text-zinc-500 px-2">
                        <CheckCircle2 className="w-4 h-4" />
                        Finalizado
                      </span>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* New Order Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Nuevo pedido"
        >
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-900 p-5 md:p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <h2 className="text-lg font-bold text-zinc-100">Nuevo pedido</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Cerrar modal"
                className="inline-flex items-center justify-center rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 min-h-[44px] min-w-[44px]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateOrder} className="space-y-4">
              {formError && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-200"
                >
                  {formError}
                </div>
              )}

              {/* Type toggle */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setOrderType('takeaway')}
                  aria-label="Tipo Takeaway"
                  className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 min-h-[44px] font-medium ${
                    orderType === 'takeaway'
                      ? 'bg-amber-500 text-zinc-950 border-amber-500'
                      : 'bg-zinc-950 text-zinc-300 border-zinc-800'
                  }`}
                >
                  <ShoppingBag className="w-4 h-4" />
                  Takeaway
                </button>
                <button
                  type="button"
                  onClick={() => setOrderType('delivery')}
                  aria-label="Tipo Delivery"
                  className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 min-h-[44px] font-medium ${
                    orderType === 'delivery'
                      ? 'bg-amber-500 text-zinc-950 border-amber-500'
                      : 'bg-zinc-950 text-zinc-300 border-zinc-800'
                  }`}
                >
                  <Bike className="w-4 h-4" />
                  Delivery
                </button>
              </div>

              {/* Customer fields */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <label className="block space-y-1 text-sm">
                  <span className="text-zinc-400">Cliente *</span>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Nombre del cliente"
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-zinc-100 min-h-[44px]"
                  />
                </label>
                <label className="block space-y-1 text-sm">
                  <span className="text-zinc-400">Teléfono</span>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="11 5555-0000"
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-zinc-100 min-h-[44px]"
                  />
                </label>
              </div>

              {orderType === 'delivery' && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <label className="block space-y-1 text-sm md:col-span-2">
                    <span className="text-zinc-400">Dirección *</span>
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Calle, altura, piso/depto"
                      className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-zinc-100 min-h-[44px]"
                    />
                  </label>
                  <label className="block space-y-1 text-sm">
                    <span className="text-zinc-400">Repartidor</span>
                    <input
                      type="text"
                      value={driverName}
                      onChange={(e) => setDriverName(e.target.value)}
                      placeholder="Opcional"
                      className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-zinc-100 min-h-[44px]"
                    />
                  </label>
                  <label className="block space-y-1 text-sm">
                    <span className="text-zinc-400">Costo de envío ($)</span>
                    <input
                      type="number"
                      min="0"
                      value={deliveryFee}
                      onChange={(e) => setDeliveryFee(e.target.value)}
                      className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-zinc-100 min-h-[44px]"
                    />
                  </label>
                </div>
              )}

              {/* Product picker */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-zinc-300">Productos</span>
                  <input
                    type="search"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Buscar producto..."
                    aria-label="Buscar producto"
                    className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-sm text-zinc-100 min-h-[44px]"
                  />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-40 overflow-y-auto pr-1">
                  {filteredProducts.map((p) => (
                    <button
                      key={p.id ?? p.sku}
                      type="button"
                      onClick={() => addProductToCart(p)}
                      aria-label={`Agregar ${p.name}`}
                      className="text-left rounded-lg border border-zinc-800 bg-zinc-950 hover:border-amber-500/50 p-2.5 min-h-[44px] transition-colors"
                    >
                      <div className="text-sm font-medium text-zinc-100 truncate">{p.name}</div>
                      <div className="text-xs text-amber-400">
                        ${(p.takeawayPrice > 0 ? p.takeawayPrice : p.price).toLocaleString('es-AR')}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Cart */}
              {cart.length > 0 && (
                <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3 space-y-2">
                  {cart.map((item, idx) => (
                    <div key={idx} className="flex items-center justify-between gap-2 text-sm">
                      <span className="text-zinc-200 truncate flex-1">{item.name}</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => updateCartQty(idx, -1)}
                          aria-label={`Restar ${item.name}`}
                          className="inline-flex items-center justify-center rounded-md bg-zinc-800 text-zinc-200 min-h-[44px] min-w-[44px]"
                        >
                          {item.qty === 1 ? (
                            <Trash2 className="w-4 h-4 text-rose-400" />
                          ) : (
                            <Minus className="w-4 h-4" />
                          )}
                        </button>
                        <span className="w-8 text-center font-medium">{item.qty}</span>
                        <button
                          type="button"
                          onClick={() => updateCartQty(idx, 1)}
                          aria-label={`Sumar ${item.name}`}
                          className="inline-flex items-center justify-center rounded-md bg-zinc-800 text-zinc-200 min-h-[44px] min-w-[44px]"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <label className="flex items-center gap-2 text-sm text-zinc-300 cursor-pointer min-h-[44px]">
                <input
                  type="checkbox"
                  checked={sendToKitchen}
                  onChange={(e) => setSendToKitchen(e.target.checked)}
                  className="w-4 h-4 accent-amber-500"
                />
                <span>Crear comanda en cocina</span>
              </label>

              <div className="flex items-center justify-between border-t border-zinc-800 pt-4">
                <div>
                  <div className="text-xs text-zinc-400">Total</div>
                  <div className="text-xl font-bold text-amber-400">
                    ${totals.total.toLocaleString('es-AR')}
                  </div>
                </div>
                <button
                  type="submit"
                  aria-label="Confirmar pedido"
                  className="rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold px-6 py-2.5 min-h-[44px] min-w-[44px]"
                >
                  Confirmar pedido
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
