import type {
  D1Database,
  ExecutionContext,
  ScheduledController,
} from "@cloudflare/workers-types";
import { encryptNotification, vapidHeaders } from "@block65/webcrypto-web-push";
import {
  dayMs,
  devicePattern,
  digest,
  fromBase64url,
  horizonDays,
  maxJobs,
  maxRequestBytes,
  minuteMs,
  tokenPattern,
  type PushJob,
  type PushSubscriptionData,
} from "../src/domain/push-protocol";

export interface Env {
  DB: D1Database;
  APP_ORIGIN: string;
  VAPID_SUBJECT: string;
  VAPID_PUBLIC_KEY: string;
  VAPID_PRIVATE_KEY: string;
  RATE_LIMIT_SECRET: string;
}
interface Device {
  id: string;
  token_hash: string;
  revision: number;
  subscription: string;
  expires_at: number;
}
interface Delivery {
  device_id: string;
  id: string;
  due: number;
  attempts: number;
  kind: "test" | "reminder";
}
const lifespan = 90 * dayMs;
const ttl = 30 * minuteMs;
const maxAttempts = 5;
const pushHosts: Record<string, string> = {
  "web.push.apple.com": "/",
  "fcm.googleapis.com": "/fcm/send/",
  "updates.push.services.mozilla.com": "/wpush/",
  "push.services.mozilla.com": "/wpush/",
};

class Problem extends Error {
  constructor(readonly status: number) {
    super("Push request rejected");
  }
}
const object = (input: unknown): input is Record<string, unknown> =>
  typeof input === "object" && input !== null && !Array.isArray(input);
function fields(value: unknown, keys: string[]): Record<string, unknown> {
  if (
    !object(value) ||
    Object.keys(value).length !== keys.length ||
    !keys.every((key) => Object.hasOwn(value, key))
  )
    throw new Problem(400);
  return value;
}
async function body(request: Request) {
  const maximum = Number(request.headers.get("content-length") ?? 0);
  if (maximum > maxRequestBytes) throw new Problem(413);
  if (
    request.headers.get("content-type")?.split(";")[0] !== "application/json" ||
    !request.body
  )
    throw new Problem(400);
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let count = 0,
    text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      count += value.byteLength;
      if (count > maxRequestBytes) {
        await reader.cancel();
        throw new Problem(413);
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode()) as unknown;
  } catch (error) {
    throw error instanceof Problem ? error : new Problem(400);
  }
}

function endpoint(input: string) {
  const url = new URL(input);
  const prefix = Object.hasOwn(pushHosts, url.hostname)
    ? pushHosts[url.hostname]
    : undefined;
  if (
    url.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password ||
    url.hash ||
    url.search ||
    !prefix ||
    !url.pathname.startsWith(prefix) ||
    url.pathname.length <= prefix.length
  )
    throw new Problem(400);
  return url.href;
}

async function subscription(
  input: unknown,
  now: number,
): Promise<PushSubscriptionData> {
  const value = fields(input, ["endpoint", "expirationTime", "keys"]);
  const keys = fields(value.keys, ["p256dh", "auth"]);
  if (
    typeof value.endpoint !== "string" ||
    value.endpoint.length > 2048 ||
    typeof keys.p256dh !== "string" ||
    !/^[\w-]{87}$/.test(keys.p256dh) ||
    typeof keys.auth !== "string" ||
    !/^[\w-]{22}$/.test(keys.auth) ||
    (value.expirationTime !== null &&
      (typeof value.expirationTime !== "number" ||
        !Number.isSafeInteger(value.expirationTime) ||
        value.expirationTime <= now ||
        value.expirationTime > 8.64e15))
  )
    throw new Problem(400);
  try {
    const url = endpoint(value.endpoint);
    await crypto.subtle.importKey(
      "raw",
      fromBase64url(keys.p256dh),
      { name: "ECDH", namedCurve: "P-256" },
      false,
      [],
    );
    return {
      endpoint: url,
      expirationTime: value.expirationTime,
      keys: { p256dh: keys.p256dh, auth: keys.auth },
    };
  } catch {
    throw new Problem(400);
  }
}

function bearer(request: Request) {
  const value = request.headers
    .get("authorization")
    ?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
  if (!value) throw new Problem(401);
  return value;
}

async function authorize(env: Env, request: Request, id: string, now: number) {
  const hash = await digest(bearer(request));
  const row = await env.DB.prepare(
    "SELECT * FROM devices WHERE id=? AND token_hash=? AND expires_at>?",
  )
    .bind(id, hash, now)
    .first<Device>();
  if (!row) throw new Problem(404);
  return row;
}

