import Dexie, { type EntityTable } from "dexie";
import { database } from "./storage";
import { productionPush } from "./push-deployment";
import {
  base64url,
  digest,
  fromBase64url,
  tokenPattern,
  dayMs,
  type PushSubscriptionData,
} from "./push-protocol";
import { compileReminders, type LocalReminder } from "./push-planner";
import {
  defaultPush,
  validPush,
  type PushPreferences,
} from "./push-preferences";

interface Device {
  key: "device";
  id: string;
  token: string;
  pendingToken: string | null;
  routeSalt: string;
  enabled: boolean;
  pendingRegistration: boolean;
  subscriptionHash: string | null;
  fingerprint: string | null;
  lastSynced: number | null;
}
interface Route {
  id: string;
  route: string;
  title?: string | undefined;
  expires: number;
}
class PrivatePushDatabase extends Dexie {
  declare device: EntityTable<Device, "key">;
  declare routes: EntityTable<Route, "id">;
  constructor() {
    super("yawmi-push-private");
    this.version(1).stores({ device: "key", routes: "id, expires" });
  }
}
const local = new PrivatePushDatabase();
export class PushError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export const pushApi =
  (import.meta.env.VITE_PUSH_API as string | undefined) ??
  (globalThis.location?.origin === productionPush.appOrigin
    ? productionPush.apiOrigin
    : undefined);
const token = () => base64url(crypto.getRandomValues(new Uint8Array(32)));
let chain = Promise.resolve<unknown>(undefined);
function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const result = chain
    .catch(() => undefined)
    .then(
      async () =>
        await (navigator.locks
          ? navigator.locks.request("yawmi-push", fn)
          : fn()),
    );
  chain = result;
  return result;
}

export function pushSupport() {
  if (!pushApi) return "unconfigured";
  if (!isSecureContext || !("serviceWorker" in navigator)) return "unsupported";
  const apple =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const ios = navigator as Navigator & { standalone?: boolean };
  if (
    apple &&
    !ios.standalone &&
    !matchMedia("(display-mode: standalone)").matches
  )
    return "install";
  return "PushManager" in window && "Notification" in window
    ? "available"
    : "unsupported";
}
export const currentDevice = () => local.device.get("device");
export async function getPushPreferences() {
  return (await database.notificationPreferences.get("push")) ?? defaultPush;
}
export async function savePushPreferences(prefs: PushPreferences) {
  if (!validPush(prefs))
    throw new PushError(400, "راجع أوقات التذكير وساعات الهدوء.");
  await database.notificationPreferences.put(prefs);
}

async function request<T>(
  path: string,
  method: "GET" | "POST",
  secret?: string,
  value?: unknown,
) {
  if (!pushApi)
    throw new PushError(503, "خدمة الإشعارات غير مهيّأة لهذا الإصدار.");
  let response: Response;
  try {
    response = await fetch(new URL(path, pushApi), {
      method,
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
      headers: {
        ...(secret ? { Authorization: `Bearer ${secret}` } : {}),
        ...(value !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      ...(value !== undefined ? { body: JSON.stringify(value) } : {}),
    });
  } catch {
    throw new PushError(
      0,
      "تعذّر الاتصال بخدمة الإشعارات. جرّب عند توفر الإنترنت.",
    );
  }
  if (!response.ok)
    throw new PushError(
      response.status,
      response.status === 429
        ? "بلغت حدّ الطلبات. جرّب لاحقًا."
        : "تعذّر تنفيذ الطلب لدى خدمة الإشعارات.",
    );
  return (await response.json()) as T;
}
function deviceRequest<T>(device: Device, action: string, value?: unknown) {
  return request<T>(
    `/v1/devices/${device.id}/${action}`,
    action === "status" ? "GET" : "POST",
    device.token,
    value,
  );
}
async function manager() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const registration = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () =>
            reject(
              new PushError(
                503,
                "افتح نسخة الإنتاج وانتظر حتى يصبح التطبيق جاهزًا.",
              ),
            ),
          8000,
        );
      }),
    ]);
    return registration.pushManager;
  } finally {
    clearTimeout(timer);
  }
}
function asSubscription(value: PushSubscription): PushSubscriptionData {
  const serialized = value.toJSON();
  const { p256dh, auth } = serialized.keys ?? {};
  if (!p256dh || !auth)
    throw new PushError(400, "تعذّر قراءة مفاتيح اشتراك المتصفح.");
  return {
    endpoint: value.endpoint,
    expirationTime: value.expirationTime,
    keys: { p256dh, auth },
  };
}
const missing = (error: unknown) =>
  error instanceof PushError && error.status === 404;

