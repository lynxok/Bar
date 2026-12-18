/** Pure helpers for kitchen comandas filtering, formatting, and new-arrival detection. */

export interface ComandaItemLike {
  name: string;
  qty?: number;
  price?: number;
  notes?: string;
}

export interface ComandaLike {
  id?: number;
  tableId: string;
  items: ComandaItemLike[];
  status: string;
  timestamp: string;
}

/** Formats a comanda's tableId for display in Caja, Cocina, and Mozo views. */
export function formatComandaTable(tableId?: string): string {
  if (!tableId || tableId === 'POS_FAST') return 'POS / Llevar';
  if (/^T-/i.test(tableId)) return `Mesa ${tableId.slice(2)}`;
  if (/^mesa\b/i.test(tableId)) return tableId;
  return `Mesa ${tableId}`;
}

/** Returns comandas marked ready by kitchen, ordered oldest-first (FIFO). */
export function getReadyComandas<T extends ComandaLike>(comandas: T[]): T[] {
  return comandas
    .filter(c => c.status === 'ready')
    .slice()
    .sort((a, b) => String(a.timestamp || '').localeCompare(String(b.timestamp || '')));
}

/** Counts comandas currently pending or being prepared in kitchen. */
export function getActiveKitchenCount(comandas: ComandaLike[]): number {
  return comandas.filter(c => c.status === 'pending' || c.status === 'preparing' || c.status === 'cooking').length;
}

/** Groups item names by kitchen status for a single table. */
export function getComandaItemSets<T extends ComandaLike>(comandas: T[], tableId: string) {
  const tableComandas = comandas.filter(c => c.tableId === tableId);
  const pendingItems = new Set(
    tableComandas
      .filter(c => c.status === 'pending' || c.status === 'preparing' || c.status === 'cooking')
      .flatMap(c => (c.items || []).map(i => i.name))
  );
  const readyComandas = getReadyComandas(tableComandas);
  const readyItems = new Set(readyComandas.flatMap(c => (c.items || []).map(i => i.name)));
  return { pendingItems, readyItems, readyComandas };
}

/**
 * Tracks seen numeric IDs once DB hydration completes.
 * First hydrated snapshot seeds the set silently; every later new ID is returned in `added`,
 * including the 0 -> 1 transition when the first order arrives on an empty board.
 */
export function detectNewIds(
  seenIds: Set<number> | null,
  items: Array<{ id?: number }>,
  loaded = true,
): { nextSeen: Set<number> | null; added: number[] } {
  if (!loaded) return { nextSeen: seenIds, added: [] };
  const ids = items.map(i => i.id).filter((id): id is number => typeof id === 'number');
  if (seenIds === null) {
    return { nextSeen: new Set(ids), added: [] };
  }
  const added: number[] = [];
  const nextSeen = new Set(seenIds);
  for (const id of ids) {
    if (!nextSeen.has(id)) {
      nextSeen.add(id);
      added.push(id);
    }
  }
  return { nextSeen, added };
}

/** Filters order items to only those produced by kitchen (isKitchen === true). */
export function filterKitchenItems<
  T extends { productId?: number; id?: string | number; name?: string; isKitchen?: boolean }
>(items: T[], products: Array<{ id?: number; name: string; isKitchen?: boolean }>): T[] {
  return items.filter(item => {
    if (typeof item.isKitchen === 'boolean') return item.isKitchen;
    const prod = products.find(
      p =>
        (item.productId != null && p.id === item.productId) ||
        (item.id != null && String(p.id) === String(item.id)) ||
        (item.name != null && p.name === item.name)
    );
    return Boolean(prod?.isKitchen);
  });
}
