import { useState, type ChangeEvent } from 'react';
import { X, Upload, CheckCircle2, AlertTriangle } from 'lucide-react';
import { formatMoney } from '../lib/format';
import { parseProductsCsv } from '../lib/importers/csvProducts';
import { applyLegacyImport, type ApplyImportResult, type ImportPreview } from '../lib/importers/applyImport';

interface CsvImportModalProps {
  onClose: () => void;
}

export function CsvImportModal({ onClose }: CsvImportModalProps) {
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [conflictMode, setConflictMode] = useState<'skip' | 'update'>('skip');
  const [error, setError] = useState<string | null>(null);
  const [isApplying, setIsApplying] = useState(false);
  const [result, setResult] = useState<ApplyImportResult | null>(null);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setResult(null);
    try {
      const text = await file.text();
      const parsed = parseProductsCsv(text, file.name);
      setPreview(parsed);
    } catch (err) {
      setPreview(null);
      setError(err instanceof Error ? err.message : 'No se pudo leer el archivo CSV.');
    }
  };

  const handleApply = async () => {
    if (!preview) return;
    setIsApplying(true);
    setError(null);
    try {
      const res = await applyLegacyImport(preview, {
        importProducts: true,
        importCustomers: false,
        importOrders: false,
        importBusinessName: false,
        conflictMode,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al importar productos.');
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden border border-slate-200 dark:bg-[var(--bg-surface)] dark:border-white/10"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-100 flex justify-between items-center bg-slate-50 shrink-0 dark:border-white/10 dark:bg-[var(--color-paper-subtle)]">
          <div>
            <h2 className="font-bold text-lg text-slate-800 dark:text-zinc-100">Importar Productos desde CSV</h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400">Compatible con exportación de WidePOS y planillas CSV estándar.</p>
          </div>
          <button onClick={onClose} className="p-2 text-slate-400 hover:bg-slate-200 rounded-full transition-colors dark:text-zinc-400">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 rounded-xl p-6 bg-slate-50 hover:border-brand hover:bg-emerald-50/40 transition-colors cursor-pointer dark:border-white/15 dark:bg-[var(--color-paper-subtle)]">
            <Upload className="w-7 h-7 text-brand mb-2 dark:text-emerald-400" />
            <span className="text-sm font-bold text-slate-700 dark:text-zinc-200">
              {preview ? `Archivo: ${preview.fileName}` : 'Seleccionar archivo .csv'}
            </span>
            <span className="text-xs text-slate-500 mt-1 dark:text-zinc-400">Separado por punto y coma (;) o coma (,)</span>
            <input type="file" accept=".csv,text/csv" onChange={handleFileChange} className="hidden" />
          </label>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium dark:bg-rose-950/30 dark:border-rose-800 dark:text-rose-300">
              {error}
            </div>
          )}

          {preview && !result && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 dark:bg-[var(--color-paper-subtle)] dark:border-white/10">
                  <div className="text-xs font-bold text-slate-500 uppercase dark:text-zinc-400">Productos</div>
                  <div className="text-xl font-bold text-slate-800 dark:text-zinc-100">{preview.summary.products}</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 dark:bg-[var(--color-paper-subtle)] dark:border-white/10">
                  <div className="text-xs font-bold text-slate-500 uppercase dark:text-zinc-400">Categorías</div>
                  <div className="text-xl font-bold text-slate-800 dark:text-zinc-100">{preview.summary.categories.length}</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 col-span-2 sm:col-span-1 dark:bg-[var(--color-paper-subtle)] dark:border-white/10">
                  <div className="text-xs font-bold text-slate-500 uppercase mb-1 dark:text-zinc-400">Duplicados</div>
                  <select
                    value={conflictMode}
                    onChange={(e) => setConflictMode(e.target.value as 'skip' | 'update')}
                    className="w-full bg-white border border-slate-200 rounded-lg px-2 py-1 text-xs font-semibold text-slate-700 dark:bg-[var(--bg-surface)] dark:border-white/10 dark:text-zinc-200"
                  >
                    <option value="skip">Omitir existentes</option>
                    <option value="update">Actualizar existentes</option>
                  </select>
                </div>
              </div>

              {preview.warnings.length > 0 && (
                <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium dark:bg-amber-950/30 dark:border-amber-800 dark:text-amber-300">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>{preview.warnings.join(' ')}</div>
                </div>
              )}

              <div>
                <div className="text-xs font-bold text-slate-500 uppercase mb-2 dark:text-zinc-400">
                  Vista previa (primeros {Math.min(10, preview.data.products.length)} de {preview.data.products.length})
                </div>
                <div className="border border-slate-200 rounded-xl overflow-hidden dark:border-white/10">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-500 uppercase dark:bg-[var(--color-paper-subtle)] dark:text-zinc-400">
                      <tr>
                        <th className="px-3 py-2">Nombre</th>
                        <th className="px-3 py-2">Código</th>
                        <th className="px-3 py-2">Categoría</th>
                        <th className="px-3 py-2 text-right">Stock</th>
                        <th className="px-3 py-2 text-right">Costo</th>
                        <th className="px-3 py-2 text-right">Precio</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/10">
                      {preview.data.products.slice(0, 10).map((p, idx) => (
                        <tr key={`${p.sku}-${idx}`} className="text-slate-700 dark:text-zinc-200">
                          <td className="px-3 py-2 font-medium truncate max-w-[200px]">{p.name}</td>
                          <td className="px-3 py-2 text-slate-500 dark:text-zinc-400">{p.barcode || p.sku}</td>
                          <td className="px-3 py-2">{p.category}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{p.stock}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{formatMoney(p.cost)}</td>
                          <td className="px-3 py-2 text-right font-semibold tabular-nums">{formatMoney(p.price)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {result && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 space-y-1 dark:bg-emerald-950/30 dark:border-emerald-800 dark:text-emerald-300">
              <div className="flex items-center gap-2 font-bold text-sm">
                <CheckCircle2 className="w-5 h-5" />
                Importación completada
              </div>
              <p className="text-xs">
                Agregados: <strong>{result.productsAdded}</strong> · Actualizados: <strong>{result.productsUpdated}</strong> · Omitidos: <strong>{result.productsSkipped}</strong>
              </p>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-100 bg-slate-50 flex justify-end gap-3 shrink-0 dark:border-white/10 dark:bg-[var(--color-paper-subtle)]">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-bold text-slate-600 hover:bg-slate-200 transition-colors dark:text-zinc-300"
          >
            {result ? 'Cerrar' : 'Cancelar'}
          </button>
          {!result && (
            <button
              onClick={handleApply}
              disabled={!preview || isApplying}
              className="px-5 py-2 bg-brand text-white text-sm font-bold rounded-xl hover:bg-brand-hover transition-colors disabled:opacity-50"
            >
              {isApplying ? 'Importando...' : 'Importar productos'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