async function rate(
  env: Env,
  subject: string,
  now: number,
  window: number,
  limit: number,
) {
  const bucket = subject + ":" + Math.floor(now / window);
  const result = await env.DB.prepare(
    "INSERT INTO rate_windows VALUES (?,1,?) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 WHERE hits<? RETURNING hits",
  )
    .bind(bucket, now + window * 2, limit)
    .first<number>("hits");
  if (result === null) throw new Problem(429);
}

async function registrationBucket(env: Env, request: Request) {
  if (!env.RATE_LIMIT_SECRET || env.RATE_LIMIT_SECRET.length < 32)
    throw new Problem(503);
  const secret = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(env.RATE_LIMIT_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    secret,
    new TextEncoder().encode(
      request.headers.get("CF-Connecting-IP") ?? "local",
    ),
  );
  return (
    "register:" +
    [...new Uint8Array(signature)]
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("")
  );
}

async function register(env: Env, request: Request, id: string, now: number) {
  const hash = await digest(bearer(request));
  await rate(
    env,
    await registrationBucket(env, request),
    now,
    60 * minuteMs,
    16,
  );
  const sub = await subscription(await body(request), now);
  const expires = Math.min(now + lifespan, sub.expirationTime ?? Infinity);
  const result = await env.DB.prepare(
    `INSERT OR IGNORE INTO devices (id, token_hash, endpoint, subscription, expires_at) VALUES (?,?,?,?,?)`,
  )
    .bind(id, hash, sub.endpoint, JSON.stringify(sub), expires)
    .run();
  if (!result.meta.changes) {
    const existing = await env.DB.prepare(
      "SELECT token_hash FROM devices WHERE id=?",
    )
      .bind(id)
      .first<string>("token_hash");
    if (existing !== hash) throw new Problem(409);
    await replaceSubscription(env, id, hash, sub, expires);
  }
  return { ok: true, expires };
}

async function replaceSubscription(
  env: Env,
  id: string,
  hash: string,
  sub: PushSubscriptionData,
  expires: number,
) {
  // The unique endpoint constraint also covers races with a different device.
  const result = await env.DB.prepare(
    `UPDATE OR IGNORE devices SET endpoint=?, subscription=?, expires_at=? WHERE id=? AND token_hash=?`,
  )
    .bind(sub.endpoint, JSON.stringify(sub), expires, id, hash)
    .run();
  if (!result.meta.changes) throw new Problem(409);
}

function schedules(input: unknown, now: number) {
  const { previousRevision, jobs } = fields(input, [
    "previousRevision",
    "jobs",
  ]);
  if (
    typeof previousRevision !== "number" ||
    !Number.isSafeInteger(previousRevision) ||
    previousRevision < 0 ||
    previousRevision > 1_000_000_000 ||
    !Array.isArray(jobs) ||
    jobs.length > maxJobs
  )
    throw new Problem(400);
  const seen = new Set<string>();
  const clean = jobs.map((entry) => {
    const { id, due } = fields(entry, ["id", "due"]);
    if (
      typeof id !== "string" ||
      !tokenPattern.test(id) ||
      seen.has(id) ||
      typeof due !== "number" ||
      !Number.isSafeInteger(due) ||
      due % minuteMs ||
      due < now - 2 * minuteMs ||
      due > now + (horizonDays + 1) * dayMs
    )
      throw new Problem(400);
    seen.add(id);
    return { id, due } satisfies PushJob;
  });
  return { previousRevision, clean };
}

async function updateSchedule(
  env: Env,
  device: Device,
  input: unknown,
  now: number,
) {
  const { previousRevision, clean } = schedules(input, now);
  const revision = previousRevision + 1;
  const payload = JSON.stringify(clean);
  // A random commit marker ties the remaining statements to exactly this CAS winner.
  const writeId = crypto.randomUUID();
  const result = await env.DB.batch([
    env.DB.prepare(
      "UPDATE devices SET revision=?, schedule_write=?, expires_at=MIN(?,COALESCE(json_extract(subscription,'$.expirationTime'),?)) WHERE id=? AND token_hash=? AND revision=? AND expires_at>?",
    ).bind(
      revision,
      writeId,
      now + lifespan,
      now + lifespan,
      device.id,
      device.token_hash,
      previousRevision,
      now,
    ),
    env.DB.prepare(
      `UPDATE jobs SET state='canceled' WHERE device_id=? AND kind='reminder' AND state='waiting'
      AND id NOT IN (SELECT json_extract(value,'$.id') FROM json_each(?))
      AND EXISTS (SELECT 1 FROM devices WHERE id=? AND schedule_write=?)`,
    ).bind(device.id, payload, device.id, writeId),
    env.DB.prepare(
      `INSERT INTO jobs (device_id,id,due,next_at,expires_at)
      SELECT ?,json_extract(value,'$.id'),json_extract(value,'$.due'),json_extract(value,'$.due'),json_extract(value,'$.due')+?
      FROM json_each(?) WHERE EXISTS (SELECT 1 FROM devices WHERE id=? AND schedule_write=?)
      ON CONFLICT(device_id,id) DO UPDATE SET state='waiting' WHERE jobs.state='canceled'`,
    ).bind(device.id, ttl, payload, device.id, writeId),
  ]);
  if (!result[0]?.meta.changes) throw new Problem(409);
  return { revision };
}

