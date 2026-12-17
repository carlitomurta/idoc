import { RE2JS } from "re2js";
import { contextual, paymentLines, type ColumnLabel } from "./context";
export { isFieldLabel, numericLabel, type ColumnLabel } from "./context";

export const profiles = ["LGPD", "GDPR", "HIPAA", "Credentials"] as const;
export type Profile = (typeof profiles)[number];
export type Manual = { kind: "literal" | "regex"; value: string };
export type Field =
  | "cpf"
  | "cnpj"
  | "data_de_nascimento"
  | "rg"
  | "registro_academico"
  | "usuario"
  | "senha"
  | "credencial"
  | "telefone"
  | "email"
  | "iban"
  | "ip"
  | "ssn"
  | "prontuario"
  | "personalizado";
export type Match = {
  start: number;
  end: number;
  field: Field;
  review: boolean;
};
export type Scan = (text: string, columns?: ColumnLabel[]) => Match[];
export class InvalidRule extends Error {
  constructor(readonly row: number) {
    super("invalid-rule");
  }
}

function validDigits(value: string) {
  const digits = value.replace(/\D/g, "").split("").map(Number);
  if (new Set(digits).size === 1) return false;
  return [digits.length - 2, digits.length - 1].every((n) => {
    const sum = digits
      .slice(0, n)
      .reduce(
        (s, d, i) =>
          s + d * (digits.length === 11 ? n + 1 - i : 2 + ((n - 1 - i) % 8)),
        0,
      );
    return (sum % 11 < 2 ? 0 : 11 - (sum % 11)) === digits[n];
  });
}

const patterns: Partial<Record<Field, RegExp>> = {
  credencial: /\beyJ[\w-]{6,}\.eyJ[\w-]{6,}\.[\w-]{8,}(?![\w-])/g,
  email: /(?<![\p{L}\d._%+-])[\p{L}\d._%+-]+@(?:[\p{L}\d-]+\.)+[\p{L}]{2,}/gu,
  cpf: /\b\d{3}[. ]?\d{3}[. ]?\d{3}[- ]?\d{2}\b/g,
  cnpj: /\b\d{2}(?:\.[ \t]*(?:\r?\n[ \t]*)?| )?\d{3}(?:\.[ \t]*(?:\r?\n[ \t]*)?| )?\d{3}(?:\/[ \t]*(?:\r?\n[ \t]*)?| )?\d{4}(?:-[ \t]*(?:\r?\n[ \t]*)?| )?\d{2}\b/g,
  telefone:
    /(?<![\d.])(?:\+\d{1,3}[ -]?)?(?:\(\d{2,3}\)|\d{2,3})[ .-]?\d{4,5}[- ]?\d{4}\b|(?<!\d)(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}\b/g,
  iban: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]){11,30}\b/g,
  ip: /\b(?:(?:25[0-5]|2[0-4]\d|1?\d{1,2})\.){3}(?:25[0-5]|2[0-4]\d|1?\d{1,2})\b|(?<![\w:])(?:[\da-f]{1,4}:){2,7}[\da-f]{1,4}(?![\w:])|(?<![\w:])(?:[\da-f]{1,4}:)*[\da-f]{0,4}::(?:[\da-f]{1,4}:)*[\da-f]{0,4}(?![\w:])/gi,
  ssn: /\b\d{3}[- ]?\d{2}[- ]?\d{4}\b/g,
  prontuario:
    /(?:\bMRN|medical record(?: number)?|prontu[áa]rio)\s*[:#-]?\s*([a-z0-9-]{3,32})\b/gi,
};
const common: Field[] = ["email", "telefone", "data_de_nascimento"];
const extra: Record<Profile, Field[]> = {
  LGPD: ["cpf", "cnpj", "rg", "registro_academico"],
  GDPR: ["iban", "ip"],
  HIPAA: ["ssn", "prontuario"],
  Credentials: ["usuario", "senha", "credencial"],
};

export function compile(selected: Profile[], manual: Manual[]): Scan {
  const fields = new Set(selected.flatMap((profile) => extra[profile]));
  if (selected.length) for (const field of common) fields.add(field);
  if (!fields.size && !manual.length) throw new InvalidRule(-1);
  const custom = manual.map(({ kind, value }, row) => {
    try {
      if (!value.trim()) throw new InvalidRule(row);
      const pattern =
        kind === "literal" ? value.replace(/[.*+?^$()|[\]\\]/g, "\\$&") : value;
      const re = RE2JS.compile(
        pattern,
        kind === "literal" ? RE2JS.CASE_INSENSITIVE : 0,
      );
      if (re.matcher("").find()) throw new InvalidRule(row);
      return re;
    } catch {
      throw new InvalidRule(row);
    }
  });
  return (text, columns) => {
    const hits: Match[] = [];
    function add(start: number, end: number, field: Field, review = false) {
      if (hits.length >= 100000) throw new Error("resources");
      hits.push({ start, end, field, review });
    }
    const labeledPhones = new Set<number>();
    const payments = selected.length ? [...paymentLines(text)] : [];
    if (fields.size) {
      for (const match of contextual(text, fields, columns)) {
        if (match.field === "boleto") payments.push(match);
        else if (match.field === "telefone") labeledPhones.add(match.start);
        else add(match.start, match.end, match.field);
      }
      payments.sort((a, b) => a.start - b.start);
    }
    for (const field of fields) {
      const pattern = patterns[field];
      if (!pattern) continue;
      let payment = 0;
      for (const m of text.matchAll(pattern)) {
        if (
          field === "cpf" ||
          field === "cnpj" ||
          field === "telefone" ||
          field === "ssn"
        ) {
          while (payments[payment] && payments[payment].end <= m.index)
            payment++;
          if (payments[payment]?.start <= m.index) continue;
        }
        const value = m[1] ?? m[0],
          end = m.index + m[0].length;
        const kind =
          field === "cpf" && labeledPhones.has(m.index) ? "telefone" : field;
        add(
          end - value.length,
          end,
          kind,
          (kind === "cpf" || kind === "cnpj") && !validDigits(value),
        );
      }
    }
    custom.forEach((re, i) => {
      const m = re.matcher(text);
      while (m.find()) {
        if (m.start() === m.end()) throw new InvalidRule(i);
        add(m.start(), m.end(), "personalizado");
      }
    });
    const merged: Match[] = [];
    for (const hit of hits.sort((a, b) => a.start - b.start || b.end - a.end)) {
      const last = merged.at(-1);
      if (!last || hit.start >= last.end) {
        merged.push(hit);
        continue;
      }
      if (last.field === "personalizado") last.field = hit.field;
      last.review ||= hit.review;
      last.end = Math.max(last.end, hit.end);
    }
    return merged;
  };
}
export function masked(text: string, hits: Match[]) {
  let result = "",
    offset = 0;
  for (const hit of hits) {
    result += text.slice(offset, hit.start) + "[" + hit.field + "]";
    offset = hit.end;
  }
  return result + text.slice(offset);
}
