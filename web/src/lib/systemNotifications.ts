import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { PushNotifications } from '@capacitor/push-notifications';

const MESSAGES_CHANNEL_ID = 'mobiely_messages';

declare const __MOBIELY_HAS_FIREBASE__: boolean | undefined;

function isFirebasePushConfigured(): boolean {
  try {
    return typeof __MOBIELY_HAS_FIREBASE__ !== 'undefined' && __MOBIELY_HAS_FIREBASE__ === true;
  } catch {
    return false;
  }
}

let initialized = false;
let permissionGranted = false;
let pushRegistered = false;
let cachedFcmToken: string | null = null;
const tokenListeners = new Set<(token: string) => void>();

function hashNotificationId(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  const positive = Math.abs(hash) % 2147483000;
  return positive > 0 ? positive : Math.floor(Date.now() % 2147483000);
}

export async function initSystemNotifications(): Promise<boolean> {
  if (initialized && permissionGranted && (!Capacitor.isNativePlatform() || pushRegistered)) {
    return true;
  }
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

    const firebaseEnabled = isFirebasePushConfigured();

    if (firebaseEnabled) {
      try {
        await PushNotifications.createChannel({
          id: MESSAGES_CHANNEL_ID,
          name: 'Messages',
          description: 'New chat message alerts from Mobiely',
          importance: 5,
          visibility: 1,
          vibration: true,
        });
      } catch {
        // Ignore if channel already exists
      }
    }

    try {
      let localStatus = await LocalNotifications.checkPermissions();
      if (localStatus.display !== 'granted') {
        localStatus = await LocalNotifications.requestPermissions();
      }
      if (!firebaseEnabled) {
        permissionGranted = localStatus.display === 'granted';
        pushRegistered = true;
        return permissionGranted;
      }

      let pushStatus = await PushNotifications.checkPermissions();
      if (pushStatus.receive !== 'granted') {
        pushStatus = await PushNotifications.requestPermissions();
      }
      permissionGranted =
        localStatus.display === 'granted' || pushStatus.receive === 'granted';

      if (pushStatus.receive === 'granted' && !pushRegistered) {
        pushRegistered = true;
        await PushNotifications.addListener('registration', (token) => {
          if (token?.value) {
            cachedFcmToken = token.value;
            for (const cb of tokenListeners) {
              cb(token.value);
            }
          }
        });
        await PushNotifications.register();
      }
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

export function subscribePushToken(onToken: (token: string) => void): () => void {
  tokenListeners.add(onToken);
  if (cachedFcmToken) {
    onToken(cachedFcmToken);
  }
  return () => {
    tokenListeners.delete(onToken);
  };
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
  onTap: (detail: { threadKey?: string; storeId?: string }) => void,
  onForegroundPush?: () => void
): () => void {
  const handleWindowEvent = (e: Event) => {
    const detail = (e as CustomEvent<{ threadKey?: string; storeId?: string }>).detail || {};
    onTap(detail);
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('mobiely:open-chat-thread', handleWindowEvent);
  }

  let localHandle: { remove: () => Promise<void> } | null = null;
  let pushActionHandle: { remove: () => Promise<void> } | null = null;
  let pushRecvHandle: { remove: () => Promise<void> } | null = null;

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
        localHandle = h;
      })
      .catch(() => {});

    if (isFirebasePushConfigured()) {
      PushNotifications.addListener('pushNotificationActionPerformed', (event) => {
        const data = (event?.notification?.data || {}) as {
          threadKey?: string;
          storeId?: string;
        };
        onTap({
          threadKey: data.threadKey || undefined,
          storeId: data.storeId || undefined,
        });
      })
        .then((h) => {
          pushActionHandle = h;
        })
        .catch(() => {});

      if (onForegroundPush) {
        PushNotifications.addListener('pushNotificationReceived', () => {
          onForegroundPush();
        })
          .then((h) => {
            pushRecvHandle = h;
          })
          .catch(() => {});
      }
    }
  }

  return () => {
    if (typeof window !== 'undefined') {
      window.removeEventListener('mobiely:open-chat-thread', handleWindowEvent);
    }
    localHandle?.remove().catch(() => {});
    pushActionHandle?.remove().catch(() => {});
    pushRecvHandle?.remove().catch(() => {});
  };
}
