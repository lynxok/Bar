import React from 'react';
import { Sparkles, X } from 'lucide-react';
import type { ReleaseNote } from '../data/releaseNotes';

interface ReleaseNotesModalProps {
  note: ReleaseNote;
  onClose: () => void;
}

export function ReleaseNotesModal({ note, onClose }: ReleaseNotesModalProps) {
  return (
    <div className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[var(--bg-surface)] border border-slate-200 dark:border-white/10 rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden animate-in zoom-in-95 duration-200">
        <div className="px-6 py-5 border-b border-slate-100 dark:border-white/10 flex items-start justify-between gap-4 bg-slate-50/70 dark:bg-white/[0.02]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-brand/10 text-brand dark:bg-emerald-500/15 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-zinc-100">
                Novedades en LYNX BarOS v{note.version}
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Tu sistema se actualizó correctamente. Esto es lo nuevo:
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar novedades"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-white/10 dark:text-zinc-400 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <ul className="p-6 space-y-3.5 max-h-[60vh] overflow-y-auto">
          {note.highlights.map((item) => (
            <li key={item.title} className="flex items-start gap-2.5 text-sm leading-relaxed">
              <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-brand dark:bg-emerald-400 shrink-0" />
              <div className="text-slate-700 dark:text-zinc-300">
                <strong className="font-semibold text-slate-900 dark:text-zinc-100">
                  {item.title}:
                </strong>{' '}
                {item.description}
              </div>
            </li>
          ))}
        </ul>

        <div className="px-6 py-4 bg-slate-50 dark:bg-white/[0.02] border-t border-slate-100 dark:border-white/10 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl bg-brand hover:bg-brand-hover text-white text-sm font-bold shadow-sm transition-colors cursor-pointer"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
}
