import type { Product } from '@/domain/entities';

type Fav = { productId: string; unitPriceCents: number; lastUsedAt: number };
type Store = Record<string, Fav[]>;

const KEY = 'lacuenta-venue-favorites';
const MAX = 8;

function load(): Store {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Store) : {};
  } catch {
    return {};
  }
}

function save(store: Store): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    // sin almacenamiento disponible
  }
}

export function venueKeyFromName(name: string): string {
  return name.trim().toLocaleLowerCase('es').replace(/\s+/g, ' ').slice(0, 80) || 'sin-local';
}

export function rememberVenueProduct(venueKey: string, productId: string, unitPriceCents: number): void {
  if (!venueKey || !productId) return;
  const store = load();
  const list = (store[venueKey] ?? []).filter((f) => f.productId !== productId);
  list.unshift({ productId, unitPriceCents, lastUsedAt: Date.now() });
  store[venueKey] = list.slice(0, MAX);
  save(store);
}

export function getVenueFavoriteProducts(venueKey: string, products: Product[]): Array<Product & { lastPriceCents: number }> {
  const store = load();
  const list = store[venueKey] ?? [];
  const result: Array<Product & { lastPriceCents: number }> = [];
  for (const fav of list) {
    const product = products.find((p) => p.id === fav.productId);
    if (product) result.push({ ...product, lastPriceCents: fav.unitPriceCents });
  }
  return result;
}
