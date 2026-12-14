import { describe, expect, it } from 'vitest';
import { parseCurrency } from '../../src/lib/format';
import { parseProductsCsv } from '../../src/lib/importers/csvProducts';

describe('parseCurrency', () => {
  it('parsea montos es-AR y estándar correctamente', () => {
    expect(parseCurrency('12.000')).toBe(12000);
    expect(parseCurrency('12.500,50')).toBe(12500.5);
    expect(parseCurrency('$ 7.000')).toBe(7000);
    expect(parseCurrency('1500.5')).toBe(1500.5);
    expect(parseCurrency('')).toBe(0);
    expect(parseCurrency(0)).toBe(0);
    expect(parseCurrency(null)).toBe(0);
  });
});

describe('parseProductsCsv', () => {
  it('parsea CSV de WidePOS con ;, BOM, StkMin, precio 0 y comas dentro del nombre', () => {
    const csv = [
      '\uFEFFItemName;Barcode;Quantity;StockPrice;SalePrice;Category;Unidad;StkMin;margen$;margenP',
      'Fernet Branca 750;7790290101602;4;0;19000;Aperitivos;;3;19000;1',
      'Saint Felicien (con estuche,Malbec);7794450000026;1;0;27000;Vinos Tintos;;0;27000;1',
      'Aconcagua - Gin Lime Special (750 ml.);736373868175;1;0;0;Bebidas Blancas;;0;0;1',
    ].join('\r\n');

    const preview = parseProductsCsv(csv, 'stock_widepos.csv');

    expect(preview.fileName).toBe('stock_widepos.csv');
    expect(preview.summary.products).toBe(3);
    expect(preview.summary.categories).toEqual(['Aperitivos', 'Bebidas Blancas', 'Vinos Tintos']);
    expect(preview.warnings).toContain('1 producto(s) tienen precio $0.');

    const [fernet, vino, gin] = preview.data.products;
    expect(fernet).toMatchObject({
      name: 'Fernet Branca 750',
      barcode: '7790290101602',
      sku: '7790290101602',
      stock: 4,
      cost: 0,
      price: 19000,
      takeawayPrice: 19000,
      category: 'Aperitivos',
      unit: 'Unidades',
      minStock: 3,
      status: 'active',
    });

    expect(vino.name).toBe('Saint Felicien (con estuche,Malbec)');
    expect(vino.minStock).toBeUndefined();
    expect(gin.price).toBe(0);
    expect(gin.takeawayPrice).toBe(0);
  });

  it('soporta columna Image opcional', () => {
    const csv = [
      'ItemName;Barcode;Quantity;StockPrice;SalePrice;Category;Unidad;StkMin;Image',
      'Patagonia 24.7;7792798002399;10;0;4500;Cervezas;;0;https://images.openfoodfacts.org/patagonia.jpg',
    ].join('\n');
    const preview = parseProductsCsv(csv, 'test.csv');
    expect(preview.data.products[0].image).toBe('https://images.openfoodfacts.org/patagonia.jpg');
  });
});
