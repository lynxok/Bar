import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { db } from '../../src/db/database';
import { StoreProvider } from '../../src/contexts/StoreContext';
import { BusinessProvider } from '../../src/contexts/BusinessContext';
import { ToastProvider } from '../../src/components/ui/Toast';
import * as sound from '../../src/lib/sound';
import Kitchen from '../../src/pages/Kitchen';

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
  vi.spyOn(sound, 'playNewComandaSound').mockResolvedValue(true);
});

describe('Kitchen KDS estados de comanda y entrega', () => {
  it('transiciona una comanda pending -> preparing -> ready -> delivered', async () => {
    const id = await db.comandas.add({
      tableId: 'T-05',
      items: [{ name: 'Burger Clásica', qty: 2, notes: 'Sin cebolla' }],
      status: 'pending',
      timestamp: new Date().toISOString(),
    });

    wrap(<Kitchen />);

    await waitFor(() => {
      expect(screen.getByText(/Burger Clásica/i)).toBeTruthy();
      expect(screen.getByText(/Sin cebolla/i)).toBeTruthy();
    });

    // pending -> preparing
    fireEvent.click(screen.getByRole('button', { name: /Empezar preparación/i }));

    await waitFor(async () => {
      const updated = await db.comandas.get(id);
      expect(updated?.status).toBe('preparing');
      expect(screen.getByRole('button', { name: /Marcar como Listo/i })).toBeTruthy();
    });

    // preparing -> ready
    fireEvent.click(screen.getByRole('button', { name: /Marcar como Listo/i }));

    await waitFor(async () => {
      const updated = await db.comandas.get(id);
      expect(updated?.status).toBe('ready');
    });

    // Cambiar al tab Listos para entregar
    fireEvent.click(screen.getByRole('button', { name: /Listos/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Entregar Pedido/i })).toBeTruthy();
    });

    // ready -> delivered
    fireEvent.click(screen.getByRole('button', { name: /Entregar Pedido/i }));

    await waitFor(async () => {
      const updated = await db.comandas.get(id);
      expect(updated?.status).toBe('delivered');
      expect(screen.queryByText(/Burger Clásica/i)).toBeNull();
    });
  });

  it('no muestra comandas ya entregadas en el KDS activo', async () => {
    await db.comandas.add({
      tableId: 'T-09',
      items: [{ name: 'Papas Fritas', qty: 1 }],
      status: 'delivered',
      timestamp: new Date().toISOString(),
    });

    wrap(<Kitchen />);

    await waitFor(() => {
      expect(screen.getByText(/No hay pedidos en esta sección/i)).toBeTruthy();
    });
    expect(screen.queryByText(/Papas Fritas/i)).toBeNull();
  });
});
