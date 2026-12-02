import fs from 'fs';
import os from 'os';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { createRequire } from 'module';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../../src/db/database';
import { applyLegacyImport } from '../../src/lib/importers/applyImport';

const require = createRequire(import.meta.url);
const { listImporters, inspectImportFile } = require('../../electron/importers/index.cjs');

const tempDirs: string[] = [];

function makeTempDb(setupSql: (sqlite: DatabaseSync) => void, fileName = 'datapos.db'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lynx-widepos-'));
  tempDirs.push(dir);
  const filePath = path.join(dir, fileName);
  const sqlite = new DatabaseSync(filePath);
  try {
    setupSql(sqlite);
  } finally {
    sqlite.close();
  }
  return filePath;
}

function seedWideposDb(sqlite: DatabaseSync) {
  sqlite.exec(`
    CREATE TABLE rubro (id_rubro INTEGER, nombre TEXT);
    CREATE TABLE um (id_um INTEGER, nombre TEXT);
    CREATE TABLE articulos (
      id_articulo INTEGER, tipo_item TEXT, codigo_articulo TEXT, desc_articulo TEXT,
      id_rubro INTEGER, id_um INTEGER, exist_minima NUMERIC, stock NUMERIC,
      precio_un REAL, lista_precio_1 NUMERIC, lista_precio_2 NUMERIC,
      lista_precio_3 NUMERIC, lista_precio_4 NUMERIC, infoComercial TEXT, del_articulo INTEGER
    );
    CREATE TABLE ccapcue (
      cclipro TEXT, csubcue TEXT, razon TEXT, tipocta INTEGER,
      fecalta TEXT, fecbaja TEXT, cuit TEXT, email TEXT, celular TEXT, dir_calle TEXT
    );
    CREATE TABLE ffasven (
      codigo TEXT, decripcion TEXT, password TEXT, porcen NUMERIC,
      es_supervisor INTEGER, es_cajero INTEGER, es_vendedor INTEGER, fecbaja TEXT
    );
    CREATE TABLE ffapfac (
      ccbte TEXT, let TEXT, suc TEXT, nro TEXT, emision TEXT,
      cclipro TEXT, csubcue TEXT, cconvta TEXT, vendedor TEXT, total NUMERIC, descuento NUMERIC
    );
    CREATE TABLE ffasfac (
      ccbte TEXT, let TEXT, suc TEXT, nro TEXT, IdArticulo INTEGER,
      descri TEXT, cant NUMERIC, importe NUMERIC
    );
    CREATE TABLE ffinfpago (
      info_id INTEGER, cbte TEXT, let TEXT, suc TEXT, nro TEXT,
      efe_imp NUMERIC, tarj_id INTEGER, tarj_impcuota NUMERIC
    );
    CREATE TABLE kit_cabe (kit_id INTEGER, codigo_kit TEXT, nombre TEXT, fecAlta TEXT, fecBaja TEXT);
    CREATE TABLE kit_deta (kit_id INTEGER, articulo_id INTEGER, descri TEXT, cant NUMERIC, importe NUMERIC, tipo_item TEXT);
    CREATE TABLE parametro (codigo TEXT, valor TEXT, es_borrado NUMERIC);

    INSERT INTO rubro VALUES (1, 'Cervezas'), (2, 'Insumos');
    INSERT INTO um VALUES (1, 'Kilogramos[Kg]'), (2, 'Litros[Lts]'), (4, 'Unidades');

    INSERT INTO articulos VALUES
      (1, 'P', '7798287170013', 'IPA Pintas', 1, 2, 10, 25, 900, 2500, NULL, NULL, NULL, 'Cerveza artesanal', 0),
      (2, 'P', 'MALTA-01', 'Malta Pale', 2, 1, 0, 50, 1200, NULL, 1800, NULL, NULL, NULL, 0),
      (3, 'P', '9999', 'Producto Eliminado', 1, 4, 0, 5, 100, 200, NULL, NULL, NULL, NULL, 1);

    INSERT INTO ccapcue VALUES
      ('00000001', '00', 'CONSUMIDOR FINAL', 0, NULL, NULL, NULL, NULL, NULL, NULL),
      ('00000002', '00', 'Juan Pérez', 1, NULL, NULL, '20-30111222-3', 'juan@test.com', '3435001122', 'Calle 1'),
      ('00000003', '00', 'Cliente Baja', 1, NULL, '2025-01-01', '20-11222333-4', NULL, NULL, NULL);

    INSERT INTO ffasven VALUES ('V0001', 'Pablo', 'SECRETO', 0, 1, 1, 1, NULL);
    INSERT INTO ffapfac VALUES
      ('TKT', 'B', '0001', '00000001', '2025-05-01 21:15:00', '00000001', '00', 'CASH', 'V0001', 5000, 0),
      ('TKT', 'B', '0001', '00000002', '02/05/2025 22:30:00', '00000002', '00', 'CARD', 'V0001', 2500, 100);
    INSERT INTO ffasfac VALUES
      ('TKT', 'B', '0001', '00000001', 1, 'IPA Pintas', 2, 2500),
      ('TKT', 'B', '0001', '00000002', 1, 'IPA Pintas', 1, 2500);
    INSERT INTO ffinfpago VALUES
      (1, 'TKT', 'B', '0001', '00000001', 5000, 0, 0),
      (2, 'TKT', 'B', '0001', '00000002', 0, 1, 2500);

    INSERT INTO kit_cabe VALUES (1, 'K1', 'Combo Birra', '2025-01-01', NULL);
    INSERT INTO parametro VALUES
      ('SHOP_NAME', 'La Birra Test', 0),
      ('SHOP_ADDRESS', 'Av. Siempre Viva 123', 0),
      ('COMPUTER_ID', 'SECRET-HW-ID', 0);
  `);
}

