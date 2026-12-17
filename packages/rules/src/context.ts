import type { Field, Match } from "./index";

const labels = {
  data_de_nascimento:
    /date[ _-]+of[ _-]+birth|birth[ _-]?date|d\.?o\.?b\.?|data[ _-]+(?:de[ _-]+)?nascimento|nascimento|data nasc\.?/i,
  registro_academico:
    /registro acad[eêé]mico|r\.?a\.?|academic (?:registration|record)(?: (?:number|id))?|student id/i,
  telefone: /telefone|tel\.?|celular|fone|phone(?: number)?|mobile(?: phone)?/i,
  rg: /r\.?g\.?|registro geral|carteira de identidade/i,
  usuario: /user[ _-]?name|user|login|(?:nome de )?usu[aá]rio/i,
  senha: /password|passwd|pwd|senha|passphrase/i,
  credencial:
    /(?:api|access|private)[ _-]?key|chave (?:de )?(?:api|acesso)|(?:access[ _-]?|refresh[ _-]?|auth[ _-]?)?token|client[ _-]?secret|secret|bearer/i,
  boleto:
    /(?:n[uú]mero (?:do )?)?boleto|linha digit[aá]vel|c[oó]digo de barras|bar[ _-]?code/i,
};
type Label = keyof typeof labels;
const numericFields = [
  "data_de_nascimento",
  "rg",
  "registro_academico",
  "telefone",
] as const;
type NumericField = (typeof numericFields)[number];
export type ColumnLabel = { field: NumericField; start: number };

export function numericLabel(text: string): NumericField | undefined {
  const match = labelOnly.exec(text.replace(/^[^\p{L}]+/u, ""));
  return numericFields.find((field) => match?.groups?.[field]);
}
const labelNames = Object.keys(labels) as Label[];
const labelPattern = labelNames
  .map((key) => "(?<" + key + ">" + labels[key].source + ")")
  .join("|");
const labelOnly = new RegExp("^(?:" + labelPattern + ")[ \\t]*[:=#-]?$", "i");
export function isFieldLabel(text: string) {
  return labelOnly.test(text.trim());
}
const fieldLabels = new RegExp(
  String.raw`(?<![\p{L}\d_])(${labelPattern})(?![\p{L}\d_])["']?(?:[ \t]+n[º°o.])?(?:[ \t]*(?<separator>[:=#-])[ \t]*|[ \t]+|(?=\r?\n))`,
  "giu",
);
const months = [
  /^(jan|january|janeiro)$/i,
  /^(feb|fev|february|fevereiro)$/i,
  /^(mar|march|março|marco)$/i,
  /^(apr|abr|april|abril)$/i,
  /^(may|mai|maio)$/i,
  /^(jun|june|junho)$/i,
  /^(jul|july|julho)$/i,
  /^(aug|ago|august|agosto)$/i,
  /^(sep|sept|set|september|setembro)$/i,
  /^(oct|out|october|outubro)$/i,
  /^(nov|november|novembro)$/i,
  /^(dec|dez|december|dezembro)$/i,
];
function birthDate(text: string) {
  const numeric = /^(\d{4}|\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{1,2})\b/.exec(
    text,
  );
  let day: number, month: number, year: number, value: string;
  if (numeric) {
    value = numeric[0];
    const [, a, b, c] = numeric;
    if (a.length === 4 && c.length <= 2) [year, month, day] = [+a, +b, +c];
    else if (a.length <= 2 && c.length === 4)
      [day, month, year] = +b > 12 ? [+b, +a, +c] : [+a, +b, +c];
    else return;
  } else {
    const named =
      /^(?:(\d{1,2}) (?:de )?([a-zç]+)|([a-z]+) (\d{1,2})),? (?:de )?(\d{4})\b/i.exec(
        text,
      );
    if (!named) return;
    value = named[0];
    day = Number(named[1] ?? named[4]);
    month = months.findIndex((m) => m.test(named[2] ?? named[3])) + 1;
    year = Number(named[5]);
  }
  if (
    year >= 1000 &&
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= new Date(Date.UTC(year, month, 0)).getUTCDate()
  )
    return value;
}

function numericValue(field: NumericField, text: string) {
  if (field === "telefone") return /^\d{11}\b/.exec(text)?.[0];
  if (field === "data_de_nascimento") return birthDate(text);
  if (field === "registro_academico")
    return /^(?:[a-z]{1,4}[-.]?)?\d{5,14}(?:-[\dx])?\b/i.exec(text)?.[0];
  return /^(?:[a-z]{2}[-. ]?)?\d{1,3}[. ]?\d{3}[. ]?\d{3}(?:[- ]?[\dx])?\b/i.exec(
    text,
  )?.[0];
}

export function* contextual(
  text: string,
  fields: Set<Field>,
  columns?: ColumnLabel[],
): Generator<Match | { field: "boleto"; start: number; end: number }> {
  for (const { field, start } of columns ?? []) {
    if (!fields.has(field)) continue;
    const value = numericValue(field, text.slice(start));
    if (value) yield { field, start, end: start + value.length, review: false };
  }
  for (const m of text.matchAll(fieldLabels)) {
    const field = labelNames.find((k) => m.groups?.[k]);
    if (!field || (field !== "boleto" && !fields.has(field))) continue;
    let start = m.index + m[0].length;
    const numeric = numericFields.find((key) => key === field);
    // In visual documents, only geometry can associate labels across rows.
    if (!columns && numeric)
      start += /^\r?\n[ \t]*/.exec(text.slice(start))?.[0].length ?? 0;
    const rest = text.slice(start);
    let value: string | undefined;
    if (field === "boleto") {
      const digits = /^[0-9][0-9. -]*/.exec(rest)?.[0];
      if (digits) yield { field, start, end: start + digits.length };
      continue;
    }
    if (numeric) value = numericValue(numeric, rest);
    else {
      const quoted = /^(?:"[^"\r\n]+"|'[^'\r\n]+')/.exec(rest)?.[0];
      value = quoted ?? /^\S+/.exec(rest)?.[0];
      if (!value || (!m.groups?.separator && isFieldLabel(value))) continue;
      if (field === "credencial" && /^bearer$/i.test(value)) continue;
      if (
        !m.groups?.separator &&
        /^(?:reset|policy|recovery|required|forgotten|expired|inv[aá]lid[ao]?|incorret[ao]|expirad[ao]|atual|obrigat[oó]ri[ao])$/i.test(
          value,
        )
      )
        continue;
      if (quoted) {
        yield {
          field,
          start: start + 1,
          end: start + quoted.length - 1,
          review: false,
        };
        continue;
      }
    }
    if (value) yield { field, start, end: start + value.length, review: false };
  }
}

// Standard bank barcodes and digit lines can contain individual 11-digit groups.
export function* paymentLines(text: string) {
  const pattern =
    /\b(?:\d{5}\.?\d{5} *\d{5}\.?\d{6} *\d{5}\.?\d{6} *\d *\d{14}|(?:\d{11}[ -]?\d *){3}\d{11}[ -]?\d|\d{44})\b/g;
  for (const m of text.matchAll(pattern))
    yield { start: m.index, end: m.index + m[0].length };
}
