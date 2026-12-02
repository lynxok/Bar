import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { db } from '../../src/db/database';
import { BusinessProvider } from '../../src/contexts/BusinessContext';
import { ToastProvider } from '../../src/components/ui/Toast';
import { LegacyImportPanel } from '../../src/components/LegacyImportPanel';

const wrap = (ui: ReactNode) =>
  render(
    <ToastProvider>
      <BusinessProvider>{ui}</BusinessProvider>
    </ToastProvider>
  );

afterEach(() => {
  cleanup();
});

beforeEach(async () => {
  await Promise.all(db.tables.map(t => t.clear()));
  localStorage.clear();
});

describe('LegacyImportPanel UI', () => {
  it('permite seleccionar WidePOS, previsualizar datapos.db e importar productos en Dexie', async () => {
    const ipc = (window as any).lynxIpc;
    const origInvoke = ipc.invoke;
    ipc.invoke = vi.fn(async (channel: string) => {
      if (channel === 'importers-list') {
        return [
          {
            id: 'widepos',
            name: 'WidePOS',
            description: 'Importa desde datapos.db',
            extensions: ['db', 'sqlite'],
            supports: { products: true, customers: true, orders: true, business: true },
          },
        ];
      }
      if (channel === 'importers-inspect-dialog') {
        return {
          importerId: 'widepos',
          importerName: 'WidePOS',
          fileName: 'datapos.db',
          business: { name: 'La Birra es Bella' },
          summary: {
            products: 1,
            deletedProductsSkipped: 0,
            customers: 0,
            orders: 1,
            categories: ['Latas'],
          },
          warnings: [],
          data: {
            business: { name: 'La Birra es Bella' },
            products: [
              {
                sourceId: 1,
                name: 'Lata Peñon Kolstch 473ml',
                sku: '7798287170013',
                barcode: '7798287170013',
                category: 'Latas',
                unit: 'Unidades',
                stock: 17,
                minStock: 19,
                cost: 100,
                price: 150,
                takeawayPrice: 150,
                status: 'active',
              },
            ],
            customers: [],
            orders: [
              {
                externalRef: 'widepos:TKT-B-0001-00000001',
                timestamp: '2021-03-19T21:40:52.000Z',
                total: 150,
                paymentMethod: 'Efectivo',
                closedBy: 'Pablo Beckmann',
                items: [{ sourceProductId: 1, name: 'Lata Peñon Kolstch 473ml', qty: 1, price: 150 }],
              },
            ],
          },
        };
      }
      return null;
    });

    try {
      wrap(<LegacyImportPanel />);
      await screen.findByText(/WidePOS \(\.db, \.sqlite\)/);
      fireEvent.click(screen.getByText('Seleccionar base de datos…'));
      expect(await screen.findByText('Lata Peñon Kolstch 473ml')).toBeTruthy();

      fireEvent.click(screen.getByText('Confirmar importación'));
      fireEvent.click(await screen.findByText('Importar datos'));

      await waitFor(async () => expect(await db.products.count()).toBe(1));
      expect(await screen.findByText(/Importación completada/)).toBeTruthy();
      expect(await db.orders.count()).toBe(0); // historial de ventas es opcional y viene desmarcado
    } finally {
      ipc.invoke = origInvoke;
    }
  });
});