class PushDeliveryError extends Error {
  constructor(
    readonly stage:
      | "payload"
      | "network"
      | "timeout"
      | "invalid-request"
      | "connection-reset",
  ) {
    super("Push delivery failed");
  }
}

export async function deliver(env: Env, now = Date.now(), send = sendPush) {
  const lease = crypto.randomUUID();
  const due = await env.DB.prepare(
    `UPDATE jobs SET next_at=?, lease=?, attempts=attempts+1
      WHERE state='waiting' AND next_at<=? AND (device_id,id) IN (
        SELECT device_id,id FROM jobs WHERE state='waiting' AND next_at<=? AND expires_at>?
        ORDER BY next_at LIMIT 12
      ) RETURNING device_id,id,due,attempts,kind`,
  )
    .bind(now + 3 * minuteMs, lease, now, now, now)
    .all<Delivery>();
  await Promise.allSettled(
    due.results.map(async (job) => {
      const row = await env.DB.prepare(
        `SELECT devices.subscription FROM devices JOIN jobs ON jobs.device_id=devices.id
      WHERE devices.id=? AND devices.expires_at>? AND jobs.id=? AND jobs.lease=? AND jobs.state='waiting'`,
      )
        .bind(job.device_id, now, job.id, lease)
        .first<string>("subscription");
      if (!row) return;
      let outcome = 503;
      let diagnostic: string;
      try {
        outcome = await send(
          env,
          JSON.parse(row) as PushSubscriptionData,
          job,
          now,
        );
        diagnostic = String(outcome);
      } catch (error) {
        diagnostic =
          error instanceof PushDeliveryError ? error.stage : "internal";
      }
      if (outcome === 404 || outcome === 410) {
        await env.DB.prepare(
          "DELETE FROM devices WHERE id=? AND subscription=?",
        )
          .bind(job.device_id, row)
          .run();
        return;
      }
      const state =
        outcome >= 200 && outcome < 300
          ? "sent"
          : (outcome === 429 || outcome >= 500) && job.attempts < maxAttempts
            ? "waiting"
            : "dead";
      const next = now + Math.min(2 ** (job.attempts - 1), 10) * minuteMs;
      await env.DB.prepare(
        "UPDATE jobs SET state=CASE WHEN state='canceled' AND ?<>'sent' THEN state ELSE ? END, next_at=?, outcome=?, lease=NULL WHERE device_id=? AND id=? AND lease=?",
      )
        .bind(state, state, next, diagnostic, job.device_id, job.id, lease)
        .run();
    }),
  );
  // Bounded maintenance keeps idle Cron cheap and terminal IDs survive their scheduling window.
  await env.DB.batch([
    env.DB.prepare(
      "DELETE FROM jobs WHERE (device_id,id) IN (SELECT device_id,id FROM jobs WHERE expires_at<=? LIMIT 500)",
    ).bind(now - 2 * dayMs),
    env.DB.prepare(
      "DELETE FROM devices WHERE id IN (SELECT id FROM devices WHERE expires_at<=? LIMIT 100)",
    ).bind(now),
    env.DB.prepare(
      "DELETE FROM rate_windows WHERE bucket IN (SELECT bucket FROM rate_windows WHERE expires_at<=? LIMIT 500)",
    ).bind(now),
  ]);
}

