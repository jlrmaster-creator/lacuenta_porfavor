import { parseEuroToCents } from '@/core/money';
import type { Cents, Product } from '@/domain/entities';

/** Consumición extraída de una frase dictada, lista para revisar y guardar. */
export interface VoiceConsumptionDraft {
  quantity: number;
  productName: string;
  productId: string;
  categoryId: string;
  unitPriceCents: Cents;
  spokenName: string;
  warning?: string;
}

/** Producto mínimo necesario para resolver un nombre dictado contra el catálogo. */
type VoiceProduct = Pick<Product, 'id' | 'name' | 'categoryId' | 'suggestedPriceCents'>;

const NUMBER_WORDS: Record<string, number> = {
  cero: 0,
  un: 1, una: 1, uno: 1,
  dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9,
  diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15,
  dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19,
  veinte: 20, veintiun: 21, veintiuno: 21, veintiuna: 21,
  treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60,
  setenta: 70, ochenta: 80, noventa: 90, cien: 100,
};

const CONNECTORS = new Set([
  'de', 'del', 'la', 'las', 'el', 'los', 'un', 'una', 'unos', 'unas',
  'a', 'por', 'para', 'y', 'e', 'con', 'coma', 'euro', 'euros',
]);

const NUMBER_ALTERNATION = Object.keys(NUMBER_WORDS)
  .sort((a, b) => b.length - a.length)
  .join('|');

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/€/g, ' euros ')
    .replace(/(\d),(\d)/g, '$1.$2') // la coma decimal no separa consumiciones
    .replace(/[;,|]/g, ' ') // las comas dictadas son simples pausas
    .replace(/\s+/g, ' ')
    .trim();
}

function numberValue(token: string): number | null {
  if (/^\d+$/.test(token)) return Number(token);
  return NUMBER_WORDS[token] ?? null;
}

function numberFromWords(words: string[]): number | null {
  let units = 0;
  let tens = 0;
  let found = false;
  for (const word of words) {
    if (word === 'y') continue;
    const value = numberValue(word);
    if (value === null) continue;
    found = true;
    if (value === 100) {
      tens = 100;
    } else if (value >= 10 && value < 100 && tens === 0) {
      tens = value;
    } else {
      units += value;
    }
  }
  return found ? units + tens : null;
}

function quantityFrom(token: string | undefined): number | null {
  if (!token) return null;
  const value = numberValue(token);
  return value !== null && value >= 1 && value <= 99 ? value : null;
}

interface PriceMatch {
  start: number;
  end: number;
  cents: Cents;
}

/** Localiza todos los precios de la frase, incluso sin comas y con números en palabras. */
function findPrices(text: string): PriceMatch[] {
  const matches: PriceMatch[] = [];

  // «3 euros», «1.5 euros», «3 €» (la € ya se normalizó a «euros»).
  const numeric = /(\d+(?:\.\d{1,2})?)\s*euros?\b/g;
  for (const match of text.matchAll(numeric)) {
    const cents = parseEuroToCents(match[1] ?? '');
    if (cents !== null && match.index !== undefined) {
      matches.push({ start: match.index, end: match.index + match[0].length, cents });
    }
  }

  // «tres euros», «un euro», «veintiún euros».
  const spokenCurrency = new RegExp(`\\b(${NUMBER_ALTERNATION})\\s+euros?\\b`, 'g');
  for (const match of text.matchAll(spokenCurrency)) {
    const euros = numberValue(match[1] ?? '');
    if (euros !== null && match.index !== undefined) {
      matches.push({ start: match.index, end: match.index + match[0].length, cents: euros * 100 });
    }
  }

  // «un euro con cincuenta», «uno coma cinco», «dos coma cincuenta».
  const spokenDecimal = /\b([a-z]+)(?:\s+euros?)?\s+(con|coma)\s+([a-z0-9]+)(?:\s+euros?)?\b/g;
  for (const match of text.matchAll(spokenDecimal)) {
    const euros = numberValue(match[1] ?? '');
    const connector = match[2];
    const decimalToken = match[3] ?? '';
    if (euros === null || !connector || match.index === undefined) continue;

    let decimals: number | null;
    if (/^\d+$/.test(decimalToken)) {
      decimals = Number(decimalToken);
      if (connector === 'coma' && decimalToken.length === 1) decimals *= 10;
    } else {
      const value = numberFromWords([decimalToken]);
      decimals = value;
      if (connector === 'coma' && value !== null && value < 10) decimals = value * 10;
    }
    if (decimals === null || decimals > 99) continue;
    matches.push({
      start: match.index,
      end: match.index + match[0].length,
      cents: euros * 100 + decimals,
    });
  }

  // «dos cervezas 3»: número suelto al final de la frase.
  const bare = text.match(/(\d+(?:\.\d{1,2})?)\s*$/);
  if (bare && bare.index !== undefined) {
    const cents = parseEuroToCents(bare[1] ?? '');
    if (cents !== null) {
      matches.push({ start: bare.index, end: bare.index + bare[0].length, cents });
    }
  }

  // Un mismo precio puede coincidir en dos patrones; nos quedamos con el más largo.
  return matches
    .sort((a, b) => a.start - b.start || b.end - a.end)
    .reduce<PriceMatch[]>((kept, match) => {
      const last = kept.at(-1);
      if (!last || match.start >= last.end) kept.push(match);
      return kept;
    }, []);
}

