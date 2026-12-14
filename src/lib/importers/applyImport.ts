import { db } from '../../db/database';
import { createBackup } from '../backup';
import { getIpc } from '../ipc';
import { LoggerService } from '../LoggerService';

export interface ImporterDescriptor {
  id: string;
  name: string;
  description: string;
  extensions: string[];
  supports: {
    products: boolean;
    customers: boolean;
    orders: boolean;
    business: boolean;
  };
}

export interface ImportedProduct {
  sourceId?: number;
  name: string;
  sku: string;
  barcode?: string;
  category: string;
  unit: string;
  stock: number;
  minStock?: number;
  cost: number;
  price: number;
  takeawayPrice: number;
  description?: string;
  image?: string;
  status: string;
}

export interface ImportedCustomer {
  dni: string;
  name: string;
  email?: string;
  phone?: string;
  points: number;
}

export interface ImportedOrderItem {
  sourceProductId?: number;
  name: string;
  qty: number;
  price: number;
}

export interface ImportedOrder {
  externalRef: string;
  timestamp: string;
  total: number;
  discountAmount?: number;
  paymentMethod: string;
  closedBy?: string;
  items: ImportedOrderItem[];
}

export interface ImportPreview {
  importerId: string;
  importerName: string;
  fileName: string;
  business?: { name?: string; address?: string };
  summary: {
    products: number;
    deletedProductsSkipped: number;
    customers: number;
    orders: number;
    categories: string[];
  };
  warnings: string[];
  data: {
    products: ImportedProduct[];
    customers: ImportedCustomer[];
    orders: ImportedOrder[];
    business?: { name?: string; address?: string };
  };
}

export interface ApplyImportOptions {
  importProducts: boolean;
  importCustomers: boolean;
  importOrders: boolean;
  importBusinessName: boolean;
  conflictMode: 'skip' | 'update';
}

export interface ApplyImportResult {
  productsAdded: number;
  productsUpdated: number;
  productsSkipped: number;
  customersAdded: number;
  customersSkipped: number;
  ordersAdded: number;
  ordersSkipped: number;
  businessUpdated: boolean;
}

export async function listLegacyImporters(): Promise<ImporterDescriptor[]> {
  const ipc = getIpc();
  return ipc ? ipc.invoke<ImporterDescriptor[]>('importers-list') : [];
}

export async function inspectLegacyDatabase(importerId: string): Promise<ImportPreview | null> {
  const ipc = getIpc();
  if (!ipc) throw new Error('La importación desde archivos SQLite requiere la app de escritorio (PC principal).');
  return ipc.invoke<ImportPreview | null>('importers-inspect-dialog', importerId);
}

/**
 * Fusiona los datos normalizados de un sistema anterior dentro de Dexie.
 * Crea una copia de seguridad previa en Electron y evita duplicados al reimportar.
 */
