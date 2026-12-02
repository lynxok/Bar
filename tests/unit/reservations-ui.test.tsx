import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { db } from '../../src/db/database';
import { StoreProvider } from '../../src/contexts/StoreContext';
import { BusinessProvider } from '../../src/contexts/BusinessContext';
import { ToastProvider } from '../../src/components/ui/Toast';
import { ErrorBoundary } from '../../src/components/ui/ErrorBoundary';
import { LoggerService } from '../../src/lib/LoggerService';
import Reservations from '../../src/pages/Reservations';

const wrap = (ui: ReactNode) => render(
  <MemoryRouter>
    <ToastProvider>
      <BusinessProvider>
        <StoreProvider>
          <ErrorBoundary>{ui}</ErrorBoundary>
        </StoreProvider>
      </BusinessProvider>
    </ToastProvider>
  </MemoryRouter>
);

afterEach(() => {
  cleanup();
});

beforeEach(async () => {
  await Promise.all(db.tables.map(t => t.clear()));
  localStorage.setItem('bar_user', JSON.stringify({ id: 1, name: 'Nacho', role: 'Superadmin', permissions: [] }));
});

describe('pantalla Reservas — selección de día', () => {
  it('no queda en blanco al borrar o cambiar el día y la hora en el modal', async () => {
    wrap(<Reservations />);
    fireEvent.click(await screen.findByText('Nueva'));

    const dateInput = screen.getByLabelText('Fecha de la reserva') as HTMLInputElement;
    const timeInput = screen.getByLabelText('Hora de la reserva') as HTMLInputElement;

    // Al borrar la fecha o la hora (comportamiento nativo al presionar Backspace / Borrar), no debe crashear
    fireEvent.change(dateInput, { target: { value: '' } });
    expect(screen.getByText('Nueva reserva')).toBeTruthy();

    fireEvent.change(timeInput, { target: { value: '' } });
    expect(screen.getByText('Nueva reserva')).toBeTruthy();

    // Intentar guardar sin fecha muestra validación en el modal
    fireEvent.change(screen.getByPlaceholderText('Nombre del cliente'), { target: { value: 'Ana' } });
    fireEvent.click(screen.getByText('Guardar'));
    expect(await screen.findByText('Elegí fecha y hora.')).toBeTruthy();

    // Elegir nuevo día y hora y guardar
    fireEvent.change(dateInput, { target: { value: '2026-12-10' } });
    fireEvent.change(timeInput, { target: { value: '21:30' } });
    fireEvent.click(screen.getByText('Guardar'));

    await waitFor(async () => expect(await db.reservations.count()).toBe(1));
    const saved = (await db.reservations.toArray())[0];
    expect(saved.customerName).toBe('Ana');

    // Filtrar el día guardado desde el selector superior (incluyendo borrado intermedio y año parcial)
    const headerDate = screen.getByLabelText('Seleccionar día de reservas') as HTMLInputElement;
    fireEvent.change(headerDate, { target: { value: '' } });
    fireEvent.change(headerDate, { target: { value: '0002-12-10' } });
    fireEvent.change(headerDate, { target: { value: '2026-12-10' } });
    expect(await screen.findByText('Ana')).toBeTruthy();
  });

  it('soporta editar una reserva con fecha válida y tableId numérico sin romper la pantalla', async () => {
    const today = new Date();
    await db.reservations.add({
      customerName: 'Corrupta',
      partySize: 2,
      date: today.toISOString(),
      durationMin: 120,
      tableId: 1 as any,
      status: 'confirmed',
    });

    wrap(<Reservations />);
    const btn = await screen.findByText('Corrupta');
    fireEvent.click(btn);
    expect(await screen.findByText('Editar reserva')).toBeTruthy();
  });

  it('ErrorBoundary muestra pantalla de recuperación ante un error de render', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const logSpy = vi.spyOn(LoggerService, 'error').mockResolvedValue(undefined);
    let shouldThrow = true;
    const Boom = () => {
      if (shouldThrow) throw new Error('fallo de prueba');
      return <div>Recuperado</div>;
    };
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>
    );
    expect(screen.getByText('Algo falló en esta pantalla')).toBeTruthy();
    shouldThrow = false;
    fireEvent.click(screen.getByText('Reintentar'));
    expect(screen.getByText('Recuperado')).toBeTruthy();
    logSpy.mockRestore();
    errSpy.mockRestore();
  });
});