beforeEach(async () => {
  await Promise.all(db.tables.map(t => t.clear()));
  localStorage.clear();
});

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('registro e importador WidePOS', () => {
  it('lista WidePOS en el registro extensible', () => {
    const list = listImporters();
    expect(list.some((i: any) => i.id === 'widepos' && i.extensions.includes('db'))).toBe(true);
  });

  it('inspecciona datapos.db mapeando precios, rubros, unidades, clientes y ventas sin exponer claves', () => {
    const filePath = makeTempDb(seedWideposDb);
    const preview = inspectImportFile('widepos', filePath);

    expect(preview.business).toEqual({ name: 'La Birra Test', address: 'Av. Siempre Viva 123' });
    expect(preview.summary.products).toBe(2);
    expect(preview.summary.deletedProductsSkipped).toBe(1);
    expect(preview.summary.customers).toBe(1);
    expect(preview.summary.orders).toBe(2);
    expect(preview.summary.categories).toEqual(['Cervezas', 'Insumos']);
    expect(preview.warnings.length).toBe(1);

    const ipa = preview.data.products[0];
    expect(ipa).toMatchObject({
      name: 'IPA Pintas',
      sku: '7798287170013',
      barcode: '7798287170013',
      category: 'Cervezas',
      unit: 'l',
      stock: 25,
      minStock: 10,
      cost: 900,
      price: 2500,
      takeawayPrice: 2500,
    });
    expect(preview.data.products[1]).toMatchObject({
      name: 'Malta Pale',
      unit: 'kg',
      price: 1800,
      cost: 1200,
    });

    expect(preview.data.customers[0]).toMatchObject({
      dni: '20301112223',
      name: 'Juan Pérez',
      email: 'juan@test.com',
      phone: '3435001122',
    });

    expect(preview.data.orders[0]).toMatchObject({
      externalRef: 'widepos:TKT-B-0001-00000001',
      paymentMethod: 'Efectivo',
      closedBy: 'Pablo',
      total: 5000,
    });
    expect(preview.data.orders[1]).toMatchObject({
      externalRef: 'widepos:TKT-B-0001-00000002',
      paymentMethod: 'Tarjeta',
      discountAmount: 100,
    });
    expect(JSON.stringify(preview)).not.toContain('SECRETO');
    expect(JSON.stringify(preview)).not.toContain('SECRET-HW-ID');
  });

  it('rechaza archivos no SQLite o sin tablas de WidePOS', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lynx-bad-'));
    tempDirs.push(dir);
    const badText = path.join(dir, 'falso.db');
    fs.writeFileSync(badText, 'esto no es sqlite');
    expect(() => inspectImportFile('widepos', badText)).toThrow(/SQLite/i);

    const emptySqlite = makeTempDb(s => s.exec('CREATE TABLE otra (id INTEGER);'), 'otro.db');
    expect(() => inspectImportFile('widepos', emptySqlite)).toThrow(/WidePOS/i);
    expect(() => inspectImportFile('desconocido', emptySqlite)).toThrow(/no soportado/i);
  });
});

describe('motor de fusión applyLegacyImport', () => {
  it('importa productos, clientes, ventas y nombre, evitando duplicados y actualizando si se solicita', async () => {
    const filePath = makeTempDb(seedWideposDb);
    const preview = inspectImportFile('widepos', filePath);
    const setBusinessName = vi.fn();

    const first = await applyLegacyImport(
      preview,
      {
        importProducts: true,
        importCustomers: true,
        importOrders: true,
        importBusinessName: true,
        conflictMode: 'skip',
      },
      { setBusinessName }
    );

    expect(first).toEqual({
      productsAdded: 2,
      productsUpdated: 0,
      productsSkipped: 0,
      customersAdded: 1,
      customersSkipped: 0,
      ordersAdded: 2,
      ordersSkipped: 0,
      businessUpdated: true,
    });
    expect(setBusinessName).toHaveBeenCalledWith('La Birra Test');
    expect(await db.products.count()).toBe(2);
    expect(await db.customers.count()).toBe(1);
    expect(await db.orders.count()).toBe(2);

    // Modificamos un precio en el preview y reimportamos en modo 'update'
    preview.data.products[0].price = 2800;
    preview.data.products[0].takeawayPrice = 2800;
    const second = await applyLegacyImport(preview, {
      importProducts: true,
      importCustomers: true,
      importOrders: true,
      importBusinessName: false,
      conflictMode: 'update',
    });

    expect(second.productsAdded).toBe(0);
    expect(second.productsUpdated).toBe(2);
    expect(second.customersSkipped).toBe(1);
    expect(second.ordersAdded).toBe(0);
    expect(second.ordersSkipped).toBe(2);

    const updatedIpa = await db.products.where('sku').equals('7798287170013').first();
    expect(updatedIpa?.price).toBe(2800);
    expect(updatedIpa?.priceHistory?.length).toBe(1);
    expect(updatedIpa?.priceHistory?.[0].oldPrice).toBe(2500);
  });
});