async function finishRotation(device: Device) {
  if (!device.pendingToken) return device;
  const replacement = { ...device, token: device.pendingToken };
  // Try the proposed capability first in case the previous response was lost.
  try {
    await deviceRequest(replacement, "status");
  } catch (error) {
    if (!missing(error)) throw error;
    await deviceRequest(device, "rotate", { token: device.pendingToken });
  }
  const result = { ...replacement, pendingToken: null };
  await local.device.put(result);
  return result;
}

export async function enablePush() {
  if (pushSupport() !== "available")
    throw new PushError(400, "الإشعارات غير متاحة في وضع التشغيل الحالي.");
  // Keep the permission request within the user's original click.
  const permission =
    Notification.permission === "default"
      ? await Notification.requestPermission()
      : Notification.permission;
  if (permission !== "granted")
    throw new PushError(403, "اسمح بالإشعارات من إعدادات المتصفح أو الجهاز.");
  return exclusive(async () => {
    const existing = await currentDevice();
    if (existing && !existing.enabled) await revoke(existing);
    let device = await currentDevice();
    const push = await manager();
    const { key } = await request<{ key: string }>("/v1/key", "GET");
    const vapid = fromBase64url(key);
    if (vapid.length !== 65 || vapid[0] !== 4)
      throw new PushError(503, "مفتاح الإشعارات غير صالح.");
    let sub = await push.getSubscription();
    const oldKey = sub?.options.applicationServerKey;
    if (
      sub &&
      (!device || (oldKey && base64url(new Uint8Array(oldKey)) !== key))
    ) {
      await sub.unsubscribe();
      sub = null;
    }
    sub ??= await push.subscribe({
      userVisibleOnly: true,
      applicationServerKey: new Uint8Array(vapid),
    });
    const subscription = asSubscription(sub);
    device ??= {
      key: "device",
      id: crypto.randomUUID(),
      token: token(),
      pendingToken: null,
      routeSalt: token(),
      enabled: true,
      pendingRegistration: true,
      subscriptionHash: null,
      fingerprint: null,
      lastSynced: null,
    };
    await local.device.put(device);
    try {
      device = await finishRotation(device);
    } catch (error) {
      if (!missing(error)) throw error;
      // Expired registrations may be reopened with the existing capability.
      device = { ...device, pendingToken: null };
    }
    await deviceRequest(device, "register", subscription);
    await local.device.put({
      ...device,
      enabled: true,
      pendingRegistration: false,
      subscriptionHash: await digest(JSON.stringify(subscription)),
      fingerprint: null,
      lastSynced: null,
    });
  });
}

async function revoke(device: Device) {
  const credentials = device.pendingToken
    ? [device.pendingToken, device.token]
    : [device.token];
  for (const secret of credentials) {
    try {
      await request(`/v1/devices/${device.id}/revoke`, "POST", secret);
      break;
    } catch (error) {
      if (!missing(error)) throw error;
    }
  }
  await local.device.delete("device");
  await local.routes.clear();
}

export async function disablePush() {
  return exclusive(async () => {
    const device = await currentDevice();
    if (!device) return;
    const stopped = { ...device, enabled: false };
    await local.device.put(stopped);
    if (pushApi) {
      try {
        const sub = await (await manager()).getSubscription();
        await sub?.unsubscribe();
      } catch {
        /* still perform server revocation */
      }
      await revoke(stopped);
    }
  });
}

