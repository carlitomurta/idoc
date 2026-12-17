import { expect, test } from "vitest";
import { compile, masked, InvalidRule, profiles } from "./index";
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
test("an explicit phone label resolves the CPF overlap without a checksum warning", () => {
  const scan = compile(["LGPD"], []);
  const input =
    "Telefone: 31999990000 CPF: 31999990000 Phone:\n52998224725 CPF: 52998224725";
  const matches = scan(input);
  expect(masked(input, matches)).toBe(
    "Telefone: [telefone] CPF: [cpf] Phone:\n[telefone] CPF: [cpf]",
  );
  expect(matches.map(({ review }) => review)).toEqual([
    false,
    true,
    false,
    false,
  ]);
  expect(scan("31999990000")[0]).toMatchObject({ field: "cpf", review: true });
  expect(scan("Celular: 31999990000")[0]?.field).toBe("telefone");
  expect(
    scan("Telefone: 00190.00009 52998224725 12345678901 1 12340000000000"),
  ).toEqual([]);
  expect(compile([], [{ kind: "literal", value: "absent" }])(input)).toEqual(
    [],
  );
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

test("dates of birth belong to all profiles and never activate on manual-only runs", () => {
  const input =
    "DOB: 12/31/1990 Date of birth 1990-12-31 Data de nascimento: 31.12.1990 Nascimento: 29 de fevereiro de 2000 Birth date June 3, 2020";
  for (const p of profiles) {
    const scan = compile([p], []);
    expect(scan(input).map((h) => h.field)).toEqual(
      Array(5).fill("data_de_nascimento"),
    );
    expect(
      scan("Vencimento: 31/12/1990 DOB: 31/02/1999 Invoice 2025-12-31"),
    ).toEqual([]);
  }
  expect(compile([], [{ kind: "literal", value: "demo" }])(input)).toEqual([]);
  expect(compile([...profiles], [])("DOB 10/12/1989")).toHaveLength(1);
});

test("RG label disambiguates numbers, and is only enabled by LGPD", () => {
  const input = "RG: 12.345.678-X Registro Geral MG-12345678 RG nº 123456789";
  const scan = compile(["LGPD"], []);
  expect(masked(input, scan(input))).toBe(
    "RG: [rg] Registro Geral [rg] RG nº [rg]",
  );
  expect(scan("Pedido 123456789")).toEqual([]);
  expect(compile(["GDPR"], [])(input)).toEqual([]);
});

test("boleto number groups are excluded without hiding labeled CPF or manual values", () => {
  const line = "00190.00009 52998224725 12345678901 1 12340000000000";
  const text = "Boleto: 52998224725 CPF: 52998224725";
  const scan = compile(["LGPD", "HIPAA", "GDPR"], []);
  expect(scan(line)).toEqual([]);
  expect(scan("Linha digitável: 529.982.247-25")).toEqual([]);
  expect(masked(text, scan(text))).toBe("Boleto: 52998224725 CPF: [cpf]");
  expect(scan("52998224725 52998224725 52998224725 52998224725")).toHaveLength(
    4,
  );
  expect(
    compile(
      ["LGPD"],
      [{ kind: "literal", value: "52998224725" }],
    )(line).map((h) => h.field),
  ).toEqual(["personalizado"]);
});

test("credentials mask values, preserve labels and never cross unrelated lines", () => {
  const s =
    'Username: demo.user Password: "blue sky!" Usuário: teste Senha=demo123 API_KEY: demo-key Authorization: Bearer demo.jwt.value';
  const scan = compile(["Credentials"], []);
  expect(masked(s, scan(s))).toBe(
    'Username: [usuario] Password: "[senha]" Usuário: [usuario] Senha=[senha] API_KEY: [credencial] Authorization: Bearer [credencial]',
  );
  expect(scan("Password reset\nLogin:\nOther text")).toEqual([]);
  expect(compile(["LGPD", "HIPAA", "GDPR"], [])(s)).toEqual([]);
  expect(
    scan("eyJkZW1vMQ.eyJkZW1vMg.synthetic123").map((h) => h.field),
  ).toEqual(["credencial"]);
  const punctuation = "Password: demo<test>42";
  expect(masked(punctuation, scan(punctuation))).toBe("Password: [senha]");
  expect(scan("user@demo.test")).toEqual([
    { field: "email", start: 0, end: 14, review: false },
  ]);
});

test("a wrapped CNPJ is one match including both check digits", () => {
  const scan = compile(["LGPD"], []);
  for (const split of [
    "11.222.333/0001-\n81",
    "11.222.333/0001-\r\n  81",
    "11.222.333/\n0001-81",
  ]) {
    const text = "Empresa CNPJ nº " + split + ", contrato";
    const hits = scan(text);
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ field: "cnpj", review: false });
    expect(masked(text, hits)).toBe("Empresa CNPJ nº [cnpj], contrato");
  }
  expect(scan("11.222.333/0001-\n\n81")).toEqual([]);
});

test("LGPD recognizes labeled student records and RG, birth dates are shared", () => {
  const text =
    "Registro Acadêmico:\n87654321\nRG:\n23456789\nData de Nascimento:\n01/02/2000\nData da Matrícula:\n08/03/2025";
  const lgpd = compile(["LGPD"], []);
  expect(masked(text, lgpd(text))).toBe(
    "Registro Acadêmico:\n[registro_academico]\nRG:\n[rg]\nData de Nascimento:\n[data_de_nascimento]\nData da Matrícula:\n08/03/2025",
  );
  for (const name of [
    "RA",
    "R.A.",
    "Registro Academico",
    "Registro Académico",
    "Student ID",
  ])
    expect(lgpd(name + ": 87654321")[0]?.field).toBe("registro_academico");
  for (const profile of profiles.filter((p) => p !== "LGPD"))
    expect(compile([profile], [])(text).map((h) => h.field)).toEqual([
      "data_de_nascimento",
    ]);
  expect(compile([], [{ kind: "literal", value: "absent" }])(text)).toEqual([]);
  expect(lgpd("Pedido 87654321 Data da matrícula: 04/03/2023")).toEqual([]);
});
