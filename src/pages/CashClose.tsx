import React, { useState, useMemo } from 'react';
import { summarizeShift, type CashMovement } from '../lib/payments';
import { useStore } from '../contexts/StoreContext';
import { db } from '../db/database';
import { getStoredUser, verifyUserPassword } from '../lib/auth';
import { voidOrder, updateOrderPayment } from '../services/sales';
import { formatMoney } from '../lib/format';
import { useToast } from '../components/ui/Toast';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { StatusBadge } from '../components/ui/StatusBadge';
import {
  LockIcon,
  AlertTriangle,
  Banknote,
  CreditCard,
  Clock,
  Printer,
  ChevronRight,
  Landmark,
  XCircle,
  FileCheck2,
  PlayCircle,
  HelpCircle,
  Sparkles,
  PlusCircle,
  MinusCircle,
  Ban,
  Edit2,
  Users
} from "lucide-react";


export function CashClose() {
  const { orders, tables, openShift, closeShift, activeShift, shifts } = useStore();
  const { showToast, confirm } = useToast();
  
  // State for Shift Opening
  const [initialCashInput, setInitialCashInput] = useState('');
  const [cashierNameInput, setCashierNameInput] = useState('Cajero Principal');

  // State for Shift Closing
  const [declaredCashInput, setDeclaredCashInput] = useState('');
  const [comments, setComments] = useState('');

  // State for Cash Movements (retiros/ingresos)
  const [movementType, setMovementType] = useState<'in' | 'out'>('out');
  const [movementAmount, setMovementAmount] = useState('');
  const [movementReason, setMovementReason] = useState('');

  // State for Void Order modal
  const [voidTargetId, setVoidTargetId] = useState<number | null>(null);
  const [voidReason, setVoidReason] = useState('');

  // State for Edit Payment modal
  const [editTargetOrder, setEditTargetOrder] = useState<{ id: number; paymentMethod: string; tip: string; password: string } | null>(null);

  const currentUser = getStoredUser();
  const canVoid = ['Superadmin', 'Admin', 'Encargado'].includes(currentUser?.role || '');
  const canEditOrder = ['Superadmin', 'Admin', 'Encargado', 'Cajero'].includes(currentUser?.role || '');

  // Shift start time derived from activeShift or defaults
  const shiftStart = activeShift ? new Date(activeShift.startTime) : null;
  const cashMovements: CashMovement[] = ((activeShift as any)?.cashMovements as CashMovement[]) || [];

  // Filter orders for the current active shift
  const currentShiftOrders = useMemo(() => {
    if (!shiftStart) return [];
    return orders.filter(o => {
      const orderDate = new Date(o.timestamp);
      return orderDate >= shiftStart && o.status === 'closed';
    });
  }, [orders, shiftStart]);

  const initialCash = activeShift ? activeShift.initialCash : 0;

  // Calculate totals
  const totals = useMemo(() => {
    // QR, billetera y Mercado Pago cuentan como digitales (no como efectivo)
    return summarizeShift(currentShiftOrders, initialCash, cashMovements);
  }, [currentShiftOrders, initialCash, cashMovements]);
  const tips = totals.tips;

  const mesasPendientes = tables.filter(t => t.status !== 'available' && t.status !== 'dirty').length;
  
  const hasDeclaredCash = declaredCashInput.trim().length > 0;
  const declaredCash = parseFloat(declaredCashInput.replace(/[^0-9.-]+/g,"")) || 0;
  // Las propinas en efectivo y movimientos de caja también afectan el efectivo esperado
  const expectedCash = totals.expectedCash;
  const difference = hasDeclaredCash ? declaredCash - expectedCash : 0;
  const totalDeclaredAllMethods = (hasDeclaredCash ? declaredCash : 0) + totals.sales.card + totals.sales.transfer;

  const handleOpenShiftSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const initCash = parseFloat(initialCashInput) || 0;
    if (initCash < 0) {
      showToast("El fondo inicial no puede ser negativo.", "warning");
      return;
    }
    try {
      await openShift(cashierNameInput, initCash);
      showToast("Turno abierto exitosamente.", "success");
    } catch (err: any) {
      showToast(err.message || "Error al abrir turno", "error");
    }
  };

  const handleAddMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShift?.id) return;
    const amt = parseFloat(movementAmount);
    if (!(amt > 0)) {
      showToast("Ingresá un monto válido mayor a 0.", "warning");
      return;
    }
    if (!movementReason.trim()) {
      showToast("Ingresá el motivo del movimiento.", "warning");
      return;
    }
    const newMov: CashMovement = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: movementType,
      amount: amt,
      reason: movementReason.trim(),
      user: currentUser?.name || activeShift.cashierName || 'Cajero',
      timestamp: new Date().toISOString(),
    };
    try {
      await db.shifts.update(activeShift.id, {
        cashMovements: [...cashMovements, newMov],
      } as any);
      setMovementAmount('');
      setMovementReason('');
      showToast(movementType === 'in' ? "Ingreso registrado en caja." : "Retiro registrado en caja.", "success");
    } catch (err: any) {
      showToast(err.message || "Error al registrar movimiento", "error");
    }
  };

  const handleConfirmVoid = async () => {
    if (voidTargetId == null) return;
    try {
      await voidOrder(voidTargetId, voidReason, currentUser);
      showToast(`Venta #${voidTargetId} anulada correctamente.`, "success");
      setVoidTargetId(null);
      setVoidReason('');
    } catch (err: any) {
      showToast(err.message || "Error al anular la venta", "error");
    }
  };

  const handleConfirmEditPayment = async () => {
    if (!editTargetOrder) return;
    if (!currentUser?.name) {
      showToast("No se pudo identificar el usuario logueado.", "error");
      return;
    }
    try {
      const auth = await verifyUserPassword(currentUser.name, editTargetOrder.password);
      if (!auth.ok) {
        showToast(auth.error || "Contraseña incorrecta.", "error");
        return;
      }
      await updateOrderPayment(
        editTargetOrder.id,
        {
          paymentMethod: editTargetOrder.paymentMethod,
          tip: Math.max(0, Number(editTargetOrder.tip) || 0),
        },
        currentUser
      );
      showToast(`Venta #${editTargetOrder.id} actualizada.`, "success");
      setEditTargetOrder(null);
    } catch (err: any) {
      showToast(err.message || "Error al actualizar la venta", "error");
    }
  };

  const handleConfirmClose = async () => {
    if (!activeShift) return;
    if (mesasPendientes > 0) {
      showToast(`No podés cerrar caja con ${mesasPendientes} mesas activas en el salón.`, "warning");
      return;
    }
    if (!hasDeclaredCash) {
      showToast("Ingresá el efectivo contado antes de cerrar el turno.", "warning");
      return;
    }
    if (difference !== 0 && !comments.trim()) {
      showToast("Ingresá un comentario justificando la diferencia de caja.", "warning");
      return;
    }
    const ok = await confirm({
      title: "¿Cerrar turno de caja?",
      message: "¿Confirmás el cierre del turno actual? Se asentarán los montos declarados.",
      confirmText: "Cerrar Turno",
    });
    if (!ok) return;

    try {
      await closeShift(declaredCash, comments);
      showToast("Turno cerrado exitosamente.", "success");
      setDeclaredCashInput('');
      setComments('');
    } catch (err: any) {
      showToast(err.message || "Error al cerrar turno", "error");
    }
  };


  const handlePrintZ = () => {
    window.print();
  };

  // Render Opening View if there's no activeShift
  if (!activeShift) {
    return (
      <div className="p-container-padding flex flex-col items-center justify-center max-w-xl mx-auto min-h-[calc(100vh-64px)] py-12">
        <Card className="p-8 w-full shadow-lg space-y-6 text-center">
          <div className="w-16 h-16 bg-brand-light text-brand dark:bg-brand/20 dark:text-emerald-400 rounded-full flex items-center justify-center mx-auto mb-2">
            <PlayCircle className="w-8 h-8" />
          </div>
          <div>
            <h1 className="font-light text-[28px] tracking-tight text-slate-900 dark:text-white">Apertura de caja</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Declarar el fondo inicial antes de iniciar las ventas del turno.</p>
          </div>

          <form onSubmit={handleOpenShiftSubmit} className="space-y-4 text-left pt-4">
            <div>
              <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5 ml-1">Nombre del operador (cajero)</label>
              <input
                required
                type="text"
                value={cashierNameInput}
                onChange={(e) => setCashierNameInput(e.target.value)}
                className="w-full h-12 bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 font-semibold text-slate-900 dark:text-white focus:border-brand focus:ring-2 focus:ring-brand/20 outline-none transition-all"
                placeholder="Nombre del cajero..."
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5 ml-1">Fondo de caja inicial (efectivo)</label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-lg dark:text-zinc-400">$</span>
                <input
                  required
                  type="number"
                  step="0.01"
                  min="0"
                  value={initialCashInput}
                  onChange={(e) => setInitialCashInput(e.target.value)}
                  className="w-full h-12 pl-8 pr-4 bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl font-bold text-slate-900 dark:text-white focus:border-brand focus:ring-2 focus:ring-brand/20 outline-none transition-all"
                  placeholder="0,00"
                />
              </div>
            </div>

            <Button
              type="submit"
              size="lg"
              className="w-full h-14"
            >
              Iniciar turno / Abrir caja
            </Button>
          </form>
        </Card>
      </div>
    );
  }

  return (
    <div className="p-container-padding flex flex-col md:flex-row gap-8 items-start justify-center max-w-7xl mx-auto min-h-[calc(100vh-64px)] py-12">
      
      {/* Configuration & Steps */}
      <div className="flex-1 w-full space-y-6">
        <div>
          <h1 className="font-light text-[32px] tracking-tight text-slate-900 mb-2 dark:text-zinc-100">Cierre de Caja</h1>
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            Turno actual (Desde {shiftStart?.toLocaleTimeString()} - {shiftStart?.toLocaleDateString()}) • Operador: <span className="font-bold text-slate-800 dark:text-zinc-100">{activeShift.cashierName}</span>
          </p>
        </div>

        <Card className="overflow-hidden shadow-sm">
          <div className="p-6 border-b border-slate-100 bg-slate-50 dark:border-white/10 dark:bg-dark-subtle">
            <h3 className="font-bold text-lg text-slate-800 mb-1 dark:text-zinc-100">Verificación de Totales</h3>
            <p className="text-sm text-slate-500 dark:text-zinc-400">Revise las cifras calculadas por el sistema frente al efectivo real ingresado.</p>
          </div>
          
          <div className="p-6 space-y-6 bg-white dark:bg-dark-card">
            <div className="flex justify-between items-center p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/50 dark:bg-white/[0.02]">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-brand-light dark:bg-brand/20 rounded-lg flex items-center justify-center text-brand dark:text-emerald-400">
                  <Banknote className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="font-semibold text-slate-800 dark:text-white">Efectivo físico contado</h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Entrada manual requerida</p>
                </div>
              </div>
              <div className="text-right flex items-center gap-2">
                <span className="text-slate-400 font-bold text-xl dark:text-zinc-400">$</span>
                <input 
                  type="number"
                  placeholder="0,00"
                  value={declaredCashInput}
                  onChange={(e) => setDeclaredCashInput(e.target.value)}
                  className="font-bold text-[24px] text-slate-800 dark:text-white bg-white dark:bg-dark-card border-2 border-slate-300 dark:border-white/20 rounded-lg px-4 py-2 w-48 text-right outline-none focus:border-brand transition-all tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-3 px-2">
              <div className="flex justify-between items-center py-2 border-b border-dashed border-slate-200 dark:border-white/10">
                <span className="text-slate-600 flex items-center gap-2 font-medium dark:text-zinc-300">
                  <Banknote className="w-4 h-4 text-slate-400 dark:text-zinc-400" /> Fondo de Caja Inicial
                </span>
                <span className="font-bold text-slate-800 text-lg tabular-nums dark:text-zinc-100">{formatMoney(initialCash)}</span>
              </div>
              <div className="flex justify-between items-center py-2 border-b border-dashed border-slate-200 dark:border-white/10">
                <span className="text-slate-600 flex items-center gap-2 font-medium dark:text-zinc-300">
                  <Banknote className="w-4 h-4 text-slate-400 dark:text-zinc-400" /> Ventas Efectivo Turno
                </span>
                <span className="font-bold text-slate-800 text-lg tabular-nums dark:text-zinc-100">{formatMoney(totals.sales.cash)}</span>
              </div>
              <div className="flex justify-between items-center py-2 border-b border-dashed border-slate-200 dark:border-white/10">
                <span className="text-slate-600 flex items-center gap-2 font-medium dark:text-zinc-300">
                  <CreditCard className="w-4 h-4 text-slate-400 dark:text-zinc-400" /> Tarjetas (Visa, Master)
                </span>
                <span className="font-bold text-slate-800 text-lg tabular-nums dark:text-zinc-100">{formatMoney(totals.sales.card)}</span>
              </div>
              <div className="flex justify-between items-center py-2 border-b border-dashed border-slate-200 dark:border-white/10">
                <span className="text-slate-600 flex items-center gap-2 font-medium dark:text-zinc-300">
                  <Landmark className="w-4 h-4 text-slate-400 dark:text-zinc-400" /> Transferencias / Pago Móvil
                </span>
                <span className="font-bold text-slate-800 text-lg tabular-nums dark:text-zinc-100">{formatMoney(totals.sales.transfer)}</span>
              </div>
              {tips.total > 0 && (
                <div className="flex justify-between items-center py-2 border-b border-dashed border-slate-200 dark:border-white/10">
                  <span className="text-slate-600 flex items-center gap-2 font-medium dark:text-zinc-300">
                    <Landmark className="w-4 h-4 text-slate-400 dark:text-zinc-400" /> Propinas (no son venta)
                  </span>
                  <span className="text-right">
                    <span className="font-bold text-slate-800 text-lg tabular-nums dark:text-zinc-100">{formatMoney(tips.total)}</span>
                    <span className="block text-xs text-slate-500 dark:text-zinc-400">en efectivo: {formatMoney(tips.cash)} (incluidas en la caja)</span>
                  </span>
                </div>
              )}
              <div className="flex justify-between items-center py-2 border-b border-dashed border-slate-200 dark:border-white/10">
                <span className="text-slate-600 flex items-center gap-2 font-medium dark:text-zinc-300">
                  <Clock className="w-4 h-4 text-slate-400 dark:text-zinc-400" /> Mesas Activas / Abiertas
                </span>
                <span className={`font-bold text-lg ${mesasPendientes > 0 ? 'text-danger animate-pulse' : 'text-brand dark:text-emerald-400'}`}>
                  {mesasPendientes}
                </span>
              </div>

              {/* Línea destacada: Efectivo esperado en caja */}
              <div className="mt-4 p-4 rounded-xl bg-brand-light dark:bg-brand-dark/40 border border-brand/30 flex justify-between items-center">
                <div>
                  <span className="text-xs font-bold text-brand dark:text-emerald-300 block">
                    Efectivo esperado en caja
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-300">
                    Fondo inicial + ventas en efectivo + propinas en efectivo {totals.movementsNet !== 0 ? `+ movimientos (${formatMoney(totals.movementsNet)})` : ''}
                  </span>
                </div>
                <span className="font-bold text-brand dark:text-emerald-300 text-2xl tabular-nums">
                  {formatMoney(expectedCash)}
                </span>
              </div>
            </div>

          </div>
        </Card>

        {/* Desglose de propinas por mozo */}
        {Object.keys(totals.tipsByWaiter).length > 0 && (
          <Card className="p-5">
            <h3 className="text-base font-bold text-slate-800 dark:text-zinc-100 flex items-center gap-2 mb-3">
              <Users className="w-4 h-4 text-brand" /> Propinas por mozo
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-white/10">
              {(Object.entries(totals.tipsByWaiter) as [string, { cash: number; card: number; transfer: number; total: number }][]).map(([waiter, wt]) => (
                <div key={waiter} className="py-2 flex justify-between items-center text-sm">
                  <span className="font-medium text-slate-700 dark:text-zinc-200">{waiter}</span>
                  <span className="font-bold tabular-nums text-slate-800 dark:text-zinc-100">
                    {formatMoney(wt.total)}
                    <span className="ml-2 text-xs font-normal text-slate-500 dark:text-zinc-400">
                      (Ef: {formatMoney(wt.cash)} | Tarj: {formatMoney(wt.card)} | Transf: {formatMoney(wt.transfer)})
                    </span>
                  </span>
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* Movimientos intermedios de caja */}
        <Card className="p-5">
          <h3 className="text-base font-bold text-slate-800 dark:text-zinc-100 mb-3">
            Movimientos de caja (Ingresos / Retiros)
          </h3>
          <form onSubmit={handleAddMovement} className="grid grid-cols-1 sm:grid-cols-4 gap-2 mb-4">
            <select
              value={movementType}
              onChange={(e) => setMovementType(e.target.value as 'in' | 'out')}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-zinc-900 text-sm"
            >
              <option value="out">Retiro (-)</option>
              <option value="in">Ingreso (+)</option>
            </select>
            <input
              type="number"
              step="0.01"
              min="0"
              placeholder="Monto"
              value={movementAmount}
              onChange={(e) => setMovementAmount(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-zinc-900 text-sm"
            />
            <input
              type="text"
              placeholder="Motivo (ej. pago proveedor)"
              value={movementReason}
              onChange={(e) => setMovementReason(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-zinc-900 text-sm"
            />
            <Button type="submit" variant="outline" className="w-full text-sm">
              {movementType === 'in' ? <PlusCircle className="w-4 h-4 mr-1" /> : <MinusCircle className="w-4 h-4 mr-1" />}
              Registrar
            </Button>
          </form>
          {cashMovements.length > 0 && (
            <div className="divide-y divide-slate-100 dark:divide-white/10 text-sm">
              {cashMovements.map((m) => (
                <div key={m.id} className="py-2 flex justify-between items-center">
                  <div>
                    <span className={`font-semibold ${m.type === 'in' ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {m.type === 'in' ? '+' : '-'}{formatMoney(m.amount)}
                    </span>
                    <span className="ml-2 text-slate-700 dark:text-zinc-200">{m.reason}</span>
                  </div>
                  <span className="text-xs text-slate-500 dark:text-zinc-400">{m.user}</span>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Ventas del turno (Editar pago / Anular venta) */}
        {canEditOrder && currentShiftOrders.length > 0 && (
          <Card className="p-5">
            <h3 className="text-base font-bold text-slate-800 dark:text-zinc-100 mb-3">
              Ventas del turno ({currentShiftOrders.length})
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-white/10 max-h-64 overflow-y-auto text-sm">
              {currentShiftOrders.map((o) => (
                <div key={o.id} className="py-2 flex justify-between items-center gap-2">
                  <div>
                    <span className="font-semibold text-slate-800 dark:text-zinc-100">
                      #{o.id} · {o.tableId === 'POS_FAST' ? 'POS Rápido' : `Mesa ${o.tableId.replace('T-', '')}`}
                    </span>
                    <span className="ml-2 text-xs text-slate-500 dark:text-zinc-400">
                      {o.paymentMethod} · {formatMoney(o.total)}
                      {(Number(o.tip) || 0) > 0 && ` (+ propina ${formatMoney(Number(o.tip))})`}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      onClick={() =>
                        setEditTargetOrder({
                          id: o.id!,
                          paymentMethod: o.paymentMethod || 'Efectivo',
                          tip: String(Number(o.tip) || 0),
                          password: '',
                        })
                      }
                      className="text-xs"
                    >
                      <Edit2 className="w-3.5 h-3.5 mr-1" /> Editar pago
                    </Button>
                    {canVoid && (
                      <Button
                        variant="outline"
                        onClick={() => { setVoidTargetId(o.id!); setVoidReason(''); }}
                        className="text-xs text-rose-600 border-rose-200 hover:bg-rose-50 dark:border-rose-900/40"
                      >
                        <Ban className="w-3.5 h-3.5 mr-1" /> Anular venta
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* Modal de edición de método de pago y propina */}
        {editTargetOrder != null && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <Card className="w-full max-w-md p-6 space-y-4">
              <h3 className="text-lg font-bold text-slate-800 dark:text-zinc-100">
                Editar pago · Venta #{editTargetOrder.id}
              </h3>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 dark:text-zinc-400 uppercase mb-1">
                    Método de pago
                  </label>
                  <select
                    value={editTargetOrder.paymentMethod}
                    onChange={(e) => setEditTargetOrder({ ...editTargetOrder, paymentMethod: e.target.value })}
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
                    value={editTargetOrder.tip}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setEditTargetOrder({ ...editTargetOrder, tip: e.target.value })}
                    placeholder="0"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-zinc-900 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 dark:text-zinc-400 uppercase mb-1">
                    Contraseña de {currentUser?.name || 'usuario'}
                  </label>
                  <input
                    type="password"
                    value={editTargetOrder.password}
                    onChange={(e) => setEditTargetOrder({ ...editTargetOrder, password: e.target.value })}
                    placeholder="Ingresá tu contraseña para confirmar"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-zinc-900 text-sm"
                    autoFocus
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setEditTargetOrder(null)}>Cancelar</Button>
                <Button onClick={handleConfirmEditPayment}>Guardar cambios</Button>
              </div>
            </Card>
          </div>
        )}

        {/* Modal de motivo para anular venta */}
        {voidTargetId != null && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <Card className="w-full max-w-md p-6 space-y-4">
              <h3 className="text-lg font-bold text-slate-800 dark:text-zinc-100">
                Anular venta #{voidTargetId}
              </h3>
              <p className="text-sm text-slate-600 dark:text-zinc-300">
                Se restaurará el stock y se revertirán los puntos/recargas asociados. Indicá el motivo:
              </p>
              <input
                type="text"
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                placeholder="Motivo de anulación..."
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-zinc-900 text-sm"
                autoFocus
              />
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setVoidTargetId(null)}>Cancelar</Button>
                <Button variant="danger" onClick={handleConfirmVoid}>Confirmar anulación</Button>
              </div>
            </Card>
          </div>
        )}

        {/* Info or Warning card for Difference */}
        {!hasDeclaredCash ? (
          <Card className="p-4 flex gap-4 animate-in fade-in duration-200">
            <Banknote className="w-6 h-6 text-slate-500 shrink-0 mt-0.5 dark:text-zinc-400" />
            <div>
              <h4 className="font-semibold text-slate-800 text-sm dark:text-zinc-100">Ingresá el efectivo contado</h4>
              <p className="text-sm text-slate-600 mt-1 dark:text-zinc-300">
                Contá los billetes en caja y cargá el monto arriba para calcular el arqueo y balancear el turno.
              </p>
            </div>
          </Card>
        ) : difference !== 0 ? (
          <Card className="bg-amber-50 border-amber-200 dark:bg-amber-950/20 dark:border-amber-900/40 p-4 flex gap-4 animate-in fade-in slide-in-from-bottom-2 duration-300">
            <AlertTriangle className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <h4 className="font-bold text-amber-800 dark:text-amber-300 text-sm">Diferencia de Caja Detectada</h4>
              <p className="text-sm text-amber-700 dark:text-amber-200 mt-1">
                El sistema indica que deberían haber <b>{formatMoney(expectedCash)}</b> en efectivo. Detectada una diferencia de <b>{difference > 0 ? '+' : ''}{formatMoney(difference)}</b>. 
                Deberás justificar esta diferencia con un comentario antes de cerrar el turno.
              </p>
            </div>
          </Card>
        ) : (
          <Card className="bg-emerald-50 border-emerald-200 dark:bg-emerald-950/20 dark:border-emerald-900/40 p-4 flex gap-4 animate-in fade-in duration-200">
            <FileCheck2 className="w-6 h-6 text-brand shrink-0 mt-0.5 dark:text-emerald-400" />
            <div>
              <h4 className="font-bold text-brand text-sm dark:text-emerald-400">Caja cuadrada</h4>
              <p className="text-sm text-emerald-800 dark:text-emerald-200 mt-0.5">
                El efectivo declarado coincide exactamente con el efectivo esperado ({formatMoney(expectedCash)}).
              </p>
            </div>
          </Card>
        )}

      </div>

      {/* Summary Card */}
      <Card className="w-full md:w-[400px] shadow-xl overflow-hidden sticky top-8">
        <div className="bg-brand-dark text-white p-6 text-center relative">
          <div className="w-16 h-16 bg-white/10 rounded-full flex items-center justify-center mx-auto mb-4 border border-white/20 relative z-10 mt-6">
             <LockIcon className="w-8 h-8 text-white mt-1" />
          </div>
          <h2 className="text-[20px] font-bold text-center relative z-10">Resumen de Cierre</h2>
          <p className="text-emerald-200 text-sm mt-1 text-center mb-6 relative z-10 font-medium">Turno #{shifts.length + 1}</p>
        </div>
        
        <div className="p-6 bg-white space-y-6 dark:bg-dark-card">
          <div className="text-center">
            <p className="text-slate-500 font-semibold text-xs mb-1 dark:text-zinc-400">Total declarado (todos los métodos)</p>
            <h2 className="font-bold text-[38px] leading-tight text-slate-800 tabular-nums dark:text-zinc-100">{formatMoney(totalDeclaredAllMethods)}</h2>
            {hasDeclaredCash ? (
              <p className={`text-sm font-bold mt-1 ${difference === 0 ? 'text-brand dark:text-emerald-400' : 'text-danger'}`}>
                Diferencia: {difference > 0 ? '+' : ''}{formatMoney(difference)}
              </p>
            ) : (
              <p className="text-sm font-medium mt-1 text-slate-500 dark:text-zinc-400">
                Ingresá el efectivo contado
              </p>
            )}
          </div>

          
          <div className="pt-6 border-t border-slate-100 dark:border-white/10">
            <label className="block text-xs font-semibold text-slate-500 mb-2 dark:text-zinc-400">Comentarios de cierre (obligatorio si hay diferencia)</label>
            <textarea 
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              className="w-full h-24 p-3 border border-slate-300 dark:border-white/10 rounded-xl text-sm bg-slate-50 dark:bg-white/5 focus:ring-2 focus:ring-brand/20 focus:border-brand focus:bg-white dark:focus:bg-dark-card text-slate-800 dark:text-white outline-none transition-all placeholder:text-slate-400 font-medium"
              placeholder="Ej: Faltante de 7.50 por error en dar vuelto mesa 12."
            ></textarea>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-4">
             <Button variant="outline" onClick={handlePrintZ} className="w-full">
               <Printer className="w-5 h-5" /> Imprimir Z
             </Button>
             <Button 
                variant="danger"
                onClick={handleConfirmClose}
                className="w-full text-xs font-semibold">
               <FileCheck2 className="w-5 h-5" /> Confirmar cierre
             </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
