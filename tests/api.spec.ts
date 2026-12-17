import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
const headers = {
  origin: process.env.IDOC_TEST_URL ?? "http://localhost:3000",
};
test("only a narrow JSON contract is accepted", async ({ request }) => {
  for (const data of [
    { id: randomUUID(), name: "SECRET" },
    { code: "SECRET" },
    { id: 42 },
    { count: 5 },
    {},
  ]) {
    const res = await request.post("/api/events", { data, headers });
    expect(res.status()).toBe(400);
    expect(await res.text()).not.toContain("SECRET");
  }
  expect(
    (await request.post("/api/events", { data: { code: "ocr" } })).status(),
  ).toBe(403);
  expect(
    (
      await request.post("/api/events", {
        data: { code: "x".repeat(4000001) },
        headers,
      })
    ).status(),
  ).toBe(413);
});
test("count, concurrent deduplication, log and unavailability", async ({
  request,
}) => {
  const first = await request.get("/api/count");
  const id = randomUUID();
  const post = () => request.post("/api/events", { data: { id }, headers });
  if (!process.env.IDOC_TEST_REDIS_URL) {
    expect(first.status()).toBe(503);
    expect((await post()).status()).toBe(503);
    return;
  }
  const { count } = await first.json();
  const responses = await Promise.all(Array.from({ length: 8 }, post));
  for (const r of responses)
    expect(await r.json()).toEqual({ count: count + 1 });
  expect(
    await (
      await request.post("/api/events", { data: { code: "ocr" }, headers })
    ).json(),
  ).toEqual({ ok: true });
  expect(await (await request.get("/api/count")).json()).toEqual({
    count: count + 1,
  });
});
