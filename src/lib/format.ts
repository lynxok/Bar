/**
 * Formateo estándar de dinero en pesos argentinos para LYNX BarOS.
 * Voz y contexto: es-AR ($26.000, $4.512,40).
 * Números enteros no muestran decimales innecesarios (,00), números con centavos muestran exactamente 2 decimales.
 */
export function formatMoney(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return '$0';
  }

  const isInteger = Math.abs(amount % 1) < 0.001;
  const formatted = amount.toLocaleString('es-AR', {
    minimumFractionDigits: isInteger ? 0 : 2,
    maximumFractionDigits: 2,
  });

  return `$${formatted}`;
}

/**
 * Parsea un monto ingresado en formato es-AR o estándar a número.
 * Acepta "$ 12.000", "12.500,50", "1500.5", números finitos o strings vacíos.
 */
export function parseCurrency(raw: string | number | null | undefined): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : 0;
  }
  if (raw === null || raw === undefined) return 0;

  const cleaned = String(raw).replace(/[^\d.,-]/g, '').trim();
  if (!cleaned || cleaned === '-') return 0;

  let normalized = cleaned;
  const hasDot = cleaned.includes('.');
  const hasComma = cleaned.includes(',');

  if (hasDot && hasComma) {
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (hasComma) {
    normalized = cleaned.replace(',', '.');
  } else if (hasDot) {
    const parts = cleaned.split('.');
    const last = parts[parts.length - 1];
    if (last.length === 3 && parts.length >= 2) {
      normalized = cleaned.replace(/\./g, '');
    }
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}
