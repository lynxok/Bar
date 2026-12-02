import { useMemo, useState } from 'react';
import { Percent, RefreshCw } from 'lucide-react';
import type { Product } from '../db/database';
import { formatMoney } from '../lib/format';
import { planBulkCostAdjustment, type CostAdjustmentScope } from '../lib/stock';
import { LoggerService } from '../lib/LoggerService';
import { useToast } from './ui/Toast';
import { Button } from './ui/Button';
import { Modal } from './ui/Modal';

interface BulkCostModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  categories: string[];
  selectedIds: number[];
  updateProduct: (id: number, updates: Partial<Product>) => Promise<void>;
  onApplied?: () => void;
}

export function BulkCostModal({
  isOpen,
  onClose,
  products,
  categories,
  selectedIds,
  updateProduct,
  onApplied,
}: BulkCostModalProps) {
  const { showToast } = useToast();
  const [scopeType, setScopeType] = useState<'all' | 'category' | 'ids'>(() =>
    selectedIds.length > 0 ? 'ids' : 'all'
  );
  const [category, setCategory] = useState(() => categories[0] || '');
  const [percentInput, setPercentInput] = useState('10');
  const [recalculateRecipes, setRecalculateRecipes] = useState(true);
  const [saving, setSaving] = useState(false);

  const percent = percentInput.trim() === '' ? NaN : Number(percentInput);
  const effectiveCategory = category || categories[0] || '';

  const scope: CostAdjustmentScope = useMemo(() => {
    if (scopeType === 'category') return { type: 'category', category: effectiveCategory };
    if (scopeType === 'ids') return { type: 'ids', ids: selectedIds };
    return { type: 'all' };
  }, [scopeType, effectiveCategory, selectedIds]);

  const plan = useMemo(
    () => planBulkCostAdjustment(products, percent, scope, { recalculateRecipes }),
    [products, percent, scope, recalculateRecipes]
  );

  const validPercent = Number.isFinite(percent) && percent !== 0 && percent > -100;

  const handleApply = async () => {
    if (!validPercent || plan.changes.length === 0) return;
    setSaving(true);
    try {
      for (const ch of plan.changes) {
        await updateProduct(ch.id, { cost: ch.newCost });
      }
      const scopeLabel =
        scope.type === 'all'
          ? 'todos los productos'
          : scope.type === 'category'
          ? `categoría "${scope.category}"`
          : `${scope.ids.length} seleccionado(s)`;
      await LoggerService.audit(
        'BULK_COST_UPDATE',
        'INVENTORY',
        `Ajuste de costo ${percent > 0 ? '+' : ''}${percent}% en ${scopeLabel}: ${plan.changes.length} producto(s) actualizados`
      ).catch(() => {});
      showToast(`Costos actualizados en ${plan.changes.length} producto(s).`, 'success');
      onApplied?.();
      onClose();
    } catch (err: any) {
      showToast(err?.message || 'Error al actualizar los costos.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Ajustar costo de compra (%)"
      description="Aplicá un aumento o descuento porcentual al costo unitario de todos los productos o un grupo."
      maxWidth="lg"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="bulk-cost-scope" className="block text-xs font-bold text-slate-600 dark:text-zinc-300 mb-1">
              Aplicar sobre
            </label>
            <select
              id="bulk-cost-scope"
              value={scopeType}
              onChange={e => setScopeType(e.target.value as 'all' | 'category' | 'ids')}
              className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-dark-subtle text-sm font-semibold text-slate-900 dark:text-zinc-100 outline-none focus:ring-2 focus:ring-brand/30"
            >
              <option value="all">Todos los productos ({products.length})</option>
              <option value="category">Por categoría / grupo</option>
              <option value="ids" disabled={selectedIds.length === 0}>
                Productos seleccionados ({selectedIds.length})
              </option>
            </select>
          </div>

          <div>
            <label htmlFor="bulk-cost-percent" className="block text-xs font-bold text-slate-600 dark:text-zinc-300 mb-1">
              Porcentaje de variación (%)
            </label>
            <div className="relative">
              <input
                id="bulk-cost-percent"
                type="number"
                step="0.5"
                min="-99"
                placeholder="Ej. 15"
                value={percentInput}
                onFocus={e => e.target.select()}
                onChange={e => setPercentInput(e.target.value)}
                onBlur={() => {
                  if (percentInput.trim() === '' || Number.isNaN(Number(percentInput))) setPercentInput('0');
                }}
                className="w-full h-11 pl-3.5 pr-9 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-dark-subtle text-sm font-bold text-slate-900 dark:text-zinc-100 outline-none focus:ring-2 focus:ring-brand/30"
              />
              <Percent className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            </div>
          </div>
        </div>

        {scopeType === 'category' && (
          <div>
            <label htmlFor="bulk-cost-category" className="block text-xs font-bold text-slate-600 dark:text-zinc-300 mb-1">
              Categoría / grupo
            </label>
            <select
              id="bulk-cost-category"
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

        <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-zinc-300 cursor-pointer">
          <input
            type="checkbox"
            checked={recalculateRecipes}
            onChange={e => setRecalculateRecipes(e.target.checked)}
            className="accent-brand"
          />
          Recalcular automáticamente el costo de productos con receta cuando cambian sus insumos
        </label>

        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between text-xs">
            <span className="font-bold text-slate-700 dark:text-zinc-200">
              Vista previa: {plan.changes.length} producto(s) a actualizar
            </span>
            {plan.zeroCostSkipped > 0 && (
              <span className="text-slate-500 dark:text-zinc-400">
                {plan.zeroCostSkipped} con costo $0 sin cambios
              </span>
            )}
          </div>
          {plan.changes.length === 0 ? (
            <div className="p-4 text-xs text-slate-500 dark:text-zinc-400 text-center">
              {validPercent
                ? 'Ningún producto en este alcance tiene costo mayor a $0 para ajustar.'
                : 'Ingresá un porcentaje distinto de 0% (mayor a -100%).'}
            </div>
          ) : (
            <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-white/10 text-xs">
              {plan.changes.slice(0, 30).map(ch => (
                <div key={ch.id} className="px-3.5 py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-800 dark:text-zinc-100 truncate">
                      {ch.name} {ch.viaRecipe && <span className="text-[11px] text-brand dark:text-emerald-400">(receta)</span>}
                    </div>
                    <div className="text-[11px] text-slate-400">{ch.category}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 tabular-nums">
                    <span className="text-slate-400 line-through">{formatMoney(ch.oldCost)}</span>
                    <span className="font-bold text-brand dark:text-emerald-400">{formatMoney(ch.newCost)}</span>
                  </div>
                </div>
              ))}
              {plan.changes.length > 30 && (
                <div className="px-3.5 py-2 text-[11px] text-slate-400 text-center">
                  Y {plan.changes.length - 30} producto(s) más…
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button
            size="sm"
            onClick={handleApply}
            disabled={saving || !validPercent || plan.changes.length === 0}
          >
            {saving && <RefreshCw className="w-4 h-4 animate-spin" />}
            {saving ? 'Aplicando…' : `Aplicar ajuste (${plan.changes.length})`}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
