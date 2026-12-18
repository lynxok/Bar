import React, { useState, useRef } from 'react';
import { Barcode, CheckCircle2, Keyboard, Radio, Save } from 'lucide-react';
import { Card } from './ui/Card';
import { Button } from './ui/Button';
import { Input } from './ui/Input';
import { useToast } from './ui/Toast';
import {
  BarcodeScannerConfig,
  loadBarcodeScannerConfig,
  PREFIX_PRESETS,
  saveBarcodeScannerConfig,
} from '../lib/barcodeScanner';
import { useBarcodeScanner } from '../hooks/useBarcodeScanner';
import { cn } from '../lib/utils';

export function BarcodeScannerSettings() {
  const { showToast } = useToast();
  const [config, setConfig] = useState<BarcodeScannerConfig>(() => loadBarcodeScannerConfig());
  const [saving, setSaving] = useState(false);
  const [lastTestCode, setLastTestCode] = useState<string>('');
  const testInputRef = useRef<HTMLInputElement>(null);

  useBarcodeScanner({
    enabled: config.enabled,
    onFocusInput: () => {
      testInputRef.current?.focus();
    },
    onScan: (code) => {
      setLastTestCode(code);
      showToast(`Lectura detectada: ${code}`, 'success');
    },
  });

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await saveBarcodeScannerConfig(config);
      setConfig(res.config);
      if (res.config.mode === 'prefix' && res.registered === false) {
        showToast(
          `Configuración guardada, pero Windows no pudo registrar el atajo global "${res.config.prefixShortcut}". Probá con otro (ej. F12 o Ctrl+Shift+B).`,
          'warning'
        );
      } else {
        showToast('Configuración del lector de barras guardada.', 'success');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200 max-w-4xl">
      <Card className="p-6 space-y-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-primary/10 text-primary">
              <Barcode className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-zinc-100">
                Lector de Código de Barras (USB-HID)
              </h3>
              <p className="text-sm text-slate-500 dark:text-zinc-400">
                Elegí cómo LYNX BarOS detecta las lecturas y enfoca el campo de búsqueda.
              </p>
            </div>
          </div>

          <label className="flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={config.enabled}
              onChange={(e) => setConfig((prev) => ({ ...prev, enabled: e.target.checked }))}
              className="w-4 h-4 accent-emerald-600 rounded"
            />
            <span className="text-sm font-semibold text-slate-700 dark:text-zinc-200">
              Activo
            </span>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Opción 1: Automático USB-HID */}
          <button
            type="button"
            onClick={() => setConfig((prev) => ({ ...prev, mode: 'auto_hid' }))}
            className={cn(
              'text-left p-4 rounded-xl border-2 transition-all space-y-2',
              config.mode === 'auto_hid'
                ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/20'
                : 'border-slate-200 dark:border-zinc-800 hover:border-slate-300 dark:hover:border-zinc-700'
            )}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-zinc-100">
                <Radio className="w-4 h-4 text-emerald-600" />
                Opción 1: Automático (Sin prefijo)
              </div>
              {config.mode === 'auto_hid' && <CheckCircle2 className="w-5 h-5 text-emerald-600" />}
            </div>
            <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
              Recomendado para <strong>Nictom 3100</strong>. Detecta la ráfaga rápida del lector y
              enfoca el campo de venta automáticamente aunque el cursor esté en otro lado de la app.
            </p>
          </button>

          {/* Opción 2: Con Prefijo / Atajo Global */}
          <button
            type="button"
            onClick={() => setConfig((prev) => ({ ...prev, mode: 'prefix' }))}
            className={cn(
              'text-left p-4 rounded-xl border-2 transition-all space-y-2',
              config.mode === 'prefix'
                ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/20'
                : 'border-slate-200 dark:border-zinc-800 hover:border-slate-300 dark:hover:border-zinc-700'
            )}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-zinc-100">
                <Keyboard className="w-4 h-4 text-emerald-600" />
                Opción 2: Con Prefijo / Atajo Global
              </div>
              {config.mode === 'prefix' && <CheckCircle2 className="w-5 h-5 text-emerald-600" />}
            </div>
            <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
              Si tu lector envía una tecla prefijo antes del código, trae LYNX BarOS al frente desde
              otras ventanas de Windows y enfoca el campo de lectura.
            </p>
          </button>
        </div>

        {config.mode === 'auto_hid' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-slate-50 dark:bg-zinc-900/60 border border-slate-200 dark:border-zinc-800">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400 mb-1.5">
                Velocidad máx. entre teclas (ms)
              </label>
              <Input
                type="number"
                min={15}
                max={300}
                value={config.maxInterKeyMs}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, maxInterKeyMs: Number(e.target.value) || 50 }))
                }
              />
              <p className="text-[11px] text-slate-500 mt-1">Por defecto: 50 ms.</p>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400 mb-1.5">
                Longitud mínima del código
              </label>
              <Input
                type="number"
                min={1}
                max={32}
                value={config.minLength}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, minLength: Number(e.target.value) || 4 }))
                }
              />
              <p className="text-[11px] text-slate-500 mt-1">Por defecto: 4 caracteres.</p>
            </div>
          </div>
        ) : (
          <div className="space-y-3 p-4 rounded-xl bg-slate-50 dark:bg-zinc-900/60 border border-slate-200 dark:border-zinc-800">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
              Prefijo / Atajo global a escuchar
            </label>
            <div className="flex flex-wrap gap-2">
              {PREFIX_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setConfig((prev) => ({ ...prev, prefixShortcut: preset }))}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-xs font-bold border transition-all',
                    config.prefixShortcut === preset
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 border-slate-200 dark:border-zinc-700 hover:border-emerald-500'
                  )}
                >
                  {preset.replace('CommandOrControl', 'Ctrl')}
                </button>
              ))}
            </div>
            <div className="pt-1">
              <Input
                value={config.prefixShortcut}
                onChange={(e) => setConfig((prev) => ({ ...prev, prefixShortcut: e.target.value }))}
                placeholder="Ej: F12 o CommandOrControl+Shift+B"
              />
            </div>
          </div>
        )}

        {/* Prueba en vivo */}
        <div className="p-4 rounded-xl border border-dashed border-slate-300 dark:border-zinc-700 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
              Probar lector
            </span>
            {lastTestCode && (
              <span className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400">
                Último código: {lastTestCode}
              </span>
            )}
          </div>
          <Input
            ref={testInputRef}
            value={lastTestCode}
            onChange={(e) => setLastTestCode(e.target.value)}
            placeholder="Escaneá un código de barras ahora para probar..."
          />
        </div>

        <div className="flex justify-end">
          <Button onClick={handleSave} disabled={saving} className="gap-2">
            <Save className="w-4 h-4" />
            {saving ? 'Guardando...' : 'Guardar configuración'}
          </Button>
        </div>
      </Card>
    </div>
  );
}
