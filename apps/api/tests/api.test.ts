import { beforeAll, afterAll, expect, test, vi } from "vitest";
import { createApp } from "../src/main";
import { metric } from "../src/store";
import { randomUUID } from "node:crypto";
let app: Awaited<ReturnType<typeof createApp>>;
beforeAll(async () => {
  app = await createApp();
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});
afterAll(async () => {
  await app.close();
});
const headers = {
  origin: "http://localhost:3000",
  "content-type": "application/json",
};
test("rejects unexpected inputs without echoing them", async () => {
  for (const payload of [
    { id: randomUUID(), name: "secret" },
    { code: "secret" },
    { id: 1 },
    {},
  ]) {
    const res = await app.inject({
      method: "POST",
      url: "/api/events",
      headers,
      payload,
    });
    expect(res.statusCode).toBe(400);
    expect(res.body).not.toContain("secret");
  }
  expect(
    (
      await app.inject({
        method: "POST",
        url: "/api/events",
        headers,
        payload: JSON.stringify({ code: "a".repeat(4000000) }),
      })
    ).statusCode,
  ).toBe(413);
});
test("absent Redis never produces a fake count", async () => {
  for (const key of [
    "IDOC_KV_REST_API_TOKEN",
    "IDOC_KV_REST_API_URL",
    "UPSTASH_REDIS_REST_TOKEN",
    "UPSTASH_REDIS_REST_URL",
    "KV_REST_API_URL",
    "KV_REST_API_TOKEN",
  ])
    vi.stubEnv(key, "");
  expect(
    (await app.inject({ method: "GET", url: "/api/count" })).statusCode,
  ).toBe(503);
  vi.unstubAllEnvs();
});
test("reads the Vercel IDOC pair and tolerates a trailing slash on WEB_ORIGIN", async () => {
  vi.stubEnv("IDOC_KV_REST_API_URL", "https://idoc.test");
  vi.stubEnv("IDOC_KV_REST_API_TOKEN", "test");
  vi.stubEnv("WEB_ORIGIN", "https://idoc.test/");
  const send = vi
    .fn()
    .mockImplementation(() => Promise.resolve(Response.json({ result: null })));
  vi.stubGlobal("fetch", send);
  try {
    const count = await app.inject({ method: "GET", url: "/api/count" });
    expect(count.statusCode).toBe(200);
    expect(count.json()).toEqual({ count: 0 });
    expect(new URL(send.mock.calls[0][0]).host).toBe("idoc.test");
    const post = (origin: string) =>
      app.inject({
        method: "POST",
        url: "/api/events",
        headers: { ...headers, origin },
        payload: {},
      });
    expect((await post("https://idoc.test")).statusCode).toBe(400);
    expect((await post("https://idoc.test.example")).statusCode).toBe(403);
    vi.stubEnv("IDOC_KV_REST_API_TOKEN", "");
    vi.stubEnv("KV_REST_API_TOKEN", "other");
    await expect(metric()).rejects.toMatchObject({ status: 503 });
    expect(send).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});
test("uses a complete KV REST pair and never mixes credential sources", async () => {
  const send = vi.fn().mockResolvedValue(Response.json({ result: 7 }));
  vi.stubGlobal("fetch", send);
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
  vi.stubEnv("KV_REST_API_URL", "https://redis.test");
  vi.stubEnv("KV_REST_API_TOKEN", "test");
  try {
    expect(await metric()).toBe(7);
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://other.test");
    await expect(metric()).rejects.toMatchObject({ status: 503 });
    expect(send).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});
test("Redis timeout maps to a generic failure", async () => {
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "test");
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://example.test");
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("private")));
  try {
    await expect(metric()).rejects.toMatchObject({ status: 503 });
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});
