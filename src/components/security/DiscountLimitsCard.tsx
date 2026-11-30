import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Percent } from 'lucide-react';
import { db } from '../../db/database';
import { DEFAULT_DISCOUNT_LIMITS, discountLimitFor } from '../../lib/discounts';
import { LoggerService } from '../../lib/LoggerService';
import { getStoredUser } from '../../lib/auth';
import { Card } from '../ui/Card';
import { useToast } from '../ui/Toast';

const ROLES = [
  { key: 'cajero', label: 'Cajero' },
  { key: 'mozo', label: 'Mozo' },
  { key: 'cocinero', label: 'Cocinero' },
] as const;

type Draft = Record<(typeof ROLES)[number]['key'], string>;

/** Tope de descuento por rol (lo valida también el servidor de la PC principal). */
export function DiscountLimitsCard() {
  const { showToast } = useToast();
  const config = useLiveQuery(() => db.loyaltyConfig.get('global'), []);
  const [draft, setDraft] = useState<Draft>({
    cajero: String(DEFAULT_DISCOUNT_LIMITS.cajero), mozo: String(DEFAULT_DISCOUNT_LIMITS.mozo), cocinero: String(DEFAULT_DISCOUNT_LIMITS.cocinero),
  });

  useEffect(() => {
    const limits = config?.staffDiscountLimits;
    setDraft({
      cajero: String(discountLimitFor('cajero', limits)),
      mozo: String(discountLimitFor('mozo', limits)),
      cocinero: String(discountLimitFor('cocinero', limits)),
    });
  }, [config]);

  const save = async () => {
    const next = Object.fromEntries(ROLES.map(r => {
      const v = Number(draft[r.key]);
      return [r.key, Number.isFinite(v) ? Math.min(100, Math.max(0, Math.round(v))) : DEFAULT_DISCOUNT_LIMITS[r.key]];
    }));
    const current = await db.loyaltyConfig.get('global');
    if (current) await db.loyaltyConfig.update('global', { staffDiscountLimits: next });
    else await db.loyaltyConfig.put({ id: 'global', pointValue: 1, tierConfig: [], promotions: [], staffDiscountLimits: next });
    await LoggerService.audit('CONFIG', 'SEGURIDAD', `Topes de descuento: cajero ${next.cajero}%, mozo ${next.mozo}%, cocinero ${next.cocinero}%`, String(getStoredUser()?.id ?? 'system'), getStoredUser()?.name || 'Sistema');
    showToast('Topes de descuento guardados', 'success');
  };

  return (
    <Card className="p-5">
      <div className="flex flex-col md:flex-row md:items-end gap-4">
        <div className="flex-1">
          <h2 className="font-bold text-slate-800 dark:text-zinc-100 flex items-center gap-2">
            <Percent className="w-4 h-4 text-brand dark:text-emerald-400" /> Descuento máximo por rol
          </h2>
          <p className="text-sm text-slate-500 dark:text-zinc-400 mt-1">
            Admin y Superadmin no tienen tope. Para descuentos mayores, cobra un encargado.
          </p>
        </div>
        {ROLES.map(r => (
          <label key={r.key} className="space-y-1">
            <span className="text-xs font-semibold text-slate-500 uppercase dark:text-zinc-400">{r.label} (%)</span>
            <input
              type="number" min={0} max={100} value={draft[r.key]}
              onFocus={e => e.target.select()}
              onChange={e => setDraft(d => ({ ...d, [r.key]: e.target.value }))}
              className="w-24 h-10 px-3 rounded-xl border border-slate-200 bg-white font-bold outline-none focus:border-brand dark:bg-white/5 dark:border-white/10 dark:text-zinc-100"
            />
          </label>
        ))}
        <button onClick={save} className="h-10 px-4 rounded-xl bg-brand text-white font-bold text-sm hover:opacity-90 active:scale-95 transition-all">
          Guardar
        </button>
      </div>
    </Card>
  );
}
