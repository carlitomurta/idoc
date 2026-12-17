import { expect, test } from "vitest";
import { compile, masked, InvalidRule } from "./index";
test("profiles, unicode, invalid checksums and medical labels", () => {
  const s =
    "Olá 529.982.247-25 11.222.333/0001-81 usuário@demo.test MRN: A42 123-45-6789 10.0.0.5 +55 (31) 99999-0000 GB82WEST12345698765432";
  const scan = compile(["GDPR", "HIPAA", "LGPD"], []);
  expect(masked(s, scan(s))).toBe(
    "Olá [cpf] [cnpj] [email] MRN: [prontuario] [ssn] [ip] [telefone] [iban]",
  );
  expect(scan(s).some((m) => m.review)).toBe(false);
  expect(scan("123.456.789-00")[0]?.review).toBe(true);
  expect(scan("A42")).toEqual([]);
});
test("manual literals, mixed rules and overlapping ranges", () => {
  const s = "Éx.A ÉXBA ana@test.dev xyz123";
  const scan = compile(
    ["LGPD", "GDPR"],
    [
      { kind: "literal", value: "éx.a" },
      { kind: "regex", value: "ana@test.dev|xyz" },
      { kind: "literal", value: "z123" },
    ],
  );
  expect(masked(s, scan(s))).toEqual(
    "[personalizado] ÉXBA [email] [personalizado]",
  );
});
test("unsafe expressions cannot block processing", () => {
  for (const value of ["[", "a*", " ", "(a)\\1"])
    expect(() => compile([], [{ kind: "regex", value }])).toThrow(InvalidRule);
  expect(
    compile([], [{ kind: "regex", value: "(a+)+b" }])("a".repeat(100000)),
  ).toEqual([]);
  expect(() => compile([], [])).toThrow(InvalidRule);
});
