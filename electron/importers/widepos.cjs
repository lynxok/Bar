const fs = require('fs');
const path = require('path');

const SQLITE_MAGIC = 'SQLite format 3\0';

function assertSqliteFile(filePath) {
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.alloc(16);
    const bytes = fs.readSync(fd, buf, 0, 16, 0);
    if (bytes < 16 || buf.toString('utf8', 0, 16) !== SQLITE_MAGIC) {
      throw new Error('El archivo seleccionado no es una base de datos SQLite válida.');
    }
  } finally {
    fs.closeSync(fd);
  }
}

function mapWideposUnit(rawName) {
  const s = String(rawName || '').trim();
  if (!s) return 'Unidades';
  if (/kilo|kg/i.test(s)) return 'kg';
  if (/gram|grs|\bg\b/i.test(s)) return 'g';
  if (/mililit|ml/i.test(s)) return 'ml';
  if (/litro|lts|\bl\b/i.test(s)) return 'l';
  if (/porci/i.test(s)) return 'Porciones';
  return 'Unidades';
}

function parseWideposDate(raw) {
  const s = String(raw || '').trim();
  if (!s) return new Date().toISOString();
  // Formato ISO/SQL: "YYYY-MM-DD HH:MM:SS"
  const isoLike = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
  if (isoLike) {
    const d = new Date(
      Number(isoLike[1]),
      Number(isoLike[2]) - 1,
      Number(isoLike[3]),
      Number(isoLike[4] || 0),
      Number(isoLike[5] || 0),
      Number(isoLike[6] || 0)
    );
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  // Formato regional: "DD/MM/YYYY HH:MM:SS"
  const latam = /^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
  if (latam) {
    const d = new Date(
      Number(latam[3]),
      Number(latam[2]) - 1,
      Number(latam[1]),
      Number(latam[4] || 0),
      Number(latam[5] || 0),
      Number(latam[6] || 0)
    );
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  const fallback = new Date(s);
  return Number.isNaN(fallback.getTime()) ? new Date().toISOString() : fallback.toISOString();
}

function firstValidPrice(...values) {
  for (const v of values) {
    if (v !== null && v !== undefined && v !== '') {
      const n = Number(v);
      if (Number.isFinite(n) && n > 0) return n;
    }
  }
  return 0;
}

function isGenericConsumer(cclipro, razon) {
  const name = String(razon || '').trim().toUpperCase();
  return name === 'CONSUMIDOR FINAL' || (String(cclipro || '').trim() === '00000001' && !name);
}

function resolvePaymentMethod(payRow, cconvta) {
  if (payRow) {
    const cash = Number(payRow.efe_imp) || 0;
    const hasCard = (Number(payRow.tarj_id) || 0) > 0 || (Number(payRow.tarj_impcuota) || 0) > 0;
    if (cash > 0 && hasCard) return 'Mixto';
    if (hasCard) return 'Tarjeta';
    if (cash > 0) return 'Efectivo';
  }
  const cond = String(cconvta || '').trim().toUpperCase();
  if (cond === 'CASH' || cond === 'EFECTIVO' || cond === 'CONTADO') return 'Efectivo';
  if (/TARJ|CARD|CRED|DEB/.test(cond)) return 'Tarjeta';
  return 'Efectivo';
}

function inspect(filePath) {
  assertSqliteFile(filePath);
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(filePath, { readOnly: true });

  try {
    const tableNames = new Set(
      db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r => r.name)
    );
    const hasTable = (name) => tableNames.has(name);

    if (!hasTable('articulos') || !hasTable('rubro')) {
      throw new Error('El archivo no corresponde a una base de datos de WidePOS (faltan las tablas articulos/rubro).');
    }

    const warnings = [];

    // 1. Rubros y Unidades de medida
    const rubroMap = new Map();
    for (const r of db.prepare('SELECT id_rubro, nombre FROM rubro').all()) {
      const label = String(r.nombre || '').trim();
      if (label) rubroMap.set(Number(r.id_rubro), label);
    }

    const umMap = new Map();
    if (hasTable('um')) {
      for (const u of db.prepare('SELECT id_um, nombre FROM um').all()) {
        umMap.set(Number(u.id_um), mapWideposUnit(u.nombre));
      }
    }

    // 2. Artículos (en WidePOS: precio_un = costo/compra; lista_precio_1..4 = precios de venta)
    const rawArticles = db.prepare(`
      SELECT id_articulo, tipo_item, codigo_articulo, desc_articulo, id_rubro, id_um,
             exist_minima, stock, precio_un, lista_precio_1, lista_precio_2,
             lista_precio_3, lista_precio_4, infoComercial, del_articulo
      FROM articulos
      ORDER BY id_articulo ASC
    `).all();

    let deletedProductsSkipped = 0;
    const products = [];
    const categorySet = new Set();

    for (const r of rawArticles) {
      if (Number(r.del_articulo) === 1) {
        deletedProductsSkipped++;
        continue;
      }
      const name = String(r.desc_articulo || '').trim();
      if (!name) continue;

      const rawCode = String(r.codigo_articulo || '').trim();
      const category = rubroMap.get(Number(r.id_rubro)) || 'General';
      categorySet.add(category);
      const unit = umMap.get(Number(r.id_um)) || 'Unidades';
      const cost = Math.max(0, Number(r.precio_un) || 0);
      const price = firstValidPrice(r.lista_precio_1, r.lista_precio_2, r.lista_precio_3, r.lista_precio_4, cost);
      const minStock = Number(r.exist_minima);

      products.push({
        sourceId: Number(r.id_articulo),
        name,
        sku: rawCode || `WP-${r.id_articulo}`,
        barcode: rawCode.length >= 4 ? rawCode : undefined,
        category,
        unit,
        stock: Number(r.stock) || 0,
        minStock: Number.isFinite(minStock) && minStock > 0 ? minStock : undefined,
        cost,
        price,
        takeawayPrice: price,
        description: r.infoComercial ? String(r.infoComercial).trim() || undefined : undefined,
        status: 'active',
      });
    }

    // Kits / combos (si existen en kit_cabe + kit_deta)
    if (hasTable('kit_cabe') && hasTable('kit_deta')) {
      const activeKits = db.prepare("SELECT kit_id, nombre FROM kit_cabe WHERE fecBaja IS NULL OR TRIM(fecBaja) = ''").all();
      if (activeKits.length > 0) {
        warnings.push(`Se detectaron ${activeKits.length} kit(s)/combo(s) en WidePOS; revisá sus recetas luego de importar.`);
      }
    }

    // 3. Clientes (ccapcue, omitiendo CONSUMIDOR FINAL genérico y dados de baja)
    const customers = [];
    if (hasTable('ccapcue')) {
      const rawCustomers = db.prepare(`
        SELECT cclipro, csubcue, razon, fecbaja, cuit, email, celular
        FROM ccapcue
      `).all();
      for (const c of rawCustomers) {
        if (c.fecbaja && String(c.fecbaja).trim() !== '') continue;
        const name = String(c.razon || '').trim();
        if (!name || isGenericConsumer(c.cclipro, name)) continue;
        const cuitDigits = String(c.cuit || '').replace(/\D/g, '');
        const dni = cuitDigits.length >= 6
          ? cuitDigits
          : `WP-${String(c.cclipro || '').trim()}-${String(c.csubcue || '00').trim()}`;
        customers.push({
          dni,
          name,
          email: c.email ? String(c.email).trim() || undefined : undefined,
          phone: c.celular ? String(c.celular).trim() || undefined : undefined,
          points: 0,
        });
      }
    }

    // 4. Ventas históricas (ffapfac + ffasfac + ffinfpago + ffasven, omitiendo contraseñas)
    const orders = [];
    if (hasTable('ffapfac')) {
      const sellers = new Map();
      if (hasTable('ffasven')) {
        for (const s of db.prepare('SELECT codigo, decripcion FROM ffasven').all()) {
          const code = String(s.codigo || '').trim();
          const desc = String(s.decripcion || '').trim();
          if (code && desc) sellers.set(code, desc);
        }
      }

      const payments = new Map();
      if (hasTable('ffinfpago')) {
        for (const p of db.prepare('SELECT cbte, let, suc, nro, efe_imp, tarj_id, tarj_impcuota FROM ffinfpago').all()) {
          const key = `${p.cbte}|${p.let}|${p.suc}|${p.nro}`;
          payments.set(key, p);
        }
      }

      const itemsByDoc = new Map();
      if (hasTable('ffasfac')) {
        for (const it of db.prepare('SELECT ccbte, let, suc, nro, IdArticulo, descri, cant, importe FROM ffasfac').all()) {
          const key = `${it.ccbte}|${it.let}|${it.suc}|${it.nro}`;
          if (!itemsByDoc.has(key)) itemsByDoc.set(key, []);
          itemsByDoc.get(key).push({
            sourceProductId: Number(it.IdArticulo) || undefined,
            name: String(it.descri || '').trim() || 'Artículo',
            qty: Number(it.cant) || 1,
            price: Number(it.importe) || 0,
          });
        }
      }

      for (const fac of db.prepare('SELECT ccbte, let, suc, nro, emision, cconvta, vendedor, total, descuento FROM ffapfac').all()) {
        const key = `${fac.ccbte}|${fac.let}|${fac.suc}|${fac.nro}`;
        const items = itemsByDoc.get(key) || [];
        const payRow = payments.get(key);
        const sellerCode = String(fac.vendedor || '').trim();
        orders.push({
          externalRef: `widepos:${fac.ccbte}-${fac.let}-${fac.suc}-${fac.nro}`,
          timestamp: parseWideposDate(fac.emision),
          total: Number(fac.total) || 0,
          discountAmount: Number(fac.descuento) || 0,
          paymentMethod: resolvePaymentMethod(payRow, fac.cconvta),
          closedBy: sellers.get(sellerCode) || sellerCode || 'WidePOS',
          items,
        });
      }
    }

    // 5. Datos básicos del comercio (solo nombre/dirección no sensibles)
    const business = {};
    if (hasTable('parametro')) {
      for (const p of db.prepare("SELECT codigo, valor FROM parametro WHERE codigo IN ('SHOP_NAME', 'SHOP_ADDRESS') AND (es_borrado IS NULL OR es_borrado = 0)").all()) {
        const val = String(p.valor || '').trim();
        if (!val) continue;
        if (p.codigo === 'SHOP_NAME') business.name = val;
        if (p.codigo === 'SHOP_ADDRESS') business.address = val;
      }
    }

    return {
      importerId: 'widepos',
      importerName: 'WidePOS',
      fileName: path.basename(filePath),
      business: Object.keys(business).length ? business : undefined,
      summary: {
        products: products.length,
        deletedProductsSkipped,
        customers: customers.length,
        orders: orders.length,
        categories: Array.from(categorySet).sort((a, b) => a.localeCompare(b, 'es')),
      },
      warnings,
      data: {
        products,
        customers,
        orders,
        business: Object.keys(business).length ? business : undefined,
      },
    };
  } finally {
    db.close();
  }
}

module.exports = {
  id: 'widepos',
  name: 'WidePOS',
  description: 'Importa productos, rubros, stock, clientes y ventas desde datapos.db (SQLite).',
  extensions: ['db', 'sqlite', 'sqlite3'],
  supports: { products: true, customers: true, orders: true, business: true },
  inspect,
};