export async function sendPush(
  env: Env,
  sub: PushSubscriptionData,
  job: Delivery,
  now: number,
) {
  const url = endpoint(sub.endpoint);
  const [{ headers: authorization }, body] = await Promise.all([
    vapidHeaders(sub, {
      subject: env.VAPID_SUBJECT,
      publicKey: env.VAPID_PUBLIC_KEY,
      privateKey: env.VAPID_PRIVATE_KEY,
    }),
    encryptNotification(
      sub,
      new TextEncoder().encode(
        JSON.stringify({ id: job.id, test: job.kind === "test" }),
      ),
      { pad: false },
    ),
  ]).catch(() => {
    throw new PushDeliveryError("payload");
  });
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        ...authorization,
        "content-encoding": "aes128gcm",
        "content-type": "application/octet-stream",
        ttl: String(Math.max(0, Math.floor((job.due + ttl - now) / 1000))),
        topic: job.id.slice(0, 32),
        urgency: job.kind === "test" ? "high" : "normal",
      },
      body,
      redirect: "manual",
      signal: controller.signal,
    });
    await response.body?.cancel().catch(() => undefined);
    return response.status;
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    throw new PushDeliveryError(
      controller.signal.aborted
        ? "timeout"
        : /invalid|header|content-length/i.test(message)
          ? "invalid-request"
          : /connection.*(?:reset|lost)|disconnected|stream reset/i.test(
                message,
              )
            ? "connection-reset"
            : "network",
    );
  } finally {
    clearTimeout(timeout);
  }
}

export async function api(request: Request, env: Env, now = Date.now()) {
  const headers = {
    "Access-Control-Allow-Origin": env.APP_ORIGIN,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, content-type",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    Vary: "Origin",
  };
  const json = (value: unknown, status = 200) =>
    Response.json(value, { status, headers });
  if (request.headers.get("origin") !== env.APP_ORIGIN)
    return new Response(null, { status: 403 });
  if (request.method === "OPTIONS")
    return new Response(null, { status: 204, headers });
  if (
    !env.VAPID_PRIVATE_KEY ||
    !env.VAPID_SUBJECT ||
    !env.VAPID_PUBLIC_KEY ||
    !env.RATE_LIMIT_SECRET
  )
    return json({ error: 503 }, 503);
  try {
    const path = new URL(request.url).pathname;
    if (path === "/v1/key" && request.method === "GET")
      return json({ key: env.VAPID_PUBLIC_KEY });
    const [, id, action] =
      /^\/v1\/devices\/([^/]+)\/(register|status|sync|subscription|rotate|revoke|test)$/.exec(
        path,
      ) ?? [];
    if (!id || !devicePattern.test(id)) throw new Problem(404);
    if (request.method === "GET" && action === "status") {
      const device = await authorize(env, request, id, now);
      return json({ revision: device.revision });
    }
    if (request.method !== "POST") throw new Problem(405);
    if (action === "register")
      return json(await register(env, request, id, now));
    const device = await authorize(env, request, id, now);
    if (action === "revoke") {
      await env.DB.prepare("DELETE FROM devices WHERE id=? AND token_hash=?")
        .bind(id, device.token_hash)
        .run();
      return json({ ok: true });
    }
    await rate(env, "write:" + id, now, minuteMs, 40);
    const input = await body(request);
    if (action === "sync")
      return json(await updateSchedule(env, device, input, now));
    if (action === "subscription") {
      const sub = await subscription(input, now);
      await replaceSubscription(
        env,
        id,
        device.token_hash,
        sub,
        Math.min(now + lifespan, sub.expirationTime ?? Infinity),
      );
    } else if (action === "rotate") {
      const { token } = fields(input, ["token"]);
      if (typeof token !== "string" || !tokenPattern.test(token))
        throw new Problem(400);
      const result = await env.DB.prepare(
        "UPDATE devices SET token_hash=? WHERE id=? AND token_hash=?",
      )
        .bind(await digest(token), id, device.token_hash)
        .run();
      if (!result.meta.changes) throw new Problem(409);
    } else if (action === "test") {
      const { id: jobId } = fields(input, ["id"]);
      if (typeof jobId !== "string" || !tokenPattern.test(jobId))
        throw new Problem(400);
      await rate(env, "test:" + id, now, 60 * minuteMs, 8);
      await env.DB.prepare(
        `INSERT OR IGNORE INTO jobs(device_id,id,due,next_at,expires_at,kind)
        SELECT ?,?,?,?,?,'test' WHERE EXISTS(SELECT 1 FROM devices WHERE id=? AND token_hash=?)`,
      )
        .bind(id, jobId, now, now, now + ttl, id, device.token_hash)
        .run();
    } else throw new Problem(405);
    return json({ ok: true });
  } catch (error) {
    const status = error instanceof Problem ? error.status : 503;
    return json({ error: status }, status);
  }
}

export default {
  fetch(request: Request, env: Env) {
    return api(request, env);
  },
  scheduled(event: ScheduledController, env: Env, context: ExecutionContext) {
    context.waitUntil(deliver(env, Math.max(Date.now(), event.scheduledTime)));
  },
};
