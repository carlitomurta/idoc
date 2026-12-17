import { RE2JS } from "re2js";

export const profiles = ["LGPD", "GDPR", "HIPAA"] as const;
export type Profile = (typeof profiles)[number];
export type Manual = { kind: "literal" | "regex"; value: string };
export type Field =
  | "cpf"
  | "cnpj"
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
export type Scan = (text: string) => Match[];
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
  email: /(?<![\p{L}\d._%+-])[\p{L}\d._%+-]+@(?:[\p{L}\d-]+\.)+[\p{L}]{2,}/gu,
  cpf: /\b\d{3}[. ]?\d{3}[. ]?\d{3}[- ]?\d{2}\b/g,
  cnpj: /\b\d{2}[. ]?\d{3}[. ]?\d{3}[/ ]?\d{4}[- ]?\d{2}\b/g,
  telefone:
    /(?<![\d.])(?:\+\d{1,3}[ -]?)?(?:\(\d{2,3}\)|\d{2,3})[ .-]?\d{4,5}[- ]?\d{4}\b|(?<!\d)(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}\b/g,
  iban: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]){11,30}\b/g,
  ip: /\b(?:(?:25[0-5]|2[0-4]\d|1?\d{1,2})\.){3}(?:25[0-5]|2[0-4]\d|1?\d{1,2})\b|(?<![\w:])(?:[\da-f]{1,4}:){2,7}[\da-f]{1,4}(?![\w:])|(?<![\w:])(?:[\da-f]{1,4}:)*[\da-f]{0,4}::(?:[\da-f]{1,4}:)*[\da-f]{0,4}(?![\w:])/gi,
  ssn: /\b\d{3}[- ]?\d{2}[- ]?\d{4}\b/g,
  prontuario:
    /(?:\bMRN|medical record(?: number)?|prontu[áa]rio)\s*[:#-]?\s*([a-z0-9-]{3,32})\b/gi,
};
const extra: Record<Profile, Field[]> = {
  LGPD: ["cpf", "cnpj"],
  GDPR: ["iban", "ip"],
  HIPAA: ["ssn", "prontuario"],
};

export function compile(selected: Profile[], manual: Manual[]): Scan {
  const fields: Field[] = selected.length
    ? [...new Set(selected.flatMap((p) => extra[p])), "email", "telefone"]
    : [];
  if (!fields.length && !manual.length) throw new InvalidRule(-1);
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
  return (text) => {
    const hits: Match[] = [];
    function add(start: number, end: number, field: Field, review = false) {
      if (hits.length >= 100000) throw new Error("resources");
      hits.push({ start, end, field, review });
    }
    for (const field of fields) {
      for (const m of text.matchAll(patterns[field]!)) {
        const value = m[1] ?? m[0],
          end = m.index + m[0].length;
        add(
          end - value.length,
          end,
          field,
          (field === "cpf" || field === "cnpj") && !validDigits(value),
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
