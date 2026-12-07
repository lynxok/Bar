import React, { useEffect, useState, useCallback } from 'react';
import {
  Beer,
  AlertTriangle,
  Plus,
  Droplets,
  CheckCircle2,
  Archive,
  RefreshCw,
  X,
} from 'lucide-react';
import { db } from '../lib/database';
import {
  type Keg,
  getKegLevelPct,
  isKegLow,
  pourFromKeg,
} from '../lib/kegs';

type TabMode = 'active' | 'reserve';

export function Kegs() {
  const [kegs, setKegs] = useState<Keg[]>([]);
  const [tab, setTab] = useState<TabMode>('active');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Modal state for "Pinchar barril"
  const [showTapModal, setShowTapModal] = useState(false);
  const [tapNumber, setTapNumber] = useState('1');
  const [beerName, setBeerName] = useState('');
  const [style, setStyle] = useState('');
  const [capacityLiters, setCapacityLiters] = useState('50');
  const [initialStatus, setInitialStatus] = useState<'active' | 'reserve'>('active');

  // Modal state for "Registrar purga/merma"
  const [wasteKeg, setWasteKeg] = useState<Keg | null>(null);
  const [wasteMlInput, setWasteMlInput] = useState('250');

  const getKegsTable = () => {
    try {
      return (db as any).table('kegs');
    } catch {
      return null;
    }
  };

  const loadKegs = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const table = getKegsTable();
      if (!table) {
        setKegs([]);
        setErrorMsg('Tabla de barriles no inicializada en la base local.');
        return;
      }
      const rows = (await table.toArray()) as Keg[];
      setKegs(rows.sort((a, b) => a.tapNumber - b.tapNumber));
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Error al cargar barriles'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadKegs();
  }, [loadKegs]);

  const handleTapNewKeg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!beerName.trim()) return;

    const capacityMl = Math.max(1000, Number(capacityLiters) * 1000 || 50000);
    const now = new Date().toISOString();
    const newKeg: Keg = {
      tapNumber: Math.max(1, Number(tapNumber) || 1),
      beerName: beerName.trim(),
      style: style.trim() || undefined,
      capacityMl,
      remainingMl: capacityMl,
      wasteMl: 0,
      status: initialStatus,
      tappedAt: initialStatus === 'active' ? now : undefined,
      updatedAt: now,
    };

    try {
      const table = getKegsTable();
      if (table) {
        const id = await table.add(newKeg);
        setKegs((prev) =>
          [...prev, { ...newKeg, id }].sort((a, b) => a.tapNumber - b.tapNumber)
        );
      } else {
        setKegs((prev) =>
          [...prev, { ...newKeg, id: Date.now() }].sort(
            (a, b) => a.tapNumber - b.tapNumber
          )
        );
      }
      setShowTapModal(false);
      setBeerName('');
      setStyle('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo pinchar el barril'
      );
    }
  };

  const handleRegisterWaste = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wasteKeg) return;
    const ml = Math.max(0, Number(wasteMlInput) || 0);
    if (ml <= 0) return;

    const poured = pourFromKeg(wasteKeg, ml, 0);
    const updated: Keg = {
      ...poured,
      wasteMl: wasteKeg.wasteMl + Math.min(wasteKeg.remainingMl, ml),
    };

    try {
      const table = getKegsTable();
      if (table && updated.id !== undefined) {
        await table.put(updated);
      }
      setKegs((prev) =>
        prev.map((k) => (k.id === updated.id ? updated : k))
      );
      setWasteKeg(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Error al registrar purga/merma'
      );
    }
  };

  const handleMarkEmpty = async (keg: Keg) => {
    const now = new Date().toISOString();
    const updated: Keg = {
      ...keg,
      remainingMl: 0,
      status: 'empty',
      emptiedAt: keg.emptiedAt ?? now,
      updatedAt: now,
    };

    try {
      const table = getKegsTable();
      if (table && updated.id !== undefined) {
        await table.put(updated);
      }
      setKegs((prev) =>
        prev.map((k) => (k.id === updated.id ? updated : k))
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Error al marcar barril vacío'
      );
    }
  };

  const handleActivateReserve = async (keg: Keg) => {
    const now = new Date().toISOString();
    const updated: Keg = {
      ...keg,
      status: 'active',
      tappedAt: now,
      updatedAt: now,
    };

    try {
      const table = getKegsTable();
      if (table && updated.id !== undefined) {
        await table.put(updated);
      }
      setKegs((prev) =>
        prev.map((k) => (k.id === updated.id ? updated : k))
      );
      setTab('active');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Error al activar barril'
      );
    }
  };

  const activeKegs = kegs.filter((k) => k.status === 'active');
  const reserveAndEmptyKegs = kegs.filter((k) => k.status !== 'active');

  return (
    <div className="min-h-screen bg-[#0B0F19] text-slate-100 p-4 md:p-6">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2 text-slate-100">
            <Beer className="w-6 h-6 text-amber-400" />
            Control de Barriles y Canillas
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Niveles en tiempo real, purgas, mermas y reserva de cámara.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadKegs()}
            aria-label="Actualizar barriles"
            className="min-h-[44px] min-w-[44px] px-3 py-2 rounded-lg bg-[#111827] border border-slate-800 text-slate-300 hover:text-white hover:border-slate-700 flex items-center justify-center gap-2 transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
            <span className="hidden sm:inline text-sm">Actualizar</span>
          </button>

          <button
            type="button"
            onClick={() => setShowTapModal(true)}
            aria-label="Pinchar barril"
            className="min-h-[44px] min-w-[44px] px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            <Plus className="w-5 h-5" />
            <span>Pinchar barril</span>
          </button>
        </div>
      </header>

      {errorMsg && (
        <div
          role="alert"
          className="mb-4 p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-sm flex items-center gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-2 mb-6 border-b border-slate-800 pb-3">
        <button
          type="button"
          onClick={() => setTab('active')}
          aria-label="Ver canillas activas"
          className={`min-h-[44px] min-w-[44px] px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
            tab === 'active'
              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
              : 'bg-[#111827] text-slate-400 border border-slate-800 hover:text-slate-200'
          }`}
        >
          Canillas Activas ({activeKegs.length})
        </button>

        <button
          type="button"
          onClick={() => setTab('reserve')}
          aria-label="Ver reserva e histórico"
          className={`min-h-[44px] min-w-[44px] px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-2 transition-colors ${
            tab === 'reserve'
              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
              : 'bg-[#111827] text-slate-400 border border-slate-800 hover:text-slate-200'
          }`}
        >
          <Archive className="w-4 h-4" />
          Reserva / Histórico ({reserveAndEmptyKegs.length})
        </button>
      </div>

      {loading ? (
        <div className="text-slate-400 py-12 text-center">
          Cargando barriles...
        </div>
      ) : tab === 'active' ? (
        activeKegs.length === 0 ? (
          <div className="bg-[#111827] border border-slate-800 rounded-xl p-8 text-center text-slate-400">
            No hay canillas activas. Usá &quot;Pinchar barril&quot; para comenzar.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {activeKegs.map((keg) => {
              const pct = getKegLevelPct(keg);
              const low = isKegLow(keg);
              const litersLeft = (keg.remainingMl / 1000).toFixed(1);
              const totalLiters = (keg.capacityMl / 1000).toFixed(0);

              return (
                <div
                  key={keg.id ?? `${keg.tapNumber}-${keg.beerName}`}
                  className={`bg-[#111827] rounded-xl p-5 border transition-colors ${
                    low ? 'border-rose-500/60' : 'border-slate-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div>
                      <span className="inline-block text-xs font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-800 text-amber-400 mb-1">
                        Canilla #{keg.tapNumber}
                      </span>
                      <h2 className="text-lg font-bold text-slate-100">
                        {keg.beerName}
                      </h2>
                      {keg.style && (
                        <p className="text-xs text-slate-400">{keg.style}</p>
                      )}
                    </div>

                    {low && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/40">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        Barril bajo
                      </span>
                    )}
                  </div>

                  {/* Level bar */}
                  <div className="mb-4">
                    <div className="flex justify-between text-xs text-slate-400 mb-1.5">
                      <span>
                        Restante:{' '}
                        <strong className="text-slate-100">
                          {litersLeft} L
                        </strong>{' '}
                        / {totalLiters} L
                      </span>
                      <span>{pct.toFixed(0)}%</span>
                    </div>
                    <div className="w-full h-3 bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          low
                            ? 'bg-rose-500'
                            : pct < 50
                              ? 'bg-amber-400'
                              : 'bg-emerald-500'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    {keg.wasteMl > 0 && (
                      <p className="text-xs text-slate-500 mt-1.5">
                        Purga/merma acumulada: {(keg.wasteMl / 1000).toFixed(2)} L
                      </p>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setWasteKeg(keg);
                        setWasteMlInput('250');
                      }}
                      aria-label={`Registrar purga o merma en canilla ${keg.tapNumber}`}
                      className="flex-1 min-h-[44px] min-w-[44px] px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Droplets className="w-4 h-4 text-sky-400" />
                      Registrar purga/merma
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleMarkEmpty(keg)}
                      aria-label={`Marcar vacío barril de canilla ${keg.tapNumber}`}
                      className="min-h-[44px] min-w-[44px] px-3 py-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Marcar vacío
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : reserveAndEmptyKegs.length === 0 ? (
        <div className="bg-[#111827] border border-slate-800 rounded-xl p-8 text-center text-slate-400">
          No hay barriles en reserva ni histórico.
        </div>
      ) : (
        <div className="space-y-3">
          {reserveAndEmptyKegs.map((keg) => (
            <div
              key={keg.id ?? `${keg.tapNumber}-${keg.beerName}-${keg.status}`}
              className="bg-[#111827] border border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                    {keg.status === 'reserve' ? 'Reserva' : 'Vacío'}
                  </span>
                  <h3 className="font-semibold text-slate-100">
                    {keg.beerName}
                  </h3>
                  {keg.style && (
                    <span className="text-xs text-slate-400">({keg.style})</span>
                  )}
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  Canilla #{keg.tapNumber} · Capacidad:{' '}
                  {(keg.capacityMl / 1000).toFixed(0)} L · Restante:{' '}
                  {(keg.remainingMl / 1000).toFixed(1)} L
                </p>
              </div>

              {keg.status === 'reserve' && (
                <button
                  type="button"
                  onClick={() => void handleActivateReserve(keg)}
                  aria-label={`Pinchar barril de reserva ${keg.beerName}`}
                  className="min-h-[44px] min-w-[44px] px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors"
                >
                  Pinchar barril
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Modal: Pinchar barril */}
      {showTapModal && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-[#111827] border border-slate-800 rounded-xl w-full max-w-md p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-100">
                Pinchar barril
              </h2>
              <button
                type="button"
                onClick={() => setShowTapModal(false)}
                aria-label="Cerrar modal de pinchar barril"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleTapNewKeg(e)} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Canilla #
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={tapNumber}
                    onChange={(e) => setTapNumber(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-lg bg-[#0B0F19] border border-slate-700 text-slate-100 text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Capacidad (Litros)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={capacityLiters}
                    onChange={(e) => setCapacityLiters(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-lg bg-[#0B0F19] border border-slate-700 text-slate-100 text-sm"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Cerveza
                </label>
                <input
                  type="text"
                  value={beerName}
                  onChange={(e) => setBeerName(e.target.value)}
                  placeholder="Ej: IPA Honey"
                  className="w-full min-h-[44px] px-3 rounded-lg bg-[#0B0F19] border border-slate-700 text-slate-100 text-sm"
                  required
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Estilo (opcional)
                </label>
                <input
                  type="text"
                  value={style}
                  onChange={(e) => setStyle(e.target.value)}
                  placeholder="Ej: American IPA"
                  className="w-full min-h-[44px] px-3 rounded-lg bg-[#0B0F19] border border-slate-700 text-slate-100 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Estado inicial
                </label>
                <select
                  value={initialStatus}
                  onChange={(e) =>
                    setInitialStatus(e.target.value as 'active' | 'reserve')
                  }
                  className="w-full min-h-[44px] px-3 rounded-lg bg-[#0B0F19] border border-slate-700 text-slate-100 text-sm"
                >
                  <option value="active">Activa en canilla</option>
                  <option value="reserve">Reserva en cámara</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowTapModal(false)}
                  aria-label="Cancelar pinchar barril"
                  className="min-h-[44px] min-w-[44px] px-4 py-2 rounded-lg bg-slate-800 text-slate-300 text-sm"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  aria-label="Confirmar pinchar barril"
                  className="min-h-[44px] min-w-[44px] px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm"
                >
                  Confirmar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Registrar purga/merma */}
      {wasteKeg && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-[#111827] border border-slate-800 rounded-xl w-full max-w-sm p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-100">
                Registrar purga / merma
              </h2>
              <button
                type="button"
                onClick={() => setWasteKeg(null)}
                aria-label="Cerrar modal de purga o merma"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-400 mb-3">
              Canilla #{wasteKeg.tapNumber} · {wasteKeg.beerName}
            </p>

            <form
              onSubmit={(e) => void handleRegisterWaste(e)}
              className="space-y-4"
            >
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Cantidad (ml)
                </label>
                <input
                  type="number"
                  min={1}
                  value={wasteMlInput}
                  onChange={(e) => setWasteMlInput(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg bg-[#0B0F19] border border-slate-700 text-slate-100 text-sm"
                  required
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setWasteKeg(null)}
                  aria-label="Cancelar registro de purga"
                  className="min-h-[44px] min-w-[44px] px-4 py-2 rounded-lg bg-slate-800 text-slate-300 text-sm"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  aria-label="Guardar purga o merma"
                  className="min-h-[44px] min-w-[44px] px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm"
                >
                  Guardar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default Kegs;
