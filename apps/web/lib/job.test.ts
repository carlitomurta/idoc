import { columnLabels } from "./form";
import { test, expect } from "vitest";
import { accept, formats, Job, outputName, signature, type Word } from "./job";
import { compile } from "@idoc/rules";
import { uncertain, layout } from "./visual";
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

test("nearby aligned labels apply only to their own row or column", () => {
  const word = (text: string, x: number, y: number, line: number): Word => ({
    line,
    text,
    confidence: 99,
    bbox: { x0: x, x1: x + 90, y0: y, y1: y + 20 },
  });
  const scan = compile(["Credentials", "LGPD"], []);
  const { text, offsets } = layout([
    word("Username:", 10, 0, 1),
    word("demo", 14, 32, 2),
    word("Password:", 10, 65, 3),
    word("unrelated", 600, 98, 4),
    word("Boleto:", 10, 130, 5),
    word("52998224725", 10, 164, 6),
    word("CPF:", 10, 200, 7),
    word("52998224725", 130, 200, 7),
  ]);
  const hits = scan(text);
  expect(hits.map((h) => h.field)).toEqual(["usuario", "cpf"]);
  expect(hits.map((h) => h.start)).toEqual([
    offsets[1].start,
    offsets[7].start,
  ]);
});

test("OCR table values stay with the correct label even in row-first order", () => {
  const word = (text: string, x: number, line: number): Word => ({
    text,
    line,
    confidence: 96,
    bbox: { x0: x, x1: x + text.length * 7, y0: line * 22, y1: line * 22 + 14 },
  });
  const words = [
    word("RG:", 15, 1),
    word("Órgão", 215, 1),
    word("Data", 440, 1),
    word("de", 475, 1),
    word("Nascimento:", 500, 1),
    word("Idade:", 690, 1),
    word("12345678", 18, 2),
    word("ABC", 220, 2),
    word("01/02/2000", 442, 2),
    word("26", 695, 2),
    word("Registro", 440, 3),
    word("Acadêmico:", 502, 3),
    word("Matrícula:", 690, 3),
    word("87654321", 443, 4),
    word("10/03/2024", 694, 4),
    word("RG:", 15, 5),
    word("Outro:", 220, 5),
    word("99887766", 220, 6),
    word("Telefone:", 15, 7),
    word("CPF:", 220, 7),
    word("52998224725", 18, 8),
    word("52998224725", 222, 8),
  ];
  // The first word of the label extends just below the start of the value box.
  words[10].bbox.y1 = words[13].bbox.y0 + 2;
  const { text, offsets } = layout(words);
  const columns = columnLabels(offsets, text);
  const matches = compile(["LGPD"], [])(text, columns);
  expect(matches.map((h) => [h.field, text.slice(h.start, h.end)])).toEqual([
    ["rg", "12345678"],
    ["data_de_nascimento", "01/02/2000"],
    ["registro_academico", "87654321"],
    ["telefone", "52998224725"],
    ["cpf", "52998224725"],
  ]);
  expect(compile(["GDPR"], [])(text, columns).map((h) => h.field)).toEqual([
    "data_de_nascimento",
    "telefone",
    "telefone",
  ]);
  expect(
    compile([], [{ kind: "literal", value: "absent" }])(text, columns),
  ).toEqual([]);
});
