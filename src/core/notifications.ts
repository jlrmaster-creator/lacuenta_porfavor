const PREF_KEY = 'lacuenta-notifications-enabled';

export function notificationsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getNotificationsEnabled(): boolean {
  try {
    return localStorage.getItem(PREF_KEY) === '1';
  } catch {
    return false;
  }
}

export function setNotificationsEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(PREF_KEY, enabled ? '1' : '0');
  } catch {
    // ignorar
  }
}

export async function ensureNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (!notificationsSupported()) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  const result = await Notification.requestPermission();
  return result;
}

export function notifyLocal(title: string, body: string, tag?: string): void {
  if (!notificationsSupported()) return;
  if (Notification.permission !== 'granted') return;
  if (!getNotificationsEnabled()) return;
  try {
    // En móvil/PWA puede fallar el constructor; usar service worker si existe.
    if (navigator.serviceWorker?.controller) {
      void navigator.serviceWorker.ready.then((reg) => {
        void reg.showNotification(title, { body, tag, icon: '/lacuenta_porfavor/icons/icon-192.png' });
      });
      return;
    }
    new Notification(title, { body, tag, icon: '/lacuenta_porfavor/icons/icon-192.png' });
  } catch {
    // notificación no disponible
  }
}
