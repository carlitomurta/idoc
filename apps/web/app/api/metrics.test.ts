import { afterEach, expect, test, vi } from "vitest";
import { GET } from "./count/route";
import { POST } from "./events/route";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("a missing Vercel binding never falls back to a local or public URL", async () => {
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("IDOC_INTERNAL_API_URL", undefined);
  const send = vi.fn();
  vi.stubGlobal("fetch", send);
  expect((await GET(new Request("https://web.test/api/count"))).status).toBe(
    503,
  );
  expect(send).not.toHaveBeenCalled();
});

test("the events endpoint forwards the original origin but never cookies or authorization", async () => {
  vi.stubEnv("VERCEL", undefined);
  vi.stubEnv("IDOC_INTERNAL_API_URL", undefined);
  vi.stubEnv("IDOC_API_URL", "http://localhost:3001");
  const send = vi
    .fn()
    .mockResolvedValue(new Response("private error", { status: 403 }));
  vi.stubGlobal("fetch", send);
  const response = await POST(
    new Request("https://web.test/api/events?redirect=bad", {
      method: "POST",
      headers: {
        origin: "https://other.test",
        "content-type": "application/json",
        cookie: "private",
        authorization: "private",
      },
      body: "{}",
    }),
  );
  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({ statusCode: 403 });
  const [url, options] = send.mock.calls[0];
  expect(url.href).toBe("http://localhost:3001/api/events");
  expect(Object.fromEntries(options.headers)).toEqual({
    "content-type": "application/json",
    origin: "https://other.test",
  });
  expect(await options.body.text()).toBe("{}");
});

test("the web endpoint bounds a body even without a Content-Length header", async () => {
  vi.stubEnv("VERCEL", undefined);
  const send = vi.fn();
  vi.stubGlobal("fetch", send);
  const response = await POST(
    new Request("https://web.test/api/events", {
      method: "POST",
      body: new Uint8Array(4_000_001),
    }),
  );
  expect(response.status).toBe(413);
  expect(send).not.toHaveBeenCalled();
});