interface ParsedDescription {
  quantity: number;
  name: string;
}

function parseDescription(chunk: string): ParsedDescription | null {
  const words = chunk.split(' ').filter(Boolean);
  let quantity = 1;
  const leading = quantityFrom(words[0]);
  if (leading !== null && words.length > 1) {
    quantity = leading;
    words.shift();
  }
  while (words.length > 0 && CONNECTORS.has(words[0] ?? '')) words.shift();
  while (words.length > 0 && CONNECTORS.has(words[words.length - 1] ?? '')) words.pop();
  const name = words.join(' ').trim();
  return name ? { quantity, name } : null;
}

function keyName(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .map((word) => (word.length > 3 && word.endsWith('s') ? word.slice(0, -1) : word))
    .join(' ');
}

export type VoiceAliasResolver = (spokenName: string) => string | null;

/** Busca el producto del catálogo cuyo nombre coincide con lo dictado. */
export function matchVoiceProduct(name: string, products: readonly VoiceProduct[], resolveAlias?: VoiceAliasResolver): VoiceProduct | null {
  const target = keyName(name);
  if (!target) return null;
  const exact = products.find((product) => keyName(product.name) === target);
  if (exact) return exact;
  const contains = products.find((product) => {
    const candidate = keyName(product.name);
    return candidate.includes(target) || target.includes(candidate);
  });
  if (contains) return contains;
  const alias = resolveAlias?.(name);
  if (alias) return matchVoiceProduct(alias, products);
  return null;
}

function toDraft(description: ParsedDescription, cents: Cents, products: readonly VoiceProduct[], resolveAlias?: VoiceAliasResolver): VoiceConsumptionDraft {
  const product = matchVoiceProduct(description.name, products, resolveAlias);
  const warnings: string[] = [];
  if (!product) warnings.push('Producto no encontrado en el catálogo: se guardará como texto libre');
  if (cents <= 0) warnings.push('Sin precio: revisa el importe');
  return {
    quantity: description.quantity,
    productName: product?.name ?? description.name,
    productId: product?.id ?? '',
    categoryId: product?.categoryId ?? '',
    unitPriceCents: cents,
    spokenName: description.name,
    warning: warnings.join('. ') || undefined,
  };
}

/**
 * Convierte una frase en español en consumiciones.
 *
 * Admite comas, pausas sin comas, dígitos y números en palabras:
 * «dos cervezas tres euros una botella de agua uno coma cinco euros».
 * El precio se interpreta como **precio unitario**, igual que en el formulario manual.
 * Los trozos sin precio se rellenan con el precio orientativo del catálogo, si existe.
 */
export function parseVoiceConsumptions(text: string, products: readonly VoiceProduct[] = [], resolveAlias?: VoiceAliasResolver): VoiceConsumptionDraft[] {
  const normalized = normalize(text);
  if (!normalized) return [];

  const prices = findPrices(normalized);
  const items: VoiceConsumptionDraft[] = [];
  let cursor = 0;
  let pending: ParsedDescription | null = null;

  for (const price of prices) {
    if (price.start < cursor) continue;
    const description = parseDescription(normalized.slice(cursor, price.start));
    if (description) pending = description;
    if (pending) {
      items.push(toDraft(pending, price.cents, products, resolveAlias));
      pending = null;
    }
    cursor = price.end;
  }

  if (cursor < normalized.length) {
    const description = parseDescription(normalized.slice(cursor));
    if (description) {
      const product = matchVoiceProduct(description.name, products, resolveAlias);
      items.push(toDraft(description, product?.suggestedPriceCents ?? 0, products, resolveAlias));
    }
  }

  return items;
}
