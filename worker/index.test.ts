import { createECDH, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, deliver, sendPush, type Env } from "./index";
import {
  digest,
  minuteMs,
  type PushSubscriptionData,
} from "../src/domain/push-protocol";

function fixture() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys=ON");
  db.exec(
    readFileSync(
      new URL("./migrations/0001_push.sql", import.meta.url),
      "utf8",
    ),
  );
  db.exec(
    readFileSync(
      new URL("./migrations/0002_push_outcomes.sql", import.meta.url),
      "utf8",
    ),
  );
  function prepare(sql: string) {
    const statement = db.prepare(sql);
    const run = (...args: SQLInputValue[]) => ({
      meta: { changes: Number(statement.run(...args).changes) },
    });
    return {
      bind: (...args: SQLInputValue[]) =>
        ({
          run,
          execute: () => run(...args),
          all: async () => ({ results: statement.all(...args) }),
          first: async (field?: string) => {
            const row = statement.get(...args);
            return row ? (field ? row[field] : row) : null;
          },
        }) as const,
    };
  }
  const binding = {
    prepare: (sql: string) => ({
      bind: (...args: SQLInputValue[]) => {
        const prepared = prepare(sql).bind(...args);
        return { ...prepared, run: async () => prepared.execute() };
      },
    }),
    batch: async (
      statements: { execute: () => { meta: { changes: number } } }[],
    ) => {
      db.exec("BEGIN");
      try {
        const result = statements.map((item) => item.execute());
        db.exec("COMMIT");
        return result;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
  const pair = createECDH("prime256v1");
  pair.generateKeys();
  const privateKey = pair.getPrivateKey();
  const env: Env = {
    DB: binding as unknown as Env["DB"],
    APP_ORIGIN: "https://yawmi.example",
    VAPID_SUBJECT: "mailto:test@example.com",
    VAPID_PUBLIC_KEY: pair.getPublicKey().toString("base64url"),
    VAPID_PRIVATE_KEY: Buffer.concat([
      Buffer.alloc(32 - privateKey.length),
      privateKey,
    ]).toString("base64url"),
    RATE_LIMIT_SECRET: randomBytes(32).toString("base64url"),
  };
  return { db, env };
}
const now = Math.floor(Date.UTC(2026, 11, 8, 16) / minuteMs) * minuteMs;
let local: ReturnType<typeof fixture>;
let id: string, token: string, sub: PushSubscriptionData;
beforeEach(() => {
  local = fixture();
  id = randomUUID();
  token = randomBytes(32).toString("base64url");
  const key = createECDH("prime256v1");
  key.generateKeys();
  sub = {
    endpoint: "https://web.push.apple.com/test-subscription",
    expirationTime: null,
    keys: {
      p256dh: key.getPublicKey().toString("base64url"),
      auth: randomBytes(16).toString("base64url"),
    },
  };
});
afterEach(() => {
  vi.unstubAllGlobals();
  local.db.close();
});

async function call(
  action: string,
  data?: unknown,
  credential = token,
  origin = local.env.APP_ORIGIN,
  target = id,
) {
  return api(
    new Request(`https://api.example/v1/devices/${target}/${action}`, {
      method: action === "status" ? "GET" : "POST",
      headers: {
        origin,
        authorization: `Bearer ${credential}`,
        "content-type": "application/json",
      },
      ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    }),
    local.env,
    now,
  );
}

describe("local Worker and real SQLite schedule", () => {
  it("validates origins and registered endpoints, hashes credentials, and supports atomic rotation", async () => {
    expect(
      (await call("register", sub, token, "https://other.example")).status,
    ).toBe(403);
    expect(
      (
        await call("register", {
          ...sub,
          endpoint: "https://service.example/private",
        })
      ).status,
    ).toBe(400);
    expect((await call("register", sub)).status).toBe(200);
    expect((await call("register", sub)).status).toBe(200);
    expect(
      local.db.prepare("SELECT token_hash FROM devices").get()?.token_hash,
    ).toBe(await digest(token));
    const next = randomBytes(32).toString("base64url");
    expect((await call("rotate", { token: next }, next)).status).toBe(404);
    expect((await call("rotate", { token: next })).status).toBe(200);
    expect((await call("status")).status).toBe(404);
    expect((await call("status", undefined, next)).status).toBe(200);
    expect(
      (await call("register", sub, next, local.env.APP_ORIGIN, randomUUID()))
        .status,
    ).toBe(409);
  });

  it("rejects duplicate jobs and stale revisions and claims a due reminder only once", async () => {
    await call("register", sub);
    const key = await digest("job:1");
    const job = { id: key, due: now + minuteMs };
    expect(
      (await call("sync", { previousRevision: 0, jobs: [job, job] })).status,
    ).toBe(400);
    expect(
      (await call("sync", { previousRevision: 0, jobs: [job] })).status,
    ).toBe(200);
    expect((await call("sync", { previousRevision: 0, jobs: [] })).status).toBe(
      409,
    );
    const send = vi.fn(async () => 201);
    await Promise.all([
      deliver(local.env, job.due, send),
      deliver(local.env, job.due, send),
    ]);
    expect(send).toHaveBeenCalledTimes(1);
    expect(local.db.prepare("SELECT state FROM jobs").get()?.state).toBe(
      "sent",
    );
    expect(
      (await call("sync", { previousRevision: 1, jobs: [job] })).status,
    ).toBe(200);
    await deliver(local.env, job.due + minuteMs, send);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("cancels changed plans, retries transient failures, and deletes expired subscriptions", async () => {
    await call("register", sub);
    const due = now + minuteMs;
    const job = { id: await digest("job:2"), due };
    expect(
      (await call("sync", { previousRevision: 0, jobs: [job] })).status,
    ).toBe(200);
    expect((await call("sync", { previousRevision: 1, jobs: [] })).status).toBe(
      200,
    );
    const send = vi.fn().mockResolvedValueOnce(503).mockResolvedValueOnce(410);
    await deliver(local.env, due, send);
    expect(send).not.toHaveBeenCalled();
    expect(
      (await call("sync", { previousRevision: 2, jobs: [job] })).status,
    ).toBe(200);
    await deliver(local.env, due, send);
    expect(send).toHaveBeenCalledTimes(1);
    expect(
      local.db.prepare("SELECT state,attempts,outcome FROM jobs").get(),
    ).toMatchObject({ state: "waiting", attempts: 1, outcome: "503" });
    await deliver(local.env, due + minuteMs, send);
    expect(send).toHaveBeenCalledTimes(2);
    expect(
      local.db.prepare("SELECT COUNT(*) AS total FROM devices").get()?.total,
    ).toBe(0);
    expect(
      local.db.prepare("SELECT COUNT(*) AS total FROM jobs").get()?.total,
    ).toBe(0);
  });

  it("bounds test requests and builds real encrypted Web Push requests for the Apple endpoint", async () => {
    await call("register", sub);
    const key = await digest("test");
    for (let attempt = 0; attempt < 8; attempt++)
      expect((await call("test", { id: key })).status).toBe(200);
    expect((await call("test", { id: key })).status).toBe(429);
    expect(
      local.db.prepare("SELECT COUNT(*) AS total FROM jobs").get()?.total,
    ).toBe(1);
    const fetchMock = vi.fn(async () => new Response(null, { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(deliver(local.env, now, sendPush)).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledOnce();
    const init = (
      fetchMock.mock.calls as unknown as [string, RequestInit][]
    )[0]!;
    expect(init[0]).toBe(sub.endpoint);
    const request = new Request(init[0], init[1]);
    expect(request.method).toBe("POST");
    expect(request.headers.get("content-encoding")).toBe("aes128gcm");
    expect(request.headers.get("authorization")).toMatch(/^vapid /);
    expect(request.headers.get("topic")).toBe(key.slice(0, 32));
    expect(request.headers.get("urgency")).toBe("high");
    const encrypted = await request.arrayBuffer();
    expect(encrypted.byteLength).toBeLessThan(256);
    expect(new TextDecoder().decode(encrypted)).not.toContain(key);
  });
});
