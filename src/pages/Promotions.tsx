import React, { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  Layers,
  Plus,
  Pencil,
  Trash2,
  Power,
  Sparkles,
  X,
  Check,
  AlertCircle,
} from 'lucide-react';
import { db, type Product } from '../db/database';
import { formatMoney } from '../lib/format';
import {
  isRuleActiveAt,
  type PromotionRule,
  type ComboItem,
} from '../lib/promotions';

const DAY_LABELS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

interface RuleFormState {
  id?: number;
  type: 'happy_hour' | 'combo';
  name: string;
  active: boolean;
  daysOfWeek: number[];
  startTime: string;
  endTime: string;
  pricingMode: 'discount' | 'fixed';
  discountPct: string;
  fixedPrice: string;
  category: string;
  productIds: number[];
  comboItems: ComboItem[];
}

function createEmptyForm(type: 'happy_hour' | 'combo'): RuleFormState {
  return {
    type,
    name: '',
    active: true,
    daysOfWeek: [1, 2, 3, 4, 5],
    startTime: '18:00',
    endTime: '21:00',
    pricingMode: type === 'combo' ? 'fixed' : 'discount',
    discountPct: '20',
    fixedPrice: '0',
    category: '',
    productIds: [],
    comboItems: [],
  };
}

export default function Promotions() {
  const [activeTab, setActiveTab] = useState<'happy_hour' | 'combo'>('happy_hour');
  const [rules, setRules] = useState<PromotionRule[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [now, setNow] = useState<Date>(() => new Date());

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<RuleFormState>(() => createEmptyForm('happy_hour'));
  const [saving, setSaving] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const promoTable = (db as any).table('promotions');
      const [loadedRules, loadedProducts] = await Promise.all([
        promoTable.toArray() as Promise<PromotionRule[]>,
        db.products.toArray(),
      ]);
      setRules(loadedRules || []);
      setProducts(loadedProducts || []);
    } catch (err) {
      console.error('Error loading promotions:', err);
      setErrorMsg('No se pudo cargar la tabla de promociones.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      if (p.category) set.add(p.category);
    }
    return Array.from(set).sort();
  }, [products]);

  const filteredRules = useMemo(
    () => rules.filter((r) => r.type === activeTab),
    [rules, activeTab]
  );

  const activeNowCount = useMemo(
    () => filteredRules.filter((r) => isRuleActiveAt(r, now)).length,
    [filteredRules, now]
  );

  const openCreateModal = () => {
    setForm(createEmptyForm(activeTab));
    setModalOpen(true);
  };

  const openEditModal = (rule: PromotionRule) => {
    setForm({
      id: rule.id,
      type: rule.type,
      name: rule.name,
      active: rule.active,
      daysOfWeek: [...rule.daysOfWeek],
      startTime: rule.startTime,
      endTime: rule.endTime,
      pricingMode: rule.fixedPrice !== undefined ? 'fixed' : 'discount',
      discountPct: rule.discountPct !== undefined ? String(rule.discountPct) : '0',
      fixedPrice: rule.fixedPrice !== undefined ? String(rule.fixedPrice) : '0',
      category: rule.category || '',
      productIds: rule.productIds ? [...rule.productIds] : [],
      comboItems: rule.comboItems ? rule.comboItems.map((i) => ({ ...i })) : [],
    });
    setModalOpen(true);
  };

  const handleToggleActive = async (rule: PromotionRule) => {
    if (rule.id === undefined) return;
    try {
      const promoTable = (db as any).table('promotions');
      const nextActive = !rule.active;
      await promoTable.update(rule.id, {
        active: nextActive,
        updatedAt: new Date().toISOString(),
      });
      setRules((prev) =>
        prev.map((r) => (r.id === rule.id ? { ...r, active: nextActive } : r))
      );
    } catch (err) {
      console.error('Error toggling promotion:', err);
      setErrorMsg('Error al cambiar el estado de la promoción.');
    }
  };

  const handleDelete = async (rule: PromotionRule) => {
    if (rule.id === undefined) return;
    try {
      const promoTable = (db as any).table('promotions');
      await promoTable.delete(rule.id);
      setRules((prev) => prev.filter((r) => r.id !== rule.id));
    } catch (err) {
      console.error('Error deleting promotion:', err);
      setErrorMsg('Error al eliminar la promoción.');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const promoTable = (db as any).table('promotions');
      const payload: PromotionRule = {
        type: form.type,
        name: form.name.trim(),
        active: form.active,
        daysOfWeek: form.daysOfWeek,
        startTime: form.startTime,
        endTime: form.endTime,
        updatedAt: new Date().toISOString(),
      };

      if (form.pricingMode === 'fixed') {
        payload.fixedPrice = Math.max(0, Number(form.fixedPrice) || 0);
      } else {
        payload.discountPct = Math.min(100, Math.max(0, Number(form.discountPct) || 0));
      }

      if (form.type === 'happy_hour') {
        if (form.category) payload.category = form.category;
        if (form.productIds.length > 0) payload.productIds = form.productIds;
      } else {
        payload.comboItems = form.comboItems.filter((i) => i.quantity > 0);
      }

      if (form.id !== undefined) {
        await promoTable.update(form.id, payload);
      } else {
        await promoTable.add(payload);
      }

      setModalOpen(false);
      await loadData();
    } catch (err) {
      console.error('Error saving promotion:', err);
      setErrorMsg('No se pudo guardar la promoción.');
    } finally {
      setSaving(false);
    }
  };

  const toggleDay = (day: number) => {
    setForm((prev) => ({
      ...prev,
      daysOfWeek: prev.daysOfWeek.includes(day)
        ? prev.daysOfWeek.filter((d) => d !== day)
        : [...prev.daysOfWeek, day].sort((a, b) => a - b),
    }));
  };

  const addComboItem = () => {
    const firstProduct = products[0]?.id;
    if (firstProduct === undefined) return;
    setForm((prev) => ({
      ...prev,
      comboItems: [...prev.comboItems, { productId: firstProduct, quantity: 1 }],
    }));
  };

  return (
    <div className="min-h-screen bg-[#0d0d10] text-zinc-100 p-4 md:p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
            <Sparkles className="w-6 h-6 text-amber-400" />
            Happy Hour &amp; Combos
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Configurá franjas horarias automáticas (incluyendo trasnoche) y combos de productos.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          aria-label={activeTab === 'happy_hour' ? 'Nuevo Happy Hour' : 'Nuevo Combo'}
          className="min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold flex items-center justify-center gap-2 transition-colors"
        >
          <Plus className="w-5 h-5" />
          <span>{activeTab === 'happy_hour' ? 'Nuevo Happy Hour' : 'Nuevo Combo'}</span>
        </button>
      </div>

      {/* Tabs & Live Counter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 bg-[#16161b] p-1 rounded-xl border border-white/10">
          <button
            type="button"
            onClick={() => setActiveTab('happy_hour')}
            aria-label="Tab Happy Hour"
            className={`min-h-[44px] min-w-[44px] px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-2 transition-colors ${
              activeTab === 'happy_hour'
                ? 'bg-amber-500 text-zinc-950'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Clock className="w-4 h-4" />
            Happy Hour
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('combo')}
            aria-label="Tab Combos"
            className={`min-h-[44px] min-w-[44px] px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-2 transition-colors ${
              activeTab === 'combo'
                ? 'bg-amber-500 text-zinc-950'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Layers className="w-4 h-4" />
            Combos
          </button>
        </div>

        <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#16161b] border border-white/10 text-xs text-zinc-300">
          <span
            className={`w-2.5 h-2.5 rounded-full ${
              activeNowCount > 0 ? 'bg-emerald-400 animate-pulse' : 'bg-zinc-600'
            }`}
          />
          <span>
            {activeNowCount > 0
              ? `${activeNowCount} ${activeTab === 'happy_hour' ? 'Happy Hour' : 'Combo'} activo ahora`
              : 'Ninguna regla activa en este horario'}
          </span>
        </div>
      </div>

      {errorMsg && (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* List */}
      {loading ? (
        <div className="text-center py-12 text-zinc-400">Cargando promociones...</div>
      ) : filteredRules.length === 0 ? (
        <div className="rounded-2xl bg-[#16161b] border border-white/10 p-8 text-center text-zinc-400">
          No hay reglas cargadas en esta sección.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredRules.map((rule) => {
            const live = isRuleActiveAt(rule, now);
            return (
              <div
                key={rule.id ?? rule.name}
                className="rounded-2xl bg-[#16161b] border border-white/10 p-4 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold text-white text-lg">{rule.name}</h3>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        {rule.startTime} – {rule.endTime} ·{' '}
                        {rule.daysOfWeek.map((d) => DAY_LABELS[d]).join(', ')}
                      </p>
                    </div>
                    {live && (
                      <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shrink-0">
                        Activo ahora
                      </span>
                    )}
                  </div>

                  <div className="text-sm text-amber-300 font-medium">
                    {rule.fixedPrice !== undefined
                      ? `Precio fijo: ${formatMoney(rule.fixedPrice)}`
                      : `Descuento: ${rule.discountPct ?? 0}%`}
                  </div>

                  {rule.type === 'happy_hour' && rule.category && (
                    <div className="text-xs text-zinc-400">Categoría: {rule.category}</div>
                  )}

                  {rule.type === 'combo' && rule.comboItems && rule.comboItems.length > 0 && (
                    <div className="text-xs text-zinc-400 space-y-0.5">
                      {rule.comboItems.map((ci, idx) => {
                        const prod = products.find((p) => p.id === ci.productId);
                        return (
                          <div key={`${ci.productId}-${idx}`}>
                            {ci.quantity}x {prod?.name ?? `Producto #${ci.productId}`}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => handleToggleActive(rule)}
                    aria-label={rule.active ? `Pausar ${rule.name}` : `Activar ${rule.name}`}
                    className={`min-h-[44px] min-w-[44px] px-3 rounded-xl border flex items-center justify-center gap-1.5 text-xs font-medium transition-colors ${
                      rule.active
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                        : 'border-white/10 bg-white/5 text-zinc-400 hover:text-white'
                    }`}
                  >
                    <Power className="w-4 h-4" />
                    <span>{rule.active ? 'Activa' : 'Pausada'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openEditModal(rule)}
                    aria-label={`Editar ${rule.name}`}
                    className="min-h-[44px] min-w-[44px] rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-zinc-200 flex items-center justify-center"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDelete(rule)}
                    aria-label={`Eliminar ${rule.name}`}
                    className="min-h-[44px] min-w-[44px] rounded-xl border border-red-500/20 bg-red-500/10 hover:bg-red-500/20 text-red-300 flex items-center justify-center"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSave}
            className="w-full max-w-lg rounded-2xl bg-[#16161b] border border-white/10 p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-white">
                {form.id ? 'Editar regla' : form.type === 'happy_hour' ? 'Nuevo Happy Hour' : 'Nuevo Combo'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Cerrar modal"
                className="min-h-[44px] min-w-[44px] rounded-xl text-zinc-400 hover:text-white flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs text-zinc-400 mb-1">Nombre</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Ej: Happy Hour Birras"
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#0d0d10] border border-white/10 text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Inicio</label>
                <input
                  type="time"
                  required
                  value={form.startTime}
                  onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#0d0d10] border border-white/10 text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Fin</label>
                <input
                  type="time"
                  required
                  value={form.endTime}
                  onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#0d0d10] border border-white/10 text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-zinc-400 mb-1">Días activos</label>
              <div className="flex flex-wrap gap-1.5">
                {DAY_LABELS.map((label, idx) => {
                  const selected = form.daysOfWeek.includes(idx);
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => toggleDay(idx)}
                      aria-label={`Día ${label}`}
                      className={`min-h-[44px] min-w-[44px] px-2.5 rounded-xl text-xs font-medium border ${
                        selected
                          ? 'bg-amber-500 text-zinc-950 border-amber-500'
                          : 'bg-[#0d0d10] text-zinc-400 border-white/10'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Tipo de beneficio</label>
                <select
                  value={form.pricingMode}
                  onChange={(e) =>
                    setForm({ ...form, pricingMode: e.target.value as 'discount' | 'fixed' })
                  }
                  aria-label="Tipo de beneficio"
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#0d0d10] border border-white/10 text-white"
                >
                  <option value="discount">Porcentaje (%)</option>
                  <option value="fixed">Precio fijo ($)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  {form.pricingMode === 'discount' ? 'Descuento %' : 'Precio fijo'}
                </label>
                <input
                  type="number"
                  min={0}
                  max={form.pricingMode === 'discount' ? 100 : undefined}
                  value={form.pricingMode === 'discount' ? form.discountPct : form.fixedPrice}
                  onChange={(e) =>
                    form.pricingMode === 'discount'
                      ? setForm({ ...form, discountPct: e.target.value })
                      : setForm({ ...form, fixedPrice: e.target.value })
                  }
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#0d0d10] border border-white/10 text-white"
                />
              </div>
            </div>

            {form.type === 'happy_hour' ? (
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Categoría (opcional)</label>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  aria-label="Categoría"
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#0d0d10] border border-white/10 text-white"
                >
                  <option value="">Todas las categorías</option>
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs text-zinc-400">Componentes del combo</label>
                  <button
                    type="button"
                    onClick={addComboItem}
                    aria-label="Agregar componente al combo"
                    className="min-h-[44px] px-3 rounded-xl bg-white/5 hover:bg-white/10 text-xs text-amber-300"
                  >
                    + Agregar producto
                  </button>
                </div>
                {form.comboItems.map((item, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <select
                      value={item.productId}
                      onChange={(e) => {
                        const next = [...form.comboItems];
                        next[idx] = { ...next[idx], productId: Number(e.target.value) };
                        setForm({ ...form, comboItems: next });
                      }}
                      aria-label={`Producto componente ${idx + 1}`}
                      className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#0d0d10] border border-white/10 text-white"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={1}
                      value={item.quantity}
                      onChange={(e) => {
                        const next = [...form.comboItems];
                        next[idx] = { ...next[idx], quantity: Math.max(1, Number(e.target.value) || 1) };
                        setForm({ ...form, comboItems: next });
                      }}
                      aria-label={`Cantidad componente ${idx + 1}`}
                      className="w-20 min-h-[44px] px-3 rounded-xl bg-[#0d0d10] border border-white/10 text-white"
                    />
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[44px] px-4 rounded-xl border border-white/10 text-zinc-300 hover:text-white"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                aria-label="Guardar promoción"
                className="min-h-[44px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold flex items-center gap-2 disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                <span>{saving ? 'Guardando...' : 'Guardar'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
