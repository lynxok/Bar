import React, { useMemo, useState } from 'react';
import { X, History, Receipt, ChefHat, Edit2, Ban, Lock, ChevronDown, ChevronRight } from 'lucide-react';
import { useStore } from '../../contexts/StoreContext';
import { getStoredUser, verifyUserPassword } from '../../lib/auth';
import { updateOrderPayment, voidOrder } from '../../services/sales';
import { formatMoney } from '../../lib/format';
import { useToast } from '../../components/ui/Toast';
import { Button } from '../../components/ui/Button';

interface TableHistoryModalProps {
  tableId: string;
  tableLabel: string;
  onClose: () => void;
}

type HistoryEvent =
  | { kind: 'order'; id: number; timestamp: string; order: any }
  | { kind: 'comanda'; id: number; timestamp: string; comanda: any };

const COMANDA_LABELS: Record<string, string> = {
  pending: 'Pendiente',
  preparing: 'En preparación',
  ready: 'Lista',
  delivered: 'Entregada',
};

export function TableHistoryModal({ tableId, tableLabel, onClose }: TableHistoryModalProps) {
  const { orders = [], comandas = [], activeShift } = useStore();
  const { showToast } = useToast();
  const currentUser = getStoredUser();

  const canEditOrder = ['Superadmin', 'Admin', 'Encargado', 'Cajero'].includes(currentUser?.role || '');
  const canVoid = ['Superadmin', 'Admin', 'Encargado'].includes(currentUser?.role || '');

  const [expandedOrderIds, setExpandedOrderIds] = useState<Record<number, boolean>>({});
  const [editingOrder, setEditingOrder] = useState<{
    id: number;
    paymentMethod: string;
    tip: string;
    password: string;
  } | null>(null);
  const [voidingOrder, setVoidingOrder] = useState<{
    id: number;
    reason: string;
    password: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const periodStart = useMemo(() => {
    if (activeShift?.startTime) return new Date(activeShift.startTime);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return today;
  }, [activeShift?.startTime]);

  const periodLabel = activeShift?.startTime ? 'Turno abierto' : 'Hoy';

  const events = useMemo<HistoryEvent[]>(() => {
    const startMs = periodStart.getTime();
    const list: HistoryEvent[] = [];

    for (const o of orders) {
      if (o.tableId !== tableId || o.id == null) continue;
      if (new Date(o.timestamp).getTime() < startMs) continue;
      list.push({ kind: 'order', id: o.id, timestamp: o.timestamp, order: o });
    }

    for (const c of comandas) {
      if (c.tableId !== tableId || c.id == null) continue;
      if (new Date(c.timestamp).getTime() < startMs) continue;
      list.push({ kind: 'comanda', id: c.id, timestamp: c.timestamp, comanda: c });
    }

    return list.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }, [orders, comandas, tableId, periodStart]);

  const toggleExpand = (id: number) => {
    setExpandedOrderIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleConfirmEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOrder) return;
    if (!currentUser?.name) {
      showToast('No se pudo identificar el usuario logueado.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const auth = await verifyUserPassword(currentUser.name, editingOrder.password);
      if (!auth.ok) {
        showToast(auth.error || 'Contraseña incorrecta.', 'error');
        return;
      }
      await updateOrderPayment(
        editingOrder.id,
        {
          paymentMethod: editingOrder.paymentMethod,
          tip: Math.max(0, Number(editingOrder.tip) || 0),
        },
        currentUser
      );
      showToast(`Venta #${editingOrder.id} actualizada.`, 'success');
      setEditingOrder(null);
    } catch (err: any) {
      showToast(err?.message || 'Error al actualizar la venta.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmVoid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidingOrder) return;
    if (!currentUser?.name) {
      showToast('No se pudo identificar el usuario logueado.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const auth = await verifyUserPassword(currentUser.name, voidingOrder.password);
      if (!auth.ok) {
        showToast(auth.error || 'Contraseña incorrecta.', 'error');
        return;
      }
      await voidOrder(voidingOrder.id, voidingOrder.reason, currentUser);
      showToast(`Venta #${voidingOrder.id} anulada.`, 'success');
      setVoidingOrder(null);
    } catch (err: any) {
      showToast(err?.message || 'Error al anular la venta.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const formatTime = (iso: string) =>
    new Date(iso).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="fixed inset-0 z-[90] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[var(--bg-surface)] border border-slate-200 dark:border-white/10 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-white/10 flex items-center justify-between bg-slate-50 dark:bg-white/[0.02]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-brand/10 text-brand dark:bg-emerald-500/15 dark:text-emerald-400 flex items-center justify-center">
              <History className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-zinc-100">
                Historial · {tableLabel}
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Período: {periodLabel} · {events.length} {events.length === 1 ? 'evento' : 'eventos'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar historial"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-white/10 dark:text-zinc-400"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-3">
          {events.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-zinc-400 text-center py-10">
              No hay movimientos registrados para esta mesa en el período actual ({periodLabel.toLowerCase()}).
            </p>
          ) : (
            events.map((ev) => {
              if (ev.kind === 'comanda') {
                const c = ev.comanda;
                const items = Array.isArray(c.items) ? c.items : [];
                return (
                  <div
                    key={`cmd-${ev.id}`}
                    className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-zinc-100">
                        <ChefHat className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                        <span>Comanda #{c.id}</span>
                        <span className="text-xs font-normal text-slate-500 dark:text-zinc-400">
                          {formatTime(ev.timestamp)}
                        </span>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                        {COMANDA_LABELS[c.status] || c.status}
                      </span>
                    </div>
                    {items.length > 0 && (
                      <ul className="text-xs text-slate-600 dark:text-zinc-300 space-y-0.5 pl-6">
                        {items.map((it: any, idx: number) => (
                          <li key={idx}>
                            {it.quantity || it.qty || 1}x {it.name}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              }

              const o = ev.order;
              const isVoided = o.status === 'voided';
              const isExpanded = !!expandedOrderIds[ev.id];
              const items = Array.isArray(o.items) ? o.items : [];

              return (
                <div
                  key={`ord-${ev.id}`}
                  className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.02] space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => toggleExpand(ev.id)}
                      className="flex items-center gap-2 text-left text-sm font-semibold text-slate-800 dark:text-zinc-100 cursor-pointer"
                    >
                      {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                      <Receipt className="w-4 h-4 text-brand dark:text-emerald-400" />
                      <span>Venta #{o.id}</span>
                      <span className="text-xs font-normal text-slate-500 dark:text-zinc-400">
                        {formatTime(ev.timestamp)} · {o.paymentMethod || 'Efectivo'}
                      </span>
                    </button>

                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900 dark:text-zinc-100 tabular-nums">
                        {formatMoney(o.total || 0)}
                      </span>
                      {(Number(o.tip) || 0) > 0 && (
                        <span className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
                          +{formatMoney(Number(o.tip))} propina
                        </span>
                      )}
                      {isVoided ? (
                        <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
                          Anulada
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                          Cobrada
                        </span>
                      )}
                    </div>
                  </div>

                  {o.closedBy && (
                    <p className="text-xs text-slate-500 dark:text-zinc-400 pl-6">
                      Cobró: {o.closedBy}
                      {(Number(o.discountPct) || 0) > 0 && ` · Descuento ${o.discountPct}%`}
                    </p>
                  )}

                  {isExpanded && items.length > 0 && (
                    <div className="pl-6 pt-1 space-y-1 border-t border-slate-100 dark:border-white/10 text-xs text-slate-600 dark:text-zinc-300">
                      {items.map((it: any, idx: number) => (
                        <div key={idx} className="flex justify-between">
                          <span>
                            {it.quantity || it.qty || 1}x {it.name}
                          </span>
                          <span className="tabular-nums">
                            {formatMoney((Number(it.price) || 0) * (Number(it.quantity || it.qty) || 1))}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {!isVoided && (canEditOrder || canVoid) && (
                    <div className="flex justify-end gap-2 pt-1">
                      {canEditOrder && (
                        <Button
                          variant="outline"
                          onClick={() =>
                            setEditingOrder({
                              id: ev.id,
                              paymentMethod: o.paymentMethod || 'Efectivo',
                              tip: String(Number(o.tip) || 0),
                              password: '',
                            })
                          }
                          className="text-xs"
                        >
                          <Edit2 className="w-3.5 h-3.5 mr-1" /> Editar pago
                        </Button>
                      )}
                      {canVoid && (
                        <Button
                          variant="outline"
                          onClick={() => setVoidingOrder({ id: ev.id, reason: '', password: '' })}
                          className="text-xs text-rose-600 border-rose-200 hover:bg-rose-50 dark:border-rose-900/40"
                        >
                          <Ban className="w-3.5 h-3.5 mr-1" /> Anular
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {editingOrder && (
        <div className="fixed inset-0 z-[100] bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmEdit}
            className="bg-white dark:bg-[var(--bg-surface)] border border-slate-200 dark:border-white/10 rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4"
          >
            <h3 className="text-lg font-bold text-slate-900 dark:text-zinc-100">
              Editar pago · Venta #{editingOrder.id}
            </h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-500 dark:text-zinc-400 uppercase mb-1">
                  Método de pago
                </label>
                <select
                  value={editingOrder.paymentMethod}
                  onChange={(e) => setEditingOrder({ ...editingOrder, paymentMethod: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-zinc-900 text-sm"
                >
                  {['Efectivo', 'Tarjeta', 'Transferencia', 'Mercado Pago'].map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 dark:text-zinc-400 uppercase mb-1">
                  Propina ($)
                </label>
                <input
                  type="number"
                  min={0}
                  value={editingOrder.tip}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => setEditingOrder({ ...editingOrder, tip: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-zinc-900 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 dark:text-zinc-400 uppercase mb-1">
                  <Lock className="w-3 h-3 inline mr-1" />
                  Contraseña de {currentUser?.name || 'usuario'}
                </label>
                <input
                  type="password"
                  required
                  value={editingOrder.password}
                  onChange={(e) => setEditingOrder({ ...editingOrder, password: e.target.value })}
                  placeholder="Ingresá tu contraseña para confirmar"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-zinc-900 text-sm"
                  autoFocus
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditingOrder(null)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? 'Verificando...' : 'Guardar cambios'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {voidingOrder && (
        <div className="fixed inset-0 z-[100] bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmVoid}
            className="bg-white dark:bg-[var(--bg-surface)] border border-slate-200 dark:border-white/10 rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4"
          >
            <h3 className="text-lg font-bold text-slate-900 dark:text-zinc-100">
              Anular venta #{voidingOrder.id}
            </h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-500 dark:text-zinc-400 uppercase mb-1">
                  Motivo de anulación
                </label>
                <input
                  type="text"
                  required
                  value={voidingOrder.reason}
                  onChange={(e) => setVoidingOrder({ ...voidingOrder, reason: e.target.value })}
                  placeholder="Indicá el motivo..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-zinc-900 text-sm"
                  autoFocus
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 dark:text-zinc-400 uppercase mb-1">
                  <Lock className="w-3 h-3 inline mr-1" />
                  Contraseña de {currentUser?.name || 'usuario'}
                </label>
                <input
                  type="password"
                  required
                  value={voidingOrder.password}
                  onChange={(e) => setVoidingOrder({ ...voidingOrder, password: e.target.value })}
                  placeholder="Ingresá tu contraseña para confirmar"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-zinc-900 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setVoidingOrder(null)}>
                Cancelar
              </Button>
              <Button type="submit" variant="danger" disabled={submitting}>
                {submitting ? 'Verificando...' : 'Confirmar anulación'}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
