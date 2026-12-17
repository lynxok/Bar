import { useMemo, useState } from 'react';
import { DollarSign, Percent, RefreshCw } from 'lucide-react';
import type { Product } from '../db/database';
import { formatMoney } from '../lib/format';
import {
  planBulkPriceAdjustment,
  type PriceAdjustmentMode,
  type PriceAdjustmentScope,
  type PriceAdjustmentTarget,
  type PriceRoundingStep,
} from '../lib/stock';
import { LoggerService } from '../lib/LoggerService';
import { useToast } from './ui/Toast';
import { Button } from './ui/Button';
import { Modal } from './ui/Modal';

interface BulkPriceModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  categories: string[];
  providers: string[];
  selectedIds: number[];
  initialTarget?: PriceAdjustmentTarget;
  updateProduct: (id: number, updates: Partial<Product>) => Promise<void>;
  onApplied?: () => void;
}

export function BulkPriceModal({
  isOpen,
  onClose,
  products,
  categories,
  providers,
  selectedIds,
  initialTarget = 'both',
  updateProduct,
  onApplied,
}: BulkPriceModalProps) {
  const { showToast } = useToast();
  const [target, setTarget] = useState<PriceAdjustmentTarget>(initialTarget);
  const [scopeType, setScopeType] = useState<'all' | 'provider' | 'category' | 'single' | 'ids'>(() =>
    selectedIds.length > 0 ? 'ids' : 'all'
  );
  const [provider, setProvider] = useState(() => providers[0] || '');
  const [category, setCategory] = useState(() => categories[0] || '');
  const [singleId, setSingleId] = useState<number>(() => products[0]?.id ?? 0);
  const [mode, setMode] = useState<PriceAdjustmentMode>('percent');
  const [valueInput, setValueInput] = useState('10');
  const [rounding, setRounding] = useState<PriceRoundingStep>(0);
  const [recalculateRecipes, setRecalculateRecipes] = useState(true);
  const [saving, setSaving] = useState(false);

  const value = valueInput.trim() === '' ? NaN : Number(valueInput);
  const effectiveProvider = provider || providers[0] || '';
  const effectiveCategory = category || categories[0] || '';
  const effectiveSingleId = singleId || products[0]?.id || 0;

  const scope: PriceAdjustmentScope = useMemo(() => {
    if (scopeType === 'provider') return { type: 'provider', provider: effectiveProvider };
    if (scopeType === 'category') return { type: 'category', category: effectiveCategory };
    if (scopeType === 'single') return { type: 'single', id: effectiveSingleId };
    if (scopeType === 'ids') return { type: 'ids', ids: selectedIds };
    return { type: 'all' };
  }, [scopeType, effectiveProvider, effectiveCategory, effectiveSingleId, selectedIds]);

  const plan = useMemo(
    () =>
      planBulkPriceAdjustment(products, {
        target,
        mode,
        value,
        scope,
        rounding,
        recalculateRecipes,
      }),
    [products, target, mode, value, scope, rounding, recalculateRecipes]
  );

  const validValue =
    Number.isFinite(value) && value !== 0 && (mode === 'amount' || value > -100);

  const productById = useMemo(() => {
    const map = new Map<number, Product>();
    for (const p of products) {
      if (p.id != null) map.set(p.id, p);
    }
    return map;
  }, [products]);

  const handleApply = async () => {
    if (!validValue || plan.changes.length === 0) return;
    setSaving(true);
    try {
      const now = new Date().toISOString();
      for (const ch of plan.changes) {
        const p = productById.get(ch.id);
        const updates: Partial<Product> = {};
        if (ch.newCost !== undefined) updates.cost = ch.newCost;
        if (ch.newPrice !== undefined) updates.price = ch.newPrice;
        if (ch.newTakeawayPrice !== undefined) updates.takeawayPrice = ch.newTakeawayPrice;

        if (p && (ch.newPrice !== undefined || ch.newTakeawayPrice !== undefined)) {
          const entry = {
            date: now,
            oldPrice: p.price,
            newPrice: ch.newPrice ?? p.price,
            oldTakeaway: p.takeawayPrice,
            newTakeaway: ch.newTakeawayPrice ?? p.takeawayPrice,
          };
          updates.priceHistory = [entry, ...(p.priceHistory || [])];
        }

        await updateProduct(ch.id, updates);
      }

      const scopeLabel =
        scope.type === 'all'
          ? 'todos los productos'
          : scope.type === 'provider'
          ? `proveedor "${scope.provider}"`
          : scope.type === 'category'
          ? `categoría "${scope.category}"`
          : scope.type === 'single'
          ? `producto "${productById.get(scope.id)?.name || scope.id}"`
          : `${scope.ids.length} seleccionado(s)`;

      const valueLabel = mode === 'percent' ? `${value > 0 ? '+' : ''}${value}%` : `${value > 0 ? '+' : ''}$${value}`;
      const action = target === 'cost' ? 'BULK_COST_UPDATE' : 'BULK_PRICE_UPDATE';
      await LoggerService.audit(
        action,
        'INVENTORY',
        `Ajuste (${target}) ${valueLabel} en ${scopeLabel}: ${plan.changes.length} producto(s) actualizados`
      ).catch(() => {});

      showToast(`Actualizados ${plan.changes.length} producto(s).`, 'success');
      onApplied?.();
      onClose();
    } catch (err: any) {
      showToast(err?.message || 'Error al actualizar los precios.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Aumentar o ajustar precios"
      description="Aplicá aumentos o descuentos en porcentaje (%) o pesos ($) por proveedor, categoría, individual o seleccionados."
      maxWidth="lg"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="bulk-price-target" className="block text-xs font-bold text-slate-600 dark:text-zinc-300 mb-1">
              Qué actualizar
            </label>
            <select
              id="bulk-price-target"
              value={target}
              onChange={e => setTarget(e.target.value as PriceAdjustmentTarget)}
              className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-dark-subtle text-sm font-semibold text-slate-900 dark:text-zinc-100 outline-none focus:ring-2 focus:ring-brand/30"
            >
              <option value="both">Precio Salón y Takeaway</option>
              <option value="price">Solo Precio Salón</option>
              <option value="takeawayPrice">Solo Precio Takeaway</option>
              <option value="cost">Costo de compra</option>
            </select>
          </div>

          <div>
            <label htmlFor="bulk-price-scope" className="block text-xs font-bold text-slate-600 dark:text-zinc-300 mb-1">
              Aplicar sobre
            </label>
            <select
              id="bulk-price-scope"
              value={scopeType}
              onChange={e => setScopeType(e.target.value as any)}
              className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-dark-subtle text-sm font-semibold text-slate-900 dark:text-zinc-100 outline-none focus:ring-2 focus:ring-brand/30"
            >
              <option value="all">Todos los productos ({products.length})</option>
              <option value="provider" disabled={providers.length === 0}>
                Por proveedor ({providers.length})
              </option>
              <option value="category">Por categoría / grupo</option>
              <option value="single" disabled={products.length === 0}>
                Producto individual
              </option>
              <option value="ids" disabled={selectedIds.length === 0}>
                Seleccionados en tabla ({selectedIds.length})
              </option>
            </select>
          </div>
        </div>

        {scopeType === 'provider' && (
          <div>
            <label htmlFor="bulk-price-provider" className="block text-xs font-bold text-slate-600 dark:text-zinc-300 mb-1">
              Proveedor
            </label>
            <select
              id="bulk-price-provider"
              value={effectiveProvider}
              onChange={e => setProvider(e.target.value)}
              className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-dark-subtle text-sm font-semibold text-slate-900 dark:text-zinc-100 outline-none"
            >
              {providers.map(prov => (
                <option key={prov} value={prov}>{prov}</option>
              ))}
            </select>
          </div>
        )}

        {scopeType === 'category' && (
          <div>
            <label htmlFor="bulk-price-category" className="block text-xs font-bold text-slate-600 dark:text-zinc-300 mb-1">
              Categoría / grupo
            </label>
            <select
              id="bulk-price-category"
              value={effectiveCategory}
              onChange={e => setCategory(e.target.value)}
              className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-dark-subtle text-sm font-semibold text-slate-900 dark:text-zinc-100 outline-none"
            >
              {categories.map(c => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
        )}

        {scopeType === 'single' && (
          <div>
            <label htmlFor="bulk-price-single" className="block text-xs font-bold text-slate-600 dark:text-zinc-300 mb-1">
              Producto individual
            </label>
            <select
              id="bulk-price-single"
              value={effectiveSingleId}
              onChange={e => setSingleId(Number(e.target.value))}
              className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-dark-subtle text-sm font-semibold text-slate-900 dark:text-zinc-100 outline-none"
            >
              {products.map(p => (
                <option key={p.id} value={p.id}>
                  {p.name} ({formatMoney(p.price)})
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="bulk-price-mode" className="block text-xs font-bold text-slate-600 dark:text-zinc-300 mb-1">
              Modo
            </label>
            <select
              id="bulk-price-mode"
              value={mode}
              onChange={e => setMode(e.target.value as PriceAdjustmentMode)}
              className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-dark-subtle text-sm font-semibold text-slate-900 dark:text-zinc-100 outline-none"
            >
              <option value="percent">Porcentaje (%)</option>
              <option value="amount">Monto fijo ($)</option>
            </select>
          </div>

          <div>
            <label htmlFor="bulk-price-value" className="block text-xs font-bold text-slate-600 dark:text-zinc-300 mb-1">
              {mode === 'percent' ? 'Variación (%)' : 'Variación ($)'}
            </label>
            <div className="relative">
              <input
                id="bulk-price-value"
                type="number"
                step={mode === 'percent' ? '0.5' : '10'}
                min={mode === 'percent' ? '-99' : undefined}
                placeholder={mode === 'percent' ? 'Ej. 15' : 'Ej. 500'}
                value={valueInput}
                onFocus={e => e.target.select()}
                onChange={e => setValueInput(e.target.value)}
                onBlur={() => {
                  if (valueInput.trim() === '' || Number.isNaN(Number(valueInput))) setValueInput('0');
                }}
                className="w-full h-11 pl-3.5 pr-9 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-dark-subtle text-sm font-bold text-slate-900 dark:text-zinc-100 outline-none focus:ring-2 focus:ring-brand/30"
              />
              {mode === 'percent' ? (
                <Percent className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              ) : (
                <DollarSign className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              )}
            </div>
          </div>

          <div>
            <label htmlFor="bulk-price-rounding" className="block text-xs font-bold text-slate-600 dark:text-zinc-300 mb-1">
              Redondeo
            </label>
            <select
              id="bulk-price-rounding"
              value={rounding}
              onChange={e => setRounding(Number(e.target.value) as PriceRoundingStep)}
              className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-dark-subtle text-sm font-semibold text-slate-900 dark:text-zinc-100 outline-none"
            >
              <option value={0}>Sin redondeo</option>
              <option value={10}>A $10</option>
              <option value={50}>A $50</option>
              <option value={100}>A $100</option>
            </select>
          </div>
        </div>

        {target === 'cost' && (
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-zinc-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={recalculateRecipes}
              onChange={e => setRecalculateRecipes(e.target.checked)}
              className="w-4 h-4 accent-brand rounded"
            />
            <RefreshCw className="w-3.5 h-3.5 text-brand dark:text-emerald-400" />
            Recalcular automáticamente el costo de productos con receta
          </label>
        )}

        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-dark-subtle/60 p-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-slate-700 dark:text-zinc-200">
              Vista previa: {plan.changes.length} producto(s) a actualizar
            </span>
            {plan.zeroSkipped > 0 && (
              <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                {plan.zeroSkipped} en $0 omitido(s)
              </span>
            )}
          </div>

          {plan.changes.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              {validValue
                ? 'Ningún producto cambia con los criterios seleccionados.'
                : 'Ingresá un valor distinto de 0.'}
            </p>
          ) : (
            <div className="max-h-48 overflow-y-auto divide-y divide-slate-200/70 dark:divide-white/5 text-xs">
              {plan.changes.slice(0, 30).map(ch => (
                <div key={ch.id} className="py-1.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-800 dark:text-zinc-100 truncate block">
                      {ch.name}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                      {ch.category}
                      {ch.provider ? ` · ${ch.provider}` : ''}
                      {ch.viaRecipe ? ' · por receta' : ''}
                    </span>
                  </div>
                  <div className="shrink-0 font-mono text-right space-y-0.5">
                    {ch.newPrice !== undefined && ch.oldPrice !== undefined && (
                      <div>
                        <span className="text-slate-400 line-through mr-1.5">{formatMoney(ch.oldPrice)}</span>
                        <span className="font-bold text-emerald-600 dark:text-emerald-400">{formatMoney(ch.newPrice)}</span>
                      </div>
                    )}
                    {ch.newTakeawayPrice !== undefined && ch.oldTakeawayPrice !== undefined && (
                      <div className="text-[11px]">
                        <span className="text-slate-400 mr-1">TW:</span>
                        <span className="text-slate-400 line-through mr-1.5">{formatMoney(ch.oldTakeawayPrice)}</span>
                        <span className="font-bold text-emerald-600 dark:text-emerald-400">{formatMoney(ch.newTakeawayPrice)}</span>
                      </div>
                    )}
                    {ch.newCost !== undefined && ch.oldCost !== undefined && (
                      <div>
                        <span className="text-slate-400 line-through mr-1.5">{formatMoney(ch.oldCost)}</span>
                        <span className="font-bold text-emerald-600 dark:text-emerald-400">{formatMoney(ch.newCost)}</span>
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {plan.changes.length > 30 && (
                <div className="py-1.5 text-center text-[11px] text-slate-500 dark:text-zinc-400">
                  ... y {plan.changes.length - 30} más
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button
            onClick={handleApply}
            disabled={saving || !validValue || plan.changes.length === 0}
          >
            {saving ? 'Aplicando...' : `Aplicar ajuste (${plan.changes.length})`}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
