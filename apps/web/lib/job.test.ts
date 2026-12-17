import { test, expect } from "vitest";
import { accept, formats, Job, outputName, signature, type Word } from "./job";
import { uncertain } from "./visual";
test("exact size boundary and format allowlist", () => {
  for (const ext of Object.keys(formats))
    expect(accept({ name: "a." + ext.toUpperCase(), size: 4000000 })).toBe(ext);
  expect(() => accept({ name: "a.pdf", size: 4000001 })).toThrow("size");
  expect(() => accept({ name: "a.xlsl", size: 5 })).toThrow("format");
  expect(() => accept({ name: "a.xls", size: 0 })).toThrow("empty");
  expect(() => signature(new Uint8Array([255, 216, 255]), "pdf")).toThrow(
    "format",
  );
  expect(outputName("a.v2.PDF")).toBe("a.v2-redacted.PDF");
});
test("animated images cannot be silently reduced to one frame", () => {
  const png = new Uint8Array([
    137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 8, 97, 99, 84, 76,
  ]);
  const webp = new Uint8Array([
    82, 73, 70, 70, 0, 0, 0, 0, 87, 69, 66, 80, 86, 80, 56, 88, 10, 0, 0, 0, 2,
  ]);
  expect(() => signature(png, "png")).toThrow("animated");
  expect(() => signature(webp, "webp")).toThrow("animated");
});
test("lowest word confidence controls the entire match", () => {
  const words = (...values: number[]): Word[] =>
    values.map((confidence) => ({
      text: "test",
      confidence,
      bbox: { x0: 0, y0: 1, x1: 30, y1: 40 },
    }));
  expect(uncertain(words(89.9))).toBe(true);
  expect(uncertain(words(90))).toBe(false);
  expect(uncertain(words(98, 85))).toBe(true);
});
test("a cancelled batch cannot report new progress", async () => {
  const ac = new AbortController();
  const job = new Job(
    () => [],
    ac.signal,
    () => {
      throw Error("late event");
    },
  );
  ac.abort();
  await expect(job.tick({ stage: "write" })).rejects.toMatchObject({
    name: "AbortError",
  });
});
