import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

const MESSAGES_CHANNEL_ID = 'mobiely_messages';

let initialized = false;
let permissionGranted = false;

function hashNotificationId(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  const positive = Math.abs(hash) % 2147483000;
  return positive > 0 ? positive : Math.floor(Date.now() % 2147483000);
}

export async function initSystemNotifications(): Promise<boolean> {
  if (initialized && permissionGranted) return true;
  initialized = true;

  if (Capacitor.isNativePlatform()) {
    try {
      await LocalNotifications.createChannel({
        id: MESSAGES_CHANNEL_ID,
        name: 'Messages',
        description: 'New chat message alerts from Mobiely',
        importance: 5,
        visibility: 1,
        vibration: true,
      });
    } catch {
      // Ignore if channel already exists or unsupported
    }

    try {
      let status = await LocalNotifications.checkPermissions();
      if (status.display !== 'granted') {
        status = await LocalNotifications.requestPermissions();
      }
      permissionGranted = status.display === 'granted';
      return permissionGranted;
    } catch {
      return false;
    }
  }

  if (typeof window !== 'undefined' && 'Notification' in window) {
    try {
      if (window.Notification.permission === 'granted') {
        permissionGranted = true;
        return true;
      }
      if (window.Notification.permission === 'default') {
        const res = await window.Notification.requestPermission();
        permissionGranted = res === 'granted';
        return permissionGranted;
      }
    } catch {
      return false;
    }
  }

  return false;
}

export async function showSystemMessageNotification(opts: {
  id: string;
  title: string;
  body: string;
  threadKey?: string;
  storeId?: string;
}): Promise<void> {
  const title = opts.title || 'Mobiely';
  const body = opts.body || '';

  if (Capacitor.isNativePlatform()) {
    try {
      if (!permissionGranted) {
        const ok = await initSystemNotifications();
        if (!ok) return;
      }
      const numericId = hashNotificationId(opts.id);
      await LocalNotifications.schedule({
        notifications: [
          {
            id: numericId,
            title,
            body,
            channelId: MESSAGES_CHANNEL_ID,
            smallIcon: 'ic_stat_mobiely',
            iconColor: '#0E7490',
            autoCancel: true,
            extra: {
              threadKey: opts.threadKey || '',
              storeId: opts.storeId || '',
            },
          },
        ],
      });
    } catch {
      // Best-effort OS notification
    }
    return;
  }

  if (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    window.Notification.permission === 'granted'
  ) {
    try {
      const notif = new window.Notification(title, {
        body,
        tag: opts.threadKey || opts.id,
      });
      notif.onclick = () => {
        window.focus();
        window.dispatchEvent(
          new CustomEvent('mobiely:open-chat-thread', {
            detail: { threadKey: opts.threadKey, storeId: opts.storeId },
          })
        );
        notif.close();
      };
    } catch {
      // Best-effort browser notification
    }
  }
}

export function listenSystemNotificationTaps(
  onTap: (detail: { threadKey?: string; storeId?: string }) => void
): () => void {
  const handleWindowEvent = (e: Event) => {
    const detail = (e as CustomEvent<{ threadKey?: string; storeId?: string }>).detail || {};
    onTap(detail);
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('mobiely:open-chat-thread', handleWindowEvent);
  }

  let nativeHandle: { remove: () => Promise<void> } | null = null;
  if (Capacitor.isNativePlatform()) {
    LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
      const extra = (event?.notification?.extra || {}) as {
        threadKey?: string;
        storeId?: string;
      };
      onTap({
        threadKey: extra.threadKey || undefined,
        storeId: extra.storeId || undefined,
      });
    })
      .then((h) => {
        nativeHandle = h;
      })
      .catch(() => {});
  }

  return () => {
    if (typeof window !== 'undefined') {
      window.removeEventListener('mobiely:open-chat-thread', handleWindowEvent);
    }
    nativeHandle?.remove().catch(() => {});
  };
}