export async function applyLegacyImport(
  preview: ImportPreview,
  options: ApplyImportOptions,
  callbacks?: { setBusinessName?: (name: string) => void }
): Promise<ApplyImportResult> {
  if (getIpc()) {
    await createBackup('prerestore');
  }

  const result: ApplyImportResult = {
    productsAdded: 0,
    productsUpdated: 0,
    productsSkipped: 0,
    customersAdded: 0,
    customersSkipped: 0,
    ordersAdded: 0,
    ordersSkipped: 0,
    businessUpdated: false,
  };

  const existingProducts = await db.products.toArray();
  const bySku = new Map<string, (typeof existingProducts)[number]>();
  const byBarcode = new Map<string, (typeof existingProducts)[number]>();
  const byName = new Map<string, (typeof existingProducts)[number]>();

  const indexProduct = (prod: (typeof existingProducts)[number]) => {
    if (prod.sku) bySku.set(prod.sku.trim().toLowerCase(), prod);
    if (prod.barcode) byBarcode.set(prod.barcode.trim().toLowerCase(), prod);
    if (prod.name) byName.set(prod.name.trim().toLowerCase(), prod);
  };
  for (const prod of existingProducts) indexProduct(prod);

  const sourceToProductId = new Map<number, number>();

  if (options.importProducts && preview.data.products.length > 0) {
    for (const p of preview.data.products) {
      const skuKey = p.sku?.trim().toLowerCase();
      const barcodeKey = p.barcode?.trim().toLowerCase();
      const nameKey = p.name.trim().toLowerCase();
      const existing =
        (skuKey ? bySku.get(skuKey) : undefined) ||
        (barcodeKey ? byBarcode.get(barcodeKey) : undefined) ||
        byName.get(nameKey);

      if (!existing) {
        const record = {
          name: p.name,
          sku: p.sku,
          barcode: p.barcode,
          category: p.category,
          unit: p.unit,
          stock: p.stock,
          minStock: p.minStock,
          cost: p.cost,
          price: p.price,
          takeawayPrice: p.takeawayPrice,
          description: p.description,
          image: p.image,
          status: p.status || 'active',
          priceHistory: [],
        };
        const newId = Number(await db.products.add(record));
        if (p.sourceId != null) sourceToProductId.set(p.sourceId, newId);
        indexProduct({ ...record, id: newId });
        result.productsAdded++;
      } else {
        if (p.sourceId != null && existing.id != null) {
          sourceToProductId.set(p.sourceId, existing.id);
        }
        if (options.conflictMode === 'update' && existing.id != null) {
          const priceHistory = Array.isArray(existing.priceHistory) ? [...existing.priceHistory] : [];
          if (existing.price !== p.price) {
            priceHistory.push({
              date: new Date().toISOString(),
              oldPrice: existing.price,
              newPrice: p.price,
              oldTakeaway: existing.takeawayPrice,
              newTakeaway: p.takeawayPrice,
            });
          }
          await db.products.update(existing.id, {
            price: p.price,
            takeawayPrice: p.takeawayPrice,
            stock: p.stock,
            cost: p.cost,
            minStock: p.minStock ?? existing.minStock,
            category: p.category,
            unit: p.unit,
            barcode: p.barcode ?? existing.barcode,
            image: p.image ?? existing.image,
            priceHistory,
          });
          result.productsUpdated++;
        } else {
          result.productsSkipped++;
        }
      }
    }
  }

  if (options.importCustomers && preview.data.customers.length > 0) {
    const existingCustomers = await db.customers.toArray();
    const seenDnis = new Set(existingCustomers.map(c => c.dni.trim().toLowerCase()));
    for (const c of preview.data.customers) {
      const dni = c.dni.trim();
      if (!dni || seenDnis.has(dni.toLowerCase())) {
        result.customersSkipped++;
        continue;
      }
      await db.customers.add({
        dni,
        name: c.name,
        email: c.email,
        phone: c.phone,
        points: c.points || 0,
      });
      seenDnis.add(dni.toLowerCase());
      result.customersAdded++;
    }
  }

  if (options.importOrders && preview.data.orders.length > 0) {
    const existingOrders = await db.orders.toArray();
    const seenRefs = new Set(existingOrders.map(o => o.paymentRef).filter(Boolean));
    for (const o of preview.data.orders) {
      if (o.externalRef && seenRefs.has(o.externalRef)) {
        result.ordersSkipped++;
        continue;
      }
      const items = o.items.map(it => ({
        productId:
          (it.sourceProductId != null ? sourceToProductId.get(it.sourceProductId) : undefined) ??
          byName.get(it.name.trim().toLowerCase())?.id,
        name: it.name,
        qty: it.qty,
        price: it.price,
      }));
      await db.orders.add({
        tableId: 'POS_FAST',
        items,
        total: o.total,
        status: 'closed',
        timestamp: o.timestamp,
        paymentMethod: o.paymentMethod,
        closedBy: o.closedBy,
        discountAmount: o.discountAmount || undefined,
        paymentRef: o.externalRef,
      });
      if (o.externalRef) seenRefs.add(o.externalRef);
      result.ordersAdded++;
    }
  }

  if (options.importBusinessName && preview.business?.name) {
    callbacks?.setBusinessName?.(preview.business.name);
    result.businessUpdated = true;
  }

  await LoggerService.audit(
    'IMPORT',
    'LEGACY_DB',
    `${preview.importerName} (${preview.fileName}): +${result.productsAdded} prod (${result.productsUpdated} act.), +${result.customersAdded} cli, +${result.ordersAdded} ventas`
  ).catch(() => {});

  return result;
}
