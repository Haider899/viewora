import webpush from 'web-push';
import prisma from '../lib/prisma.js';

const VAPID_KEYS_SETTING = 'WEB_PUSH_VAPID_KEYS';
const PUSH_SUBS_SETTING = 'WEB_PUSH_SUBSCRIPTIONS';

export interface StoredPushSubscription {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  isInstalledApp?: boolean;
  userAgent?: string;
  updatedAt: string;
}

type PushSubscriptionsMap = Record<string, StoredPushSubscription[]>;

let cachedVapidKeys: { publicKey: string; privateKey: string } | null = null;

export class PushService {
  static async ensureVapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
    if (cachedVapidKeys) return cachedVapidKeys;

    const existing = await prisma.systemSetting.findUnique({
      where: { key: VAPID_KEYS_SETTING },
    });

    if (existing?.value) {
      try {
        const parsed = JSON.parse(existing.value);
        if (parsed?.publicKey && parsed?.privateKey) {
          cachedVapidKeys = parsed;
          webpush.setVapidDetails('mailto:support@u-ads.com', parsed.publicKey, parsed.privateKey);
          return parsed;
        }
      } catch {}
    }

    const generated = webpush.generateVAPIDKeys();
    cachedVapidKeys = generated;
    webpush.setVapidDetails('mailto:support@u-ads.com', generated.publicKey, generated.privateKey);

    await prisma.systemSetting.upsert({
      where: { key: VAPID_KEYS_SETTING },
      update: { value: JSON.stringify(generated), updatedAt: new Date() },
      create: {
        key: VAPID_KEYS_SETTING,
        value: JSON.stringify(generated),
        description: 'Auto-generated VAPID keypair for W3C Web Push notifications to installed PWA users',
      },
    });

    return generated;
  }

  static async getPublicKey(): Promise<string> {
    const keys = await this.ensureVapidKeys();
    return keys.publicKey;
  }

  private static async getAllSubscriptionsMap(): Promise<PushSubscriptionsMap> {
    const row = await prisma.systemSetting.findUnique({ where: { key: PUSH_SUBS_SETTING } });
    if (!row?.value) return {};
    try {
      const parsed = JSON.parse(row.value);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  private static async saveAllSubscriptionsMap(map: PushSubscriptionsMap): Promise<void> {
    await prisma.systemSetting.upsert({
      where: { key: PUSH_SUBS_SETTING },
      update: { value: JSON.stringify(map), updatedAt: new Date() },
      create: {
        key: PUSH_SUBS_SETTING,
        value: JSON.stringify(map),
        description: 'Per-user Web Push subscriptions for installed PWA home-screen users',
      },
    });
  }

  static async subscribe(
    userId: string,
    subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
    isInstalledApp = true,
    userAgent = ''
  ) {
    if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
      throw { statusCode: 400, code: 'INVALID_PUSH_SUB', message: 'Invalid Web Push subscription payload.' };
    }

    const map = await this.getAllSubscriptionsMap();
    const list = Array.isArray(map[userId]) ? map[userId] : [];
    const filtered = list.filter((s) => s.endpoint !== subscription.endpoint);
    filtered.push({
      endpoint: subscription.endpoint,
      keys: {
        p256dh: subscription.keys.p256dh,
        auth: subscription.keys.auth,
      },
      isInstalledApp: Boolean(isInstalledApp),
      userAgent: String(userAgent || '').slice(0, 180),
      updatedAt: new Date().toISOString(),
    });
    // Cap at 5 recent devices per user
    map[userId] = filtered.slice(-5);
    await this.saveAllSubscriptionsMap(map);
    return { subscribed: true, count: map[userId].length };
  }

  static async unsubscribe(userId: string, endpoint?: string) {
    const map = await this.getAllSubscriptionsMap();
    if (!map[userId]) return { unsubscribed: true };
    if (endpoint) {
      map[userId] = map[userId].filter((s) => s.endpoint !== endpoint);
      if (map[userId].length === 0) delete map[userId];
    } else {
      delete map[userId];
    }
    await this.saveAllSubscriptionsMap(map);
    return { unsubscribed: true };
  }

  /**
   * Item #10: Send a Web Push notification outside the app (even when closed) to users who installed the PWA shortcut.
   * Never throws or blocks Admin messaging if a device is unreachable or unsubscribed.
   */
  static async sendAdminMessagePush(
    recipientId: string,
    payload: { title: string; body: string; dmId: string }
  ): Promise<{ sent: number; removed: number }> {
    try {
      await this.ensureVapidKeys();
      const map = await this.getAllSubscriptionsMap();
      const subs = Array.isArray(map[recipientId]) ? map[recipientId] : [];
      if (subs.length === 0) return { sent: 0, removed: 0 };

      const messageJson = JSON.stringify({
        title: payload.title || 'Message from U-Ads Admin',
        body: payload.body.slice(0, 180),
        dmId: payload.dmId,
        url: `/?fromPush=1&dmId=${encodeURIComponent(payload.dmId)}`,
      });

      const expiredEndpoints = new Set<string>();
      let sent = 0;

      await Promise.all(
        subs.map(async (sub) => {
          try {
            await webpush.sendNotification(
              {
                endpoint: sub.endpoint,
                keys: sub.keys,
              },
              messageJson,
              { TTL: 86400, urgency: 'high' }
            );
            sent += 1;
          } catch (err: any) {
            const status = err?.statusCode;
            if (status === 404 || status === 410) {
              expiredEndpoints.add(sub.endpoint);
            }
          }
        })
      );

      if (expiredEndpoints.size > 0) {
        map[recipientId] = subs.filter((s) => !expiredEndpoints.has(s.endpoint));
        if (map[recipientId].length === 0) delete map[recipientId];
        await this.saveAllSubscriptionsMap(map).catch(() => {});
      }

      return { sent, removed: expiredEndpoints.size };
    } catch {
      return { sent: 0, removed: 0 };
    }
  }
}
