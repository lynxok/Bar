import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { db } from '../../src/db/database';
import { StoreProvider } from '../../src/contexts/StoreContext';
import { BusinessProvider } from '../../src/contexts/BusinessContext';
import { ToastProvider } from '../../src/components/ui/Toast';
import * as sound from '../../src/lib/sound';
import {
  detectNewIds,
  formatComandaTable,
  getActiveKitchenCount,
  getComandaItemSets,
  getReadyComandas,
} from '../../src/lib/comandas';
import Kitchen from '../../src/pages/Kitchen';
import { Dashboard } from '../../src/pages/Dashboard';
import { WaiterMobile } from '../../src/pages/WaiterMobile';

const wrap = (ui: ReactNode) =>
  render(
    <MemoryRouter>
      <ToastProvider>
        <BusinessProvider>
          <StoreProvider>{ui}</StoreProvider>
        </BusinessProvider>
      </ToastProvider>
    </MemoryRouter>
  );

afterEach(() => {
  cleanup();
});

beforeEach(async () => {
  await Promise.all(db.tables.map(t => t.clear()));
  localStorage.clear();
  localStorage.setItem('bar_user', JSON.stringify({ id: 1, name: 'Nacho', role: 'Superadmin', permissions: [] }));
  vi.restoreAllMocks();
});

describe('helpers de comandas', () => {
  it('detectNewIds no suena durante carga ni con comandas previas, pero sí en la primera nueva (0 -> 1)', () => {
    // Todavía cargando IndexedDB
    const rLoading = detectNewIds(null, [], false);
    expect(rLoading.nextSeen).toBeNull();
    expect(rLoading.added).toEqual([]);

    // Primera carga hidratada vacía
    const rInit = detectNewIds(null, [], true);
    expect(rInit.nextSeen).toEqual(new Set());
    expect(rInit.added).toEqual([]);

    // Llega la primera comanda (0 -> 1)
    const rFirst = detectNewIds(rInit.nextSeen, [{ id: 10 }], true);
    expect(rFirst.added).toEqual([10]);

    // Re-render con misma comanda: no repite
    const rSame = detectNewIds(rFirst.nextSeen, [{ id: 10 }], true);
    expect(rSame.added).toEqual([]);

    // Sale #10 y entra #11 simultáneamente: sí detecta #11
    const rSwap = detectNewIds(rSame.nextSeen, [{ id: 11 }], true);
    expect(rSwap.added).toEqual([11]);
  });

  it('detectNewIds con comandas existentes al abrir no dispara en carga inicial y sí con nuevas', () => {
    const rInit = detectNewIds(null, [{ id: 1 }, { id: 2 }], true);
    expect(rInit.added).toEqual([]);
    const rNext = detectNewIds(rInit.nextSeen, [{ id: 1 }, { id: 2 }, { id: 3 }], true);
    expect(rNext.added).toEqual([3]);
  });

  it('filtra comandas listas FIFO, activas, ítems por mesa y nombres de mesa', () => {
    const list = [
      { id: 1, tableId: 'T-02', items: [{ name: 'Burger', qty: 1 }], status: 'ready', timestamp: '2026-12-01T10:05:00Z' },
      { id: 2, tableId: 'T-01', items: [{ name: 'Papas', qty: 2 }], status: 'ready', timestamp: '2026-12-01T10:01:00Z' },
      { id: 3, tableId: 'T-01', items: [{ name: 'IPA', qty: 1 }], status: 'preparing', timestamp: '2026-12-01T10:02:00Z' },
      { id: 4, tableId: 'POS_FAST', items: [{ name: 'Café', qty: 1 }], status: 'delivered', timestamp: '2026-12-01T10:00:00Z' },
    ];
    expect(getReadyComandas(list).map(c => c.id)).toEqual([2, 1]);
    expect(getActiveKitchenCount(list)).toBe(1);
    const sets = getComandaItemSets(list, 'T-01');
    expect(sets.pendingItems.has('IPA')).toBe(true);
    expect(sets.readyItems.has('Papas')).toBe(true);
    expect(formatComandaTable('T-03')).toBe('Mesa 03');
    expect(formatComandaTable('POS_FAST')).toBe('POS / Llevar');
  });
});

describe('sonido en Cocina al recibir comandas', () => {
  it('suena al llegar la primera comanda (0 -> 1)', async () => {
    const spy = vi.spyOn(sound, 'playNewComandaSound').mockResolvedValue(true);
    wrap(<Kitchen />);

    // Esperar hidratación vacía de Dexie
    await screen.findByText('No hay pedidos en esta sección');
    expect(spy).not.toHaveBeenCalled();

    await act(async () => {
      await db.comandas.add({
        tableId: 'T-01',
        items: [{ name: 'Milanesa', qty: 2 }],
        status: 'pending',
        timestamp: new Date().toISOString(),
      });
    });

    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
  });
});

describe('comandas listas en Dashboard de Caja y Mozo', () => {
  it('muestra la comanda lista en Dashboard y permite marcarla como entregada', async () => {
    vi.spyOn(sound, 'playComandaReadySound').mockResolvedValue(true);
    await db.salonTables.put({
      id: 'T-04',
      status: 'waiting_food',
      order: [{ id: '1', name: 'Pizza Muzza', price: 8000, qty: 1 }],
      lastUpdate: new Date().toISOString(),
      x: 10,
      y: 10,
      type: 'round',
      width: 80,
      height: 80,
      capacity: 4,
    });
    const comandaId = await db.comandas.add({
      tableId: 'T-04',
      items: [{ name: 'Pizza Muzza', qty: 1 }],
      status: 'ready',
      timestamp: new Date().toISOString(),
    });

    wrap(<Dashboard />);
    expect(await screen.findByText('Comandas Listas para Entregar')).toBeTruthy();
    expect(await screen.findByText('Mesa 04')).toBeTruthy();
    expect(screen.getByText('Pizza Muzza')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Marcar entregada/i }));

    await waitFor(async () => {
      const updated = await db.comandas.get(comandaId);
      expect(updated?.status).toBe('delivered');
      const table = await db.salonTables.get('T-04');
      expect(table?.status).toBe('consuming');
    });
  });

  it('muestra cada comanda lista en Mozo y permite marcarla como entregada', async () => {
    vi.spyOn(sound, 'playComandaReadySound').mockResolvedValue(true);
    await db.salonTables.put({
      id: 'T-02',
      status: 'waiting_food',
      order: [{ id: '2', name: 'Empanadas', price: 3000, qty: 3 }],
      lastUpdate: new Date().toISOString(),
      x: 10,
      y: 10,
      type: 'round',
      width: 80,
      height: 80,
      capacity: 4,
    });
    const comandaId = await db.comandas.add({
      tableId: 'T-02',
      items: [{ name: 'Empanadas', qty: 3 }],
      status: 'ready',
      timestamp: new Date().toISOString(),
    });

    wrap(<WaiterMobile />);
    expect(await screen.findByText(/Listas en Cocina \(1\)/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Marcar entregada/i }));

    await waitFor(async () => {
      const updated = await db.comandas.get(comandaId);
      expect(updated?.status).toBe('delivered');
    });
  });
});
