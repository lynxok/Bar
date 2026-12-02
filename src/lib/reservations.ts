import type { Reservation } from '../db/database';

export const ACTIVE_STATUSES = ['pending', 'confirmed'] as const;
export const STATUS_LABEL: Record<string, string> = {
  pending: 'Pendiente', confirmed: 'Confirmada', seated: 'Sentados', cancelled: 'Cancelada', no_show: 'No vino',
};

const start = (r: Reservation) => new Date(r.date).getTime();
const end = (r: Reservation) => start(r) + (r.durationMin || 120) * 60_000;
const isActive = (r: Reservation) => (ACTIVE_STATUSES as readonly string[]).includes(r.status);

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Formatea una Date local como YYYY-MM-DD para inputs type="date" (vacío si es inválida). */
export function toLocalDateInput(d: Date): string {
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getFullYear()).padStart(4, '0')}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** Parsea YYYY-MM-DD en hora local; devuelve null si está vacío, incompleto o fuera de calendario. */
export function parseLocalDay(dayStr: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayStr);
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (y < 1000) return null;
  const parsed = new Date(y, mo - 1, d);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getFullYear() !== y ||
    parsed.getMonth() !== mo - 1 ||
    parsed.getDate() !== d
  ) {
    return null;
  }
  return parsed;
}

/** Combina YYYY-MM-DD y HH:MM en Date local; devuelve null si falta o es inválida. */
export function parseReservationDateTime(dayStr: string, timeStr: string): Date | null {
  const base = parseLocalDay(dayStr);
  if (!base) return null;
  const tm = /^(\d{2}):(\d{2})$/.exec(timeStr);
  if (!tm) return null;
  const hh = Number(tm[1]), mm = Number(tm[2]);
  if (hh > 23 || mm > 59) return null;
  const combined = new Date(base.getFullYear(), base.getMonth(), base.getDate(), hh, mm, 0, 0);
  return Number.isNaN(combined.getTime()) ? null : combined;
}

/** Reservas activas que se superponen en la misma mesa (excluye la propia). */
export function findConflicts(candidate: Reservation, all: Reservation[]): Reservation[] {
  if (!candidate.tableId) return [];
  const cStart = start(candidate);
  if (Number.isNaN(cStart)) return [];
  const cEnd = end(candidate);
  return all.filter(r => {
    if (r.id === candidate.id || !isActive(r) || r.tableId !== candidate.tableId) return false;
    const rStart = start(r);
    return !Number.isNaN(rStart) && rStart < cEnd && cStart < end(r);
  });
}

/** Próxima reserva activa de una mesa que empieza dentro de `windowMin` minutos (o ya empezó y no se sentó). */
export function upcomingForTable(tableId: string, all: Reservation[], now = Date.now(), windowMin = 120): Reservation | undefined {
  return all
    .filter(r => isActive(r) && r.tableId === tableId && start(r) <= now + windowMin * 60_000 && end(r) > now)
    .sort((a, b) => start(a) - start(b))[0];
}

export const sameDay = (iso: string, day: Date) => {
  if (!iso || Number.isNaN(day.getTime())) return false;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  return d.getFullYear() === day.getFullYear() && d.getMonth() === day.getMonth() && d.getDate() === day.getDate();
};

export const timeLabel = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '--:--' : d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
};
