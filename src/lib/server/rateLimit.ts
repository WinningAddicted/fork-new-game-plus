import { createHash } from "node:crypto";

export const RATE = { perMinute: 12, perDay: 150, globalPerDay: 1500 };

/** Adds one to a counter and returns the new count. */
export interface CounterStore {
  shared: boolean;
  increment(key: string, ttlSeconds: number): Promise<number>;
}

/** Per-instance only: serverless instances do not share it, so it is a courtesy limit, not a guarantee. */
export function memoryStore(now: () => number = Date.now): CounterStore {
  const counters = new Map<string, { count: number; expires: number }>();
  return {
    shared: false,
    async increment(key, ttl) {
      if (counters.size > 5000) for (const [k, v] of counters) if (v.expires <= now()) counters.delete(k);
      const current = counters.get(key);
      const next = current && current.expires > now() ? { ...current, count: current.count + 1 } : { count: 1, expires: now() + ttl * 1000 };
      counters.set(key, next);
      return next.count;
    },
  };
}

/** Upstash Redis over REST; counts are shared by every instance. */
export function redisStore(url: string, token: string): CounterStore {
  return {
    shared: true,
    async increment(key, ttl) {
      const res = await fetch(`${url}/pipeline`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify([["INCR", key], ["EXPIRE", key, ttl, "NX"]]),
        signal: AbortSignal.timeout(2000),
      });
      if (!res.ok) throw new Error("Rate limit store unavailable");
      const [first] = (await res.json()) as { result: number }[];
      return first.result;
    },
  };
}

let store: CounterStore | undefined;
export function defaultStore(): CounterStore {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  return (store ??= url && token ? redisStore(url, token) : memoryStore());
}

/** Returns a message when the caller is over a limit, or null to continue. */
export async function checkRate(ip: string, counters: CounterStore, now = Date.now()): Promise<string | null> {
  const who = createHash("sha256").update(ip).digest("hex").slice(0, 24);
  const minute = Math.floor(now / 60_000);
  const day = Math.floor(now / 86_400_000);
  if ((await counters.increment(`fork:m:${who}:${minute}`, 60)) > RATE.perMinute) return "Too many requests. Wait a minute and try again.";
  if ((await counters.increment(`fork:d:${who}:${day}`, 86_400)) > RATE.perDay) return "You have reached today's limit for AI requests.";
  if ((await counters.increment(`fork:g:${day}`, 86_400)) > RATE.globalPerDay) return "This app has reached its AI limit for today. Everything that does not use AI still works.";
  return null;
}
