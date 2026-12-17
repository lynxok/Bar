import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { db } from '../../src/db/database';
import { AlertProvider } from '../../src/contexts/AlertContext';
import { StoreProvider } from '../../src/contexts/StoreContext';
import { ToastProvider } from '../../src/components/ui/Toast';
import { Inventory } from '../../src/pages/Inventory';

const wrap = (ui: ReactNode) =>
  render(
    <ToastProvider>
      <AlertProvider>
        <StoreProvider>{ui}</StoreProvider>
      </AlertProvider>
    </ToastProvider>
  );

afterEach(() => {
  cleanup();
});

beforeEach(async () => {
  await Promise.all(db.tables.map(t => t.clear()));
  localStorage.clear();
  localStorage.setItem('bar_user', JSON.stringify({ id: 1, name: 'Nacho', role: 'Superadmin', permissions: [] }));
});

describe('Inventario — stock mínimo general/particular y ajuste masivo de costo', () => {
  it('aplica mínimo general cuando el artículo no tiene mínimo propio y respeta el propio cuando existe', async () => {
    await db.products.bulkAdd([
      { name: 'Sin Mínimo', sku: 'SM-1', category: 'Bebida', stock: 6, unit: 'Unidades', price: 500, takeawayPrice: 500, cost: 200, status: 'active' },
      { name: 'Con Mínimo', sku: 'CM-1', category: 'Bebida', stock: 6, minStock: 3, unit: 'Unidades', price: 500, takeawayPrice: 500, cost: 200, status: 'active' },
    ]);

    wrap(<Inventory />);
    expect(await screen.findByText('Sin Mínimo')).toBeTruthy();
    expect(screen.getByText('Mín: 5 (general)')).toBeTruthy();
    expect(screen.getByText('Mín. propio: 3')).toBeTruthy();

    // Con umbral general 5 y stock 6, ninguno tiene alerta ("0 Artículos")
    expect(screen.getByText('0 Artículos')).toBeTruthy();

    // Subir mínimo general a 8 -> solo "Sin Mínimo" (stock 6 < 8) pasa a Stock Bajo; "Con Mínimo" (minStock 3) sigue En Stock
    const generalInput = screen.getByLabelText('Stock mínimo general') as HTMLInputElement;
    fireEvent.change(generalInput, { target: { value: '8' } });
    expect(await screen.findByText('1 Artículos')).toBeTruthy();
    expect(screen.getByText('Mín: 8 (general)')).toBeTruthy();
  });

  it('permite aumentar el costo de compra en % por grupo o para todos', async () => {
    await db.products.bulkAdd([
      { name: 'Lata IPA', sku: 'IPA', category: 'Latas', stock: 10, unit: 'Unidades', price: 2000, takeawayPrice: 2000, cost: 1000, status: 'active' },
      { name: 'Jugo Naranja', sku: 'JUG', category: 'Jugos', stock: 10, unit: 'Unidades', price: 1500, takeawayPrice: 1500, cost: 500, status: 'active' },
    ]);

    wrap(<Inventory />);
    expect(await screen.findByText('Lata IPA')).toBeTruthy();

    fireEvent.click(screen.getByText('Ajustar costos %'));
    expect(await screen.findByText('Ajustar costo de compra (%)')).toBeTruthy();

    // Elegir solo categoría "Latas" y aplicar +20%
    fireEvent.change(screen.getByLabelText('Aplicar sobre'), { target: { value: 'category' } });
    fireEvent.change(screen.getByLabelText('Categoría / grupo'), { target: { value: 'Latas' } });
    fireEvent.change(screen.getByLabelText('Porcentaje de variación (%)'), { target: { value: '20' } });

    expect(await screen.findByText('Vista previa: 1 producto(s) a actualizar')).toBeTruthy();
    fireEvent.click(screen.getByText('Aplicar ajuste (1)'));

    await waitFor(async () => {
      const ipa = await db.products.where('sku').equals('IPA').first();
      expect(ipa?.cost).toBe(1200);
    });
    const jugo = await db.products.where('sku').equals('JUG').first();
    expect(jugo?.cost).toBe(500);
  });

  it('permite aumentar precios por proveedor en pesos ($) y guarda historial', async () => {
    await db.products.bulkAdd([
      { name: 'Quilmes 1L', sku: 'Q1L', category: 'Cervezas', provider: 'Quilmes', stock: 10, unit: 'Unidades', price: 2000, takeawayPrice: 1800, cost: 1000, status: 'active' },
      { name: 'Coca 500', sku: 'C500', category: 'Gaseosas', provider: 'Coca-Cola', stock: 10, unit: 'Unidades', price: 1500, takeawayPrice: 1500, cost: 700, status: 'active' },
    ]);

    wrap(<Inventory />);
    expect(await screen.findByText('Quilmes 1L')).toBeTruthy();

    fireEvent.click(screen.getByText('Aumentar precios'));
    expect(await screen.findByText('Aumentar o ajustar precios')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Aplicar sobre'), { target: { value: 'provider' } });
    fireEvent.change(screen.getByLabelText('Proveedor'), { target: { value: 'Quilmes' } });
    fireEvent.change(screen.getByLabelText('Modo'), { target: { value: 'amount' } });
    fireEvent.change(screen.getByLabelText('Variación ($)'), { target: { value: '500' } });

    expect(await screen.findByText('Vista previa: 1 producto(s) a actualizar')).toBeTruthy();
    fireEvent.click(screen.getByText('Aplicar ajuste (1)'));

    await waitFor(async () => {
      const quilmes = await db.products.where('sku').equals('Q1L').first();
      expect(quilmes?.price).toBe(2500);
      expect(quilmes?.takeawayPrice).toBe(2300);
      expect(quilmes?.priceHistory?.length).toBe(1);
    });
    const coca = await db.products.where('sku').equals('C500').first();
    expect(coca?.price).toBe(1500);
  });
});
