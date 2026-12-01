import React, { useState, useEffect, useRef } from 'react';
import { useStore } from '../contexts/StoreContext';
import { 
  ChefHat, 
  Clock, 
  CheckCircle2, 
  Play, 
  Check, 
  UtensilsCrossed,
  Volume2,
  VolumeX,
  Filter
} from 'lucide-react';
import { cn } from '../lib/utils';
import { detectNewIds, formatComandaTable } from '../lib/comandas';
import { playNewComandaSound, unlockAudio } from '../lib/sound';
import { formatDistanceToNow } from 'date-fns';
import { es } from 'date-fns/locale';

export default function Kitchen() {
  const { comandas, comandasLoaded, updateComandaStatus, products } = useStore();
  const [filter, setFilter] = useState<'pending' | 'preparing' | 'ready'>('pending');
  const [selectedStation, setSelectedStation] = useState<string>('Todas');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => localStorage.getItem('lynx_kitchen_sound') !== 'false');
  const [audioBlocked, setAudioBlocked] = useState<boolean>(false);

  // Almacena los IDs ya vistos para sonar incluso en la primera comanda (0 -> 1)
  const seenComandaIds = useRef<Set<number> | null>(null);

  // Filter out delivered orders
  const activeComandas = comandas.filter(c => c.status !== 'delivered');

  useEffect(() => {
    const { nextSeen, added } = detectNewIds(seenComandaIds.current, activeComandas, comandasLoaded);
    seenComandaIds.current = nextSeen;
    if (added.length > 0 && soundEnabled) {
      void playNewComandaSound().then(played => setAudioBlocked(!played));
    }
  }, [activeComandas, comandasLoaded, soundEnabled]);

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    localStorage.setItem('lynx_kitchen_sound', String(next));
    if (next) {
      void unlockAudio().then(() => playNewComandaSound()).then(played => setAudioBlocked(!played));
    }
  };

  const handleTestSound = () => {
    void unlockAudio().then(() => playNewComandaSound()).then(played => setAudioBlocked(!played));
  };

  // Dynamically build stations/categories from products
  const stations = ['Todas', ...Array.from(new Set(products.map(p => p.category).filter(Boolean)))];

  // Helper to check if any item of the comanda matches selected category/station
  const comandaMatchesStation = (comanda: any) => {
    if (selectedStation === 'Todas') return true;
    return comanda.items.some((item: any) => {
      const prod = products.find(p => p.name === item.name);
      return prod && prod.category === selectedStation;
    });
  };

  // Filter items inside a comanda card based on selected station
  const getFilteredItems = (items: any[]) => {
    if (selectedStation === 'Todas') return items;
    return items.filter(item => {
      const prod = products.find(p => p.name === item.name);
      return prod && prod.category === selectedStation;
    });
  };

  const filteredComandas = activeComandas
    .filter(comandaMatchesStation)
    .filter(c => {
      if (filter === 'ready') return c.status === 'ready';
      return c.status === 'pending' || c.status === 'preparing';
    });

  const stats = {
    pending: activeComandas.filter(comandaMatchesStation).filter(c => c.status === 'pending').length,
    preparing: activeComandas.filter(comandaMatchesStation).filter(c => c.status === 'preparing').length,
    ready: activeComandas.filter(comandaMatchesStation).filter(c => c.status === 'ready').length,
  };

  const getStatusColor = (status: string, timestamp: string) => {
    if (status === 'ready') return {
      card: 'border-green-500 bg-white border-2 dark:bg-[var(--bg-surface)]',
      header: 'bg-green-500 text-white border-green-500',
      title: 'text-white',
      clock: 'text-green-100',
      badge: 'bg-white text-green-700 dark:bg-[var(--bg-surface)]'
    };
    
    const minutes = (Date.now() - new Date(timestamp).getTime()) / 60000;
    
    if (minutes > 12) return {
      card: 'border-red-600 border-[3px] bg-white shadow-xl shadow-red-100/50 animate-pulse dark:bg-[var(--bg-surface)]',
      header: 'bg-red-600 text-white border-red-600',
      title: 'text-white font-black',
      clock: 'text-red-100 font-bold',
      badge: 'bg-white text-red-600 dark:bg-[var(--bg-surface)]'
    };
    if (minutes >= 5) return {
      card: 'border-amber-500 border-2 bg-white dark:bg-[var(--bg-surface)]',
      header: 'bg-amber-500 text-white border-amber-500',
      title: 'text-white',
      clock: 'text-amber-100',
      badge: 'bg-white text-amber-600 dark:bg-[var(--bg-surface)]'
    };
    return {
      card: 'border-emerald-500 border-2 bg-white dark:bg-[var(--bg-surface)]',
      header: 'bg-emerald-500 text-white border-emerald-500',
      title: 'text-white',
      clock: 'text-emerald-100',
      badge: 'bg-white text-emerald-700 dark:bg-[var(--bg-surface)]'
    };
  };

  const getStatusBadge = (status: string, customClass?: string) => {
    if (customClass) {
      const label = status === 'pending' ? 'Pendiente' : status === 'preparing' ? 'Preparando' : 'Listo';
      return <span className={cn("px-2 py-0.5 rounded text-xs font-bold uppercase", customClass)}>{label}</span>;
    }
    switch (status) {
      case 'pending': return <span className="px-2 py-0.5 bg-amber-50 text-amber-800 rounded text-xs font-bold uppercase border border-amber-200">Pendiente</span>;
      case 'preparing': return <span className="px-2 py-0.5 bg-orange-100 text-orange-700 rounded text-xs font-bold uppercase animate-pulse">Preparando</span>;
      case 'ready': return <span className="px-2 py-0.5 bg-green-100 text-green-700 rounded text-xs font-bold uppercase">Listo</span>;
      default: return null;
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Stats */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white dark:bg-dark-card p-6 rounded-3xl border border-slate-200 dark:border-white/10 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 bg-emerald-50 dark:bg-brand/20 rounded-2xl flex items-center justify-center text-brand dark:text-emerald-400">
            <ChefHat className="w-7 h-7" />
          </div>
          <div>
            <h1 className="font-light text-[28px] tracking-tight text-slate-800 dark:text-white">Monitor de cocina (KDS)</h1>
            <p className="text-slate-500 dark:text-slate-400 text-xs font-medium tracking-wide mt-0.5">Estación activa: <span className="text-brand dark:text-emerald-400 font-semibold">{selectedStation}</span></p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Sound toggle + test button */}
          <button
            onClick={handleToggleSound}
            className={cn(
              "p-3 rounded-xl border transition-all shadow-sm active:scale-95 cursor-pointer",
              soundEnabled ? "bg-emerald-50 border-emerald-200 text-brand hover:bg-emerald-100 dark:text-emerald-400" : "bg-slate-50 border-slate-200 text-slate-400 dark:bg-[var(--color-paper-subtle)] dark:border-white/10 dark:text-zinc-400"
            )}
            title={soundEnabled ? "Silenciar notificaciones" : "Activar sonido"}
          >
            {soundEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
          </button>
          {soundEnabled && (
            <button
              onClick={handleTestSound}
              className={cn(
                "px-3 py-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer active:scale-95",
                audioBlocked
                  ? "bg-amber-500 border-amber-600 text-white animate-pulse"
                  : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100 dark:bg-white/5 dark:border-white/10 dark:text-zinc-300"
              )}
              title="Reproducir timbre de prueba y activar audio del navegador"
            >
              {audioBlocked ? "Activar audio" : "Probar sonido"}
            </button>
          )}

          {/* Dynamic Station/Category selection dropdown */}
          <div className="relative flex items-center bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-3 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200 gap-2">
            <Filter className="w-4 h-4 text-slate-400 dark:text-zinc-400" />
            <select
              value={selectedStation}
              onChange={(e) => setSelectedStation(e.target.value)}
              className="bg-transparent outline-none cursor-pointer pr-4 font-semibold"
            >
              {stations.map(st => (
                <option key={st} value={st} className="dark:bg-dark-card">{st}</option>
              ))}
            </select>
          </div>

          <div className="flex bg-slate-100 dark:bg-white/5 p-1 rounded-xl border border-slate-200 dark:border-white/10">
            <button 
              onClick={() => setFilter('pending')}
              className={cn(
                "px-4 py-2 rounded-lg transition-all flex items-center gap-2 font-semibold text-xs uppercase tracking-wide cursor-pointer",
                filter === 'pending' ? "bg-brand text-white shadow-sm" : "text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10"
              )}
            >
              Pendientes
              <span className={cn("px-1.5 rounded text-xs font-bold", filter === 'pending' ? "bg-white/20 text-white" : "bg-slate-200 text-slate-700 dark:text-zinc-300")}>{stats.pending}</span>
            </button>
            <button 
              onClick={() => setFilter('preparing')}
              className={cn(
                "px-4 py-2 rounded-lg transition-all flex items-center gap-2 font-bold text-xs uppercase tracking-wide",
                filter === 'preparing' ? "bg-orange-500 text-white shadow-md shadow-orange-100" : "text-slate-600 hover:bg-slate-200 dark:text-zinc-300"
              )}
            >
              En Marcha
              <span className={cn("px-1.5 rounded text-xs font-black", filter === 'preparing' ? "bg-white/20 text-white" : "bg-slate-200 text-slate-700 dark:text-zinc-300")}>{stats.preparing}</span>
            </button>
            <button 
              onClick={() => setFilter('ready')}
              className={cn(
                "px-4 py-2 rounded-lg transition-all flex items-center gap-2 font-bold text-xs uppercase tracking-wide",
                filter === 'ready' ? "bg-green-600 text-white shadow-md shadow-green-100" : "text-slate-600 hover:bg-slate-200 dark:text-zinc-300"
              )}
            >
              Listos
              <span className={cn("px-1.5 rounded text-xs font-black", filter === 'ready' ? "bg-white/20 text-white" : "bg-slate-200 text-slate-700 dark:text-zinc-300")}>{stats.ready}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Orders Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
        {filteredComandas.length === 0 ? (
          <div className="col-span-full py-20 flex flex-col items-center justify-center text-slate-400 bg-white rounded-3xl border border-dashed border-slate-300 dark:text-zinc-400 dark:bg-[var(--bg-surface)] dark:border-white/15">
            <UtensilsCrossed className="w-16 h-16 mb-4 opacity-20" />
            <p className="text-lg font-bold">No hay pedidos en esta sección</p>
            <p className="text-sm">¡Buen trabajo! La estación está al día.</p>
          </div>
        ) : (
          filteredComandas
              .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
              .map((order) => {
                const cardItems = getFilteredItems(order.items);
                if (cardItems.length === 0) return null;
                const styles = getStatusColor(order.status, order.timestamp);

                return (
                  <div 
                    key={order.id} 
                    className={cn(
                      "flex flex-col rounded-3xl overflow-hidden transition-all shadow-sm",
                      styles.card
                    )}
                  >
                    {/* Card Header Banner */}
                    <div className={cn("p-4 flex justify-between items-start border-b transition-all", styles.header)}>
                      <div>
                        <h3 className={cn("font-black text-lg leading-none mb-1", styles.title)}>
                          {formatComandaTable(order.tableId).toUpperCase()}
                        </h3>
                        <div className={cn("flex items-center gap-1.5 text-xs font-bold uppercase", styles.clock)}>
                          <Clock className="w-3 h-3" />
                          {formatDistanceToNow(new Date(order.timestamp), { addSuffix: true, locale: es })}
                        </div>
                      </div>
                      {getStatusBadge(order.status, styles.badge)}
                    </div>

                    {/* Items List */}
                    <div className="p-4 flex-1 space-y-3 bg-white dark:bg-[var(--bg-surface)]">
                      {cardItems.map((item: any, idx: number) => (
                        <div key={idx} className="flex justify-between items-start group">
                          <div className="flex gap-3">
                            <span className="flex items-center justify-center w-6 h-6 bg-slate-100 text-slate-800 rounded-lg font-black text-xs dark:bg-white/5 dark:text-zinc-100">
                              {item.qty}
                            </span>
                            <div className="flex flex-col">
                              <span className="font-bold text-slate-800 text-sm leading-tight uppercase dark:text-zinc-100">{item.name}</span>
                              {item.notes && (
                                <span className="text-sm font-extrabold bg-amber-400 text-slate-900 border border-amber-500 px-2 py-1 rounded-md mt-1.5 block shadow-sm dark:text-zinc-100">
                                  ⚠️ {item.notes}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                  {/* Footer Actions */}
                  <div className="p-4 bg-white/50 dark:bg-black/20 mt-auto border-t border-inherit">
                    {order.status === 'pending' && (
                      <button 
                        onClick={() => updateComandaStatus(order.id, 'preparing')}
                        className="w-full py-3 bg-brand text-white rounded-xl font-bold text-xs uppercase tracking-wider hover:bg-brand-hover transition-all flex items-center justify-center gap-2 shadow-sm cursor-pointer"
                      >
                        <Play className="w-4 h-4 fill-current" />
                        Empezar preparación
                      </button>
                    )}
                    {order.status === 'preparing' && (
                      <button 
                        onClick={() => updateComandaStatus(order.id, 'ready')}
                        className="w-full py-3 bg-orange-500 text-white rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-orange-600 transition-all flex items-center justify-center gap-2 shadow-lg shadow-orange-100"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Marcar como Listo
                      </button>
                    )}
                    {order.status === 'ready' && (
                      <button 
                        onClick={() => updateComandaStatus(order.id, 'delivered')}
                        className="w-full py-3 bg-green-600 text-white rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-green-700 transition-all flex items-center justify-center gap-2 shadow-lg shadow-green-100"
                      >
                        <Check className="w-4 h-4" />
                        Entregar Pedido
                      </button>
                    )}
                  </div>
                </div>
              );
            })
        )}
      </div>
    </div>
  );
}
