const KEY = 'lacuenta-voice-aliases';
const MAX = 100;

type AliasMap = Record<string, string>; // normalized spoken -> canonical product name

function load(): AliasMap {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as AliasMap) : {};
  } catch {
    return {};
  }
}

function save(map: AliasMap): void {
  try {
    const entries = Object.entries(map).slice(-MAX);
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // sin almacenamiento
  }
}

function norm(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

export function rememberVoiceAlias(spoken: string, productName: string): void {
  const k = norm(spoken);
  const v = productName.trim();
  if (!k || !v || k === norm(v)) return;
  const map = load();
  map[k] = v;
  save(map);
}

export function resolveVoiceAlias(spoken: string): string | null {
  const map = load();
  return map[norm(spoken)] ?? null;
}

export function listVoiceAliases(): Array<{ spoken: string; productName: string }> {
  return Object.entries(load()).map(([spoken, productName]) => ({ spoken, productName }));
}
