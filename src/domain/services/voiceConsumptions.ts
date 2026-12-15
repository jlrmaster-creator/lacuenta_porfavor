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
  'a', 'por', 'y', 'e', 'con', 'coma', 'euro', 'euros',
]);

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/€/g, ' euros ')
    .replace(/(\d),(\d)/g, '$1.$2') // la coma decimal no separa consumiciones
    .replace(/[;|]/g, ',')
    .replace(/\s+/g, ' ')
    .trim();
}

function numberFromWords(words: string[]): number | null {
  let units = 0;
  let tens = 0;
  let found = false;
  for (const word of words) {
    if (word === 'y') continue;
    const value = NUMBER_WORDS[word];
    if (value === undefined) continue;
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
  if (/^\d+$/.test(token)) {
    const value = Number(token);
    return value >= 1 && value <= 99 ? value : null;
  }
  const value = NUMBER_WORDS[token];
  return value !== undefined && value >= 1 && value <= 99 ? value : null;
}

interface ExtractedPrice {
  cents: Cents;
  rest: string;
}

function without(chunk: string, start: number, length: number): string {
  return `${chunk.slice(0, start)} ${chunk.slice(start + length)}`.replace(/\s+/g, ' ').trim();
}

/** Extrae el precio de un trozo de frase y devuelve el texto que queda. */
function extractPrice(chunk: string): ExtractedPrice | null {
  // "3 euros", "1,5 euros", "3 €"
  const anchored = Array.from(chunk.matchAll(/(\d+(?:[.,]\d{1,2})?)\s*euros?\b/g));
  const last = anchored.at(-1);
  if (last) {
    const cents = parseEuroToCents(last[1] ?? '');
    if (cents !== null) {
      return { cents, rest: without(chunk, last.index ?? 0, last[0].length) };
    }
  }

  // "un euro con cincuenta", "uno coma cinco"
  const spoken = chunk.match(/\b([a-z]+)(?:\s+euro)?\s+(?:con|coma)\s+([a-z0-9]+)\b/);
  if (spoken) {
    const euros = numberFromWords([spoken[1] ?? '']);
    const decimalToken = spoken[2] ?? '';
    const decimals = /^\d+$/.test(decimalToken) ? Number(decimalToken) : numberFromWords([decimalToken]);
    if (euros !== null && decimals !== null && decimals >= 0 && decimals <= 99) {
      return {
        cents: euros * 100 + decimals,
        rest: without(chunk, spoken.index ?? 0, spoken[0].length),
      };
    }
  }

  // "3 euros" sin la palabra euros, o "dos cervezas 3"
  const bare = chunk.match(/(\d+(?:[.,]\d{1,2})?)\s*$/);
  if (bare) {
    const cents = parseEuroToCents(bare[1] ?? '');
    if (cents !== null) {
      return { cents, rest: without(chunk, bare.index ?? 0, bare[0].length) };
    }
  }

  // Un trozo formado solo por números en palabras: "tres", "veintiuno".
  const words = chunk.split(' ').filter(Boolean);
  if (words.length > 0 && words.every((word) => NUMBER_WORDS[word] !== undefined || CONNECTORS.has(word))) {
    const value = numberFromWords(words);
    if (value !== null && value > 0) return { cents: value * 100, rest: '' };
  }

  return null;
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

/** Busca el producto del catálogo cuyo nombre coincide con lo dictado. */
export function matchVoiceProduct(name: string, products: readonly VoiceProduct[]): VoiceProduct | null {
  const target = keyName(name);
  if (!target) return null;
  const exact = products.find((product) => keyName(product.name) === target);
  if (exact) return exact;
  return (
    products.find((product) => {
      const candidate = keyName(product.name);
      return candidate.includes(target) || target.includes(candidate);
    }) ?? null
  );
}

function toDraft(description: ParsedDescription, cents: Cents, products: readonly VoiceProduct[]): VoiceConsumptionDraft {
  const product = matchVoiceProduct(description.name, products);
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
 * Formato admitido: «dos cervezas, 3 euros, una botella de agua, 1,5 euros».
 * El precio se interpreta como **precio unitario**, igual que en el formulario manual.
 * Los trozos sin precio se rellenan con el precio orientativo del catálogo, si existe.
 */
export function parseVoiceConsumptions(text: string, products: readonly VoiceProduct[] = []): VoiceConsumptionDraft[] {
  const normalized = normalize(text);
  if (!normalized) return [];

  const items: VoiceConsumptionDraft[] = [];
  let pending: ParsedDescription | null = null;

  for (const chunk of normalized.split(',').map((part) => part.trim()).filter(Boolean)) {
    const price = extractPrice(chunk);
    const description = parseDescription(price ? price.rest : chunk);
    if (description) pending = description;
    if (price && pending) {
      items.push(toDraft(pending, price.cents, products));
      pending = null;
    }
  }

  if (pending) {
    const product = matchVoiceProduct(pending.name, products);
    items.push(toDraft(pending, product?.suggestedPriceCents ?? 0, products));
  }

  return items;
}
