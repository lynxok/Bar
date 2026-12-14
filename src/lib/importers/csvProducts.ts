import { parseCurrency } from '../format';
import type { ImportedProduct, ImportPreview } from './applyImport';

const HEADER_ALIASES: Record<string, keyof ImportedProduct | 'takeawayPrice'> = {
  itemname: 'name',
  nombre: 'name',
  producto: 'name',
  name: 'name',
  barcode: 'barcode',
  codigobarras: 'barcode',
  ean: 'barcode',
  sku: 'sku',
  codigo: 'sku',
  quantity: 'stock',
  stock: 'stock',
  cantidad: 'stock',
  stockprice: 'cost',
  costo: 'cost',
  cost: 'cost',
  saleprice: 'price',
  precio: 'price',
  preciolocal: 'price',
  price: 'price',
  preciollevar: 'takeawayPrice',
  takeawayprice: 'takeawayPrice',
  category: 'category',
  categoria: 'category',
  unidad: 'unit',
  unit: 'unit',
  stkmin: 'minStock',
  stockminimo: 'minStock',
  minstock: 'minStock',
  image: 'image',
  imagen: 'image',
  foto: 'image',
  imageurl: 'image',
};

function normalizeHeader(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function detectDelimiter(headerLine: string): ';' | ',' {
  const semicolons = (headerLine.match(/;/g) || []).length;
  const commas = (headerLine.match(/,/g) || []).length;
  return semicolons >= commas ? ';' : ',';
}

function splitCsvLine(line: string, delimiter: ';' | ','): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

/**
 * Parsea un archivo CSV de productos (WidePOS o genérico) a ImportPreview
 * listo para aplicar con applyLegacyImport.
 */
export function parseProductsCsv(csvText: string, fileName = 'productos.csv'): ImportPreview {
  const cleanText = csvText.replace(/^\uFEFF/, '');
  const lines = cleanText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    throw new Error('El archivo CSV no contiene filas de productos.');
  }

  const delimiter = detectDelimiter(lines[0]);
  const rawHeaders = splitCsvLine(lines[0], delimiter);
  const colMap = new Map<number, keyof ImportedProduct>();

  rawHeaders.forEach((h, idx) => {
    const mapped = HEADER_ALIASES[normalizeHeader(h)];
    if (mapped) colMap.set(idx, mapped);
  });

  if (!Array.from(colMap.values()).includes('name')) {
    throw new Error('No se encontró la columna de nombre de producto (ItemName / Nombre).');
  }

  const products: ImportedProduct[] = [];
  const categoriesSet = new Set<string>();
  let zeroPriceCount = 0;

  for (let i = 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i], delimiter);
    const row: Record<string, string> = {};
    colMap.forEach((field, idx) => {
      row[field] = (cells[idx] ?? '').trim();
    });

    const name = row.name?.trim();
    if (!name) continue;

    const barcode = row.barcode?.trim() || undefined;
    const sku = row.sku?.trim() || barcode || `CSV-${i}`;
    const stock = parseCurrency(row.stock);
    const cost = parseCurrency(row.cost);
    const price = parseCurrency(row.price);
    const rawTakeaway = row.takeawayPrice ? parseCurrency(row.takeawayPrice) : 0;
    const takeawayPrice = rawTakeaway > 0 ? rawTakeaway : price;
    const category = row.category?.trim() || 'General';
    const unit = row.unit?.trim() || 'Unidades';
    const rawMinStock = row.minStock ? parseCurrency(row.minStock) : 0;
    const minStock = rawMinStock > 0 ? rawMinStock : undefined;
    const image = row.image?.trim() || undefined;

    if (price === 0) zeroPriceCount++;
    categoriesSet.add(category);

    products.push({
      name,
      sku,
      barcode,
      category,
      unit,
      stock,
      minStock,
      cost,
      price,
      takeawayPrice,
      image,
      status: 'active',
    });
  }

  const warnings: string[] = [];
  if (zeroPriceCount > 0) {
    warnings.push(`${zeroPriceCount} producto(s) tienen precio $0.`);
  }

  return {
    importerId: 'csv-products',
    importerName: 'Importador CSV (WidePOS / Genérico)',
    fileName,
    summary: {
      products: products.length,
      deletedProductsSkipped: 0,
      customers: 0,
      orders: 0,
      categories: Array.from(categoriesSet).sort(),
    },
    warnings,
    data: {
      products,
      customers: [],
      orders: [],
    },
  };
}
