const CODE_RE = /^[A-Z0-9]{6,10}$/;

/** URL compartible que abre la app y precarga el código de invitación. */
export function buildInviteUrl(code: string): string {
  const url = new URL(import.meta.env.BASE_URL || '/', window.location.origin);
  // HashRouter: la ruta va en el hash.
  url.hash = `/groups?code=${encodeURIComponent(code)}`;
  return url.toString();
}

/** Extrae un código de invitación de un QR (URL de la app o código plano). */
export function parseInviteCode(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;

  // URL con ?code=...
  try {
    const url = new URL(text);
    const fromQuery = url.searchParams.get('code');
    if (fromQuery && CODE_RE.test(fromQuery.toUpperCase())) return fromQuery.toUpperCase();

    // HashRouter: #/groups?code=...
    const hash = url.hash.startsWith('#') ? url.hash.slice(1) : url.hash;
    const qIndex = hash.indexOf('?');
    if (qIndex >= 0) {
      const params = new URLSearchParams(hash.slice(qIndex + 1));
      const fromHash = params.get('code');
      if (fromHash && CODE_RE.test(fromHash.toUpperCase())) return fromHash.toUpperCase();
    }
  } catch {
    // No es una URL, seguimos.
  }

  const upper = text.toUpperCase();
  return CODE_RE.test(upper) ? upper : null;
}
