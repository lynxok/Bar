import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Database, FileUp, RefreshCw } from 'lucide-react';
import {
  applyLegacyImport,
  inspectLegacyDatabase,
  listLegacyImporters,
  type ApplyImportOptions,
  type ApplyImportResult,
  type ImporterDescriptor,
  type ImportPreview,
} from '../lib/importers/applyImport';
import { formatMoney } from '../lib/format';
import { useBusiness } from '../contexts/BusinessContext';
import { useToast } from './ui/Toast';
import { Button } from './ui/Button';
import { Card } from './ui/Card';
import { StatusBadge } from './ui/StatusBadge';

export function LegacyImportPanel() {
  const { setBusinessName } = useBusiness();
  const { confirm, showToast } = useToast();
  const [importers, setImporters] = useState<ImporterDescriptor[]>([]);
  const [selectedId, setSelectedId] = useState('widepos');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState('');
  const [lastResult, setLastResult] = useState<ApplyImportResult | null>(null);

  const [options, setOptions] = useState<ApplyImportOptions>({
    importProducts: true,
    importCustomers: true,
    importOrders: false,
    importBusinessName: false,
    conflictMode: 'skip',
  });

  useEffect(() => {
    listLegacyImporters()
      .then(list => {
        setImporters(list);
        if (list.length > 0 && !list.some(i => i.id === selectedId)) {
          setSelectedId(list[0].id);
        }
      })
      .catch(() => setImporters([]));
  }, []);

  const currentImporter = importers.find(i => i.id === selectedId) || importers[0];

  const handleSelectFile = async () => {
    if (!currentImporter) return;
    setError('');
    setLastResult(null);
    setLoading(true);
    try {
      const res = await inspectLegacyDatabase(currentImporter.id);
      if (!res) return;
      setPreview(res);
      setOptions({
        importProducts: res.summary.products > 0,
        importCustomers: res.summary.customers > 0,
        importOrders: false,
        importBusinessName: false,
        conflictMode: 'skip',
      });
    } catch (err: any) {
      setError(err?.message || 'No se pudo leer la base de datos seleccionada.');
    } finally {
      setLoading(false);
    }
  };

  const handleApply = async () => {
    if (!preview) return;
    const anythingSelected =
      (options.importProducts && preview.summary.products > 0) ||
      (options.importCustomers && preview.summary.customers > 0) ||
      (options.importOrders && preview.summary.orders > 0) ||
      (options.importBusinessName && !!preview.business?.name);

    if (!anythingSelected) {
      setError('Seleccioná al menos un tipo de dato para importar.');
      return;
    }

    const ok = await confirm({
      title: `Importar desde ${preview.importerName}`,
      message: `Se incorporarán los datos elegidos desde "${preview.fileName}" a BarOS.\n\nAntes se guardará automáticamente una copia de seguridad del estado actual. ¿Continuar?`,
      confirmText: 'Importar datos',
      cancelText: 'Cancelar',
    });
    if (!ok) return;

    setError('');
    setApplying(true);
    try {
      const res = await applyLegacyImport(preview, options, { setBusinessName });
      setLastResult(res);
      setPreview(null);
      showToast(
        `Importación lista: +${res.productsAdded} productos, +${res.customersAdded} clientes, +${res.ordersAdded} ventas.`,
        'success'
      );
    } catch (err: any) {
      setError(err?.message || 'Error al guardar los datos importados.');
    } finally {
      setApplying(false);
    }
  };

  return (
    <Card className="overflow-hidden">
      <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4 flex-wrap bg-slate-50 dark:bg-dark-subtle">
        <div className="flex items-center gap-3">
          <Database className="w-5 h-5 text-brand dark:text-emerald-400" />
          <div>
            <h2 className="font-bold text-lg text-slate-800 dark:text-zinc-100">Importar desde otro sistema</h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Migrá catálogo, clientes y ventas desde bases de datos de sistemas anteriores sin pisar tus datos actuales.
            </p>
          </div>
        </div>
        <StatusBadge variant="neutral">Solo lectura sobre origen</StatusBadge>
      </div>

      <div className="p-6 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-3 items-end">
          <div>
            <label htmlFor="legacy-importer-select" className="block text-xs font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider mb-1.5">
              Sistema anterior
            </label>
            <select
              id="legacy-importer-select"
              value={selectedId}
              onChange={e => {
                setSelectedId(e.target.value);
                setPreview(null);
                setError('');
                setLastResult(null);
              }}
              className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-dark-subtle text-sm font-semibold text-slate-900 dark:text-zinc-100 outline-none focus:ring-2 focus:ring-brand/30"
            >
              {importers.map(imp => (
                <option key={imp.id} value={imp.id}>
                  {imp.name} ({imp.extensions.map(x => `.${x}`).join(', ')})
                </option>
              ))}
            </select>
            {currentImporter && (
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1.5">{currentImporter.description}</p>
            )}
          </div>

          <Button onClick={handleSelectFile} disabled={loading || applying || importers.length === 0} className="h-11">
            {loading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <FileUp className="w-4 h-4" />}
            {loading ? 'Leyendo archivo…' : 'Seleccionar base de datos…'}
          </Button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/40 text-xs font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {lastResult && (
          <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50 text-xs text-emerald-800 dark:text-emerald-300 space-y-1">
            <div className="font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" /> Importación completada (se creó copia de seguridad previa)
            </div>
            <p>
              Productos: {lastResult.productsAdded} nuevos, {lastResult.productsUpdated} actualizados, {lastResult.productsSkipped} omitidos ·
              Clientes: {lastResult.customersAdded} nuevos ({lastResult.customersSkipped} omitidos) ·
              Ventas: {lastResult.ordersAdded} importadas ({lastResult.ordersSkipped} ya existentes).
            </p>
          </div>
        )}

        {preview && (
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] p-5 space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-zinc-100">
                  {preview.importerName} · <span className="font-mono text-xs">{preview.fileName}</span>
                </div>
                {preview.business?.name && (
                  <div className="text-xs text-slate-500 dark:text-zinc-400">
                    Comercio detectado: <strong>{preview.business.name}</strong>
                    {preview.business.address ? ` (${preview.business.address})` : ''}
                  </div>
                )}
              </div>
              <div className="text-xs text-slate-500 dark:text-zinc-400">
                Rubros: {preview.summary.categories.join(', ') || 'General'}
              </div>
            </div>

            {preview.warnings.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/40 text-xs text-amber-800 dark:text-amber-300 space-y-1">
                {preview.warnings.map((w, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-white dark:bg-dark-card border border-slate-200 dark:border-white/10 cursor-pointer">
                <input
                  type="checkbox"
                  checked={options.importProducts}
                  disabled={preview.summary.products === 0}
                  onChange={e => setOptions(o => ({ ...o, importProducts: e.target.checked }))}
                  className="mt-0.5 accent-brand"
                />
                <div>
                  <div className="font-bold text-slate-800 dark:text-zinc-100">Productos y rubros ({preview.summary.products})</div>
                  <div className="text-slate-500 dark:text-zinc-400">
                    Precio, costo, stock, código de barras{preview.summary.deletedProductsSkipped > 0 ? ` (${preview.summary.deletedProductsSkipped} dados de baja omitidos)` : ''}.
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-white dark:bg-dark-card border border-slate-200 dark:border-white/10 cursor-pointer">
                <input
                  type="checkbox"
                  checked={options.importCustomers}
                  disabled={preview.summary.customers === 0}
                  onChange={e => setOptions(o => ({ ...o, importCustomers: e.target.checked }))}
                  className="mt-0.5 accent-brand"
                />
                <div>
                  <div className="font-bold text-slate-800 dark:text-zinc-100">Clientes ({preview.summary.customers})</div>
                  <div className="text-slate-500 dark:text-zinc-400">Omite "Consumidor Final" genérico y duplicados por DNI/CUIT.</div>
                </div>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-white dark:bg-dark-card border border-slate-200 dark:border-white/10 cursor-pointer">
                <input
                  type="checkbox"
                  checked={options.importOrders}
                  disabled={preview.summary.orders === 0}
                  onChange={e => setOptions(o => ({ ...o, importOrders: e.target.checked }))}
                  className="mt-0.5 accent-brand"
                />
                <div>
                  <div className="font-bold text-slate-800 dark:text-zinc-100">Historial de ventas ({preview.summary.orders})</div>
                  <div className="text-slate-500 dark:text-zinc-400">Opcional: suma tickets pasados a Analítica y Finanzas (sin afectar el turno actual).</div>
                </div>
              </label>

              {preview.business?.name && (
                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-white dark:bg-dark-card border border-slate-200 dark:border-white/10 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={options.importBusinessName}
                    onChange={e => setOptions(o => ({ ...o, importBusinessName: e.target.checked }))}
                    className="mt-0.5 accent-brand"
                  />
                  <div>
                    <div className="font-bold text-slate-800 dark:text-zinc-100">Nombre del local</div>
                    <div className="text-slate-500 dark:text-zinc-400">Cambiar a "{preview.business.name}".</div>
                  </div>
                </label>
              )}
            </div>

            {options.importProducts && preview.summary.products > 0 && (
              <div className="flex items-center justify-between flex-wrap gap-3 text-xs">
                <span className="font-semibold text-slate-700 dark:text-zinc-300">Si un producto ya existe en BarOS (mismo código o nombre):</span>
                <select
                  value={options.conflictMode}
                  onChange={e => setOptions(o => ({ ...o, conflictMode: e.target.value as 'skip' | 'update' }))}
                  className="h-9 px-3 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-dark-card font-semibold text-slate-800 dark:text-zinc-100"
                >
                  <option value="skip">Omitir el existente (conservar datos actuales)</option>
                  <option value="update">Actualizar precio, costo y stock</option>
                </select>
              </div>
            )}

            {preview.data.products.length > 0 && (
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-dark-card">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-white/5 text-slate-500 dark:text-zinc-400">
                    <tr>
                      <th className="px-3 py-2">Código</th>
                      <th className="px-3 py-2">Producto</th>
                      <th className="px-3 py-2">Rubro</th>
                      <th className="px-3 py-2 text-right">Stock</th>
                      <th className="px-3 py-2 text-right">Costo</th>
                      <th className="px-3 py-2 text-right">Precio</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/10">
                    {preview.data.products.slice(0, 5).map((p, idx) => (
                      <tr key={idx}>
                        <td className="px-3 py-2 font-mono text-slate-500 dark:text-zinc-400">{p.sku}</td>
                        <td className="px-3 py-2 font-semibold text-slate-800 dark:text-zinc-100">{p.name}</td>
                        <td className="px-3 py-2 text-slate-600 dark:text-zinc-300">{p.category}</td>
                        <td className="px-3 py-2 text-right">{p.stock}</td>
                        <td className="px-3 py-2 text-right">{formatMoney(p.cost)}</td>
                        <td className="px-3 py-2 text-right font-bold">{formatMoney(p.price)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {preview.data.products.length > 5 && (
                  <div className="px-3 py-1.5 text-[11px] text-slate-400 bg-slate-50/50 dark:bg-white/[0.02]">
                    Mostrando 5 de {preview.data.products.length} productos…
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <Button variant="ghost" size="sm" onClick={() => setPreview(null)} disabled={applying}>
                Descartar
              </Button>
              <Button size="sm" onClick={handleApply} disabled={applying}>
                {applying ? <RefreshCw className="w-4 h-4 animate-spin" /> : null}
                {applying ? 'Importando…' : 'Confirmar importación'}
              </Button>
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