export async function retryRevocation() {
  if (!pushApi || !navigator.onLine) return;
  await exclusive(async () => {
    const device = await currentDevice();
    if (device && !device.enabled) await revoke(device);
  });
}

export async function rotatePushCredential() {
  return exclusive(async () => {
    const device = await currentDevice();
    if (!device?.enabled || device.pendingRegistration)
      throw new PushError(400, "فعّل الإشعارات أولًا.");
    const next = { ...device, pendingToken: device.pendingToken ?? token() };
    await local.device.put(next);
    await finishRotation(next);
  });
}

export async function syncPush(items: LocalReminder[]) {
  if (!pushApi || !navigator.onLine) return;
  return exclusive(async () => {
    let device = await currentDevice();
    if (!device || (device.pendingRegistration && device.enabled)) return;
    if (!device.enabled) {
      await revoke(device);
      return;
    }
    if (!("Notification" in window) || Notification.permission !== "granted") {
      await local.device.put({ ...device, enabled: false });
      await revoke(device);
      return;
    }
    const sub = await (await manager()).getSubscription();
    if (!sub) {
      await local.device.put({ ...device, enabled: false });
      await revoke(device);
      return;
    }
    const subscription = asSubscription(sub);
    const subscriptionHash = await digest(JSON.stringify(subscription));
    try {
      device = await finishRotation(device);
    } catch (error) {
      if (!missing(error)) throw error;
      device = { ...device, pendingToken: null, fingerprint: null };
    }
    const now = Date.now();
    const planned = await compileReminders(
      items.filter((item) => item.due >= now - 60_000),
      device.routeSalt,
    );
    await local.transaction("rw", local.routes, async () => {
      await local.routes.where("expires").below(now).delete();
      await local.routes.bulkPut(
        planned.map(({ id, route, title, due }) => ({
          id,
          route,
          title,
          expires: due + 2 * dayMs,
        })),
      );
    });
    const objects = planned.map(({ id, due }) => ({ id, due }));
    const fingerprint = await digest(JSON.stringify(objects));
    if (
      device.fingerprint === fingerprint &&
      device.subscriptionHash === subscriptionHash &&
      device.lastSynced !== null &&
      now - device.lastSynced < dayMs
    )
      return;
    let revision: number;
    try {
      ({ revision } = await deviceRequest<{ revision: number }>(
        device,
        "status",
      ));
      if (
        device.subscriptionHash !== subscriptionHash ||
        !device.lastSynced ||
        now - device.lastSynced > 7 * dayMs
      )
        await deviceRequest(device, "subscription", subscription);
    } catch (error) {
      if (!missing(error)) throw error;
      await deviceRequest(device, "register", subscription);
      ({ revision } = await deviceRequest<{ revision: number }>(
        device,
        "status",
      ));
    }
    await deviceRequest(device, "sync", {
      previousRevision: revision,
      jobs: objects,
    });
    await local.device.put({
      ...device,
      subscriptionHash,
      fingerprint,
      lastSynced: now,
    });
  });
}

export async function testPush() {
  return exclusive(async () => {
    const device = await currentDevice();
    if (!device?.enabled || device.pendingRegistration)
      throw new PushError(400, "فعّل الإشعارات أولًا.");
    const id = token();
    await local.routes.put({
      id,
      route: "#settings",
      expires: Date.now() + dayMs,
    });
    await deviceRequest(await finishRotation(device), "test", { id });
  });
}

export async function notificationRoute(id: string) {
  if (!tokenPattern.test(id)) return "#today";
  const hit = await local.routes.get(id);
  return hit &&
    hit.expires > Date.now() &&
    /^#(?:today|worship|tasks|reports|settings)(?:\/[A-Za-z0-9:_-]+)*$/.test(
      hit.route,
    )
    ? hit.route
    : "#today";
}
