/** Versión visible de la app, inyectada en el build desde package.json. */
export function appVersion(raw = import.meta.env.VITE_APP_VERSION): string {
  const match = /^\d+\.(\d+)/.exec(raw ?? '');
  return match?.[1] ? `v1.${match[1]}` : 'v1.0';
}
