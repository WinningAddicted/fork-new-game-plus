import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/ai/route";
import { checkRate, memoryStore, RATE } from "@/lib/server/rateLimit";
import { aiRequest } from "./helpers";

const post = (body: string, headers: Record<string, string> = {}) =>
  POST(new Request("http://app.test/api/ai", { method: "POST", body, headers: { host: "app.test", origin: "http://app.test", ...headers } }));

describe("AI route", () => {
  beforeEach(() => vi.stubEnv("GEMINI_API_KEY", "test-only"));
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  it("rejects other sites", async () => expect((await post("{}", { origin: "http://evil.test" })).status).toBe(403));
  it("says so when no key is set", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    expect((await post(JSON.stringify(aiRequest()))).status).toBe(503);
  });
  it("rejects invalid, private-in-story and oversized bodies", async () => {
    expect((await post("{bad")).status).toBe(400);
    expect((await post(JSON.stringify(aiRequest({ task: "story" })))).status).toBe(400);
    expect((await post("x".repeat(300_000))).status).toBe(413);
  });
  it("reports a provider failure instead of substituting an answer", async () => {
    vi.stubGlobal("fetch", async () => new Response("", { status: 429 }));
    vi.spyOn(console, "info").mockImplementation(() => {});
    const text = await (await post(JSON.stringify(aiRequest()), { "x-real-ip": "9.9.9.9" })).text();
    expect(JSON.parse(text.trim().split("\n").at(-1)!).outcome).toMatchObject({ status: "unavailable", code: "quota" });
  });
});

it("limits each address per minute and resets in the next one", async () => {
  let now = 0;
  const store = memoryStore(() => now);
  for (let i = 0; i < RATE.perMinute; i++) expect(await checkRate("1.1.1.1", store, now)).toBeNull();
  expect(await checkRate("1.1.1.1", store, now)).toMatch(/Too many/);
  expect(await checkRate("2.2.2.2", store, now)).toBeNull();
  now = 61_000;
  expect(await checkRate("1.1.1.1", store, now)).toBeNull();
});
