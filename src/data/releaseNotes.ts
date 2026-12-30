export interface ReleaseNote {
  version: string;
  date: string;
  highlights: { title: string; description: string }[];
}

export const LAST_SEEN_VERSION_KEY = 'lynx_last_seen_version';

/**
 * Agregar una nueva entrada al principio de esta lista en cada release futuro
 * para mostrar automáticamente el resumen de mejoras al abrir la app.
 */
export const RELEASE_NOTES: ReleaseNote[] = [
  {
    version: '1.4.10',
    date: '2026-12-30',
    highlights: [
      {
        title: 'Historial de novedades ampliado',
        description:
          'El cartel de novedades ahora muestra las últimas 3 versiones (actual + 2 anteriores) para no perderse mejoras si se salta varias versiones.',
      },
    ],
  },
  {
    version: '1.4.9',
    date: '2026-12-30',
    highlights: [
      {
        title: 'Historial de mesa con clic derecho',
        description:
          'En el Mapa de Salón, hacé clic derecho sobre cualquier mesa para ver ventas y comandas del turno abierto (o del día) con el detalle de ítems.',
      },
      {
        title: 'Edición protegida con contraseña',
        description:
          'Al editar el método de pago, la propina o anular una venta cerrada (desde el historial de mesa o desde Cierre de Caja), se solicita confirmar la contraseña del usuario logueado.',
      },
      {
        title: 'Menú contextual rápido en mesas',
        description:
          'Acceso directo con clic derecho al historial de la mesa, detalle del pedido y código QR.',
      },
    ],
  },
  {
    version: '1.4.8',
    date: '2026-12-30',
    highlights: [
      {
        title: 'Editar pago sin anular',
        description:
          'En Cierre de Caja → Ventas del turno ahora podés cambiar el método de pago (ej. Efectivo a Transferencia) o ajustar la propina sin anular la venta.',
      },
      {
        title: 'Editar y borrar gastos',
        description:
          'En Finanzas → Gastos Recientes ahora podés corregir montos o eliminar gastos cargados por error.',
      },
      {
        title: 'Propina automática',
        description:
          'Al cobrar una mesa o en POS, si escribís el Total abonado (ej. $52.000 sobre $37.000), la propina se calcula sola.',
      },
      {
        title: 'Inventario en monitores chicos',
        description:
          'El nombre del producto y los botones de acción quedan fijos al mover la tabla, y podés hacer doble clic en cualquier fila para editar directo.',
      },
    ],
  },
];

export function getReleaseNotes(version: string): ReleaseNote | undefined {
  const normalized = String(version || '').trim().replace(/^v/i, '');
  if (!normalized) return undefined;
  return RELEASE_NOTES.find((note) => note.version.replace(/^v/i, '') === normalized);
}

export function getRecentReleaseNotes(version: string, limit = 3): ReleaseNote[] {
  const normalized = String(version || '').trim().replace(/^v/i, '');
  const idx = normalized
    ? RELEASE_NOTES.findIndex((note) => note.version.replace(/^v/i, '') === normalized)
    : -1;
  if (idx >= 0) {
    return RELEASE_NOTES.slice(idx, idx + limit);
  }
  return RELEASE_NOTES.slice(0, limit);
}
