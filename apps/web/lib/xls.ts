import * as CFB from "cfb";
import { masked, type Match } from "@idoc/rules";
import { bytesOf, formats, type Job } from "./job";

function concat(parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let pos = 0;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}
function view(b: Uint8Array) {
  return new DataView(b.buffer, b.byteOffset, b.length);
}
function u16(b: Uint8Array, i = 0) {
  return view(b).getUint16(i, true);
}
function u32(b: Uint8Array, i = 0) {
  return view(b).getUint32(i, true);
}
function set32(b: Uint8Array, i: number, n: number) {
  view(b).setUint32(i, n, true);
}
function readString(b: Uint8Array) {
  const n = u16(b),
    wide = b[2];
  if (wide > 1) throw Error("unsafe");
  const length = 3 + (wide ? 2 : 1) * n;
  if (length > b.length) throw Error("unreadable");
  const text = wide
    ? new TextDecoder("utf-16le").decode(b.subarray(3, length))
    : String.fromCharCode(...b.subarray(3, length));
  return { text, length };
}
function string(value: string) {
  if (value.length > 4090) throw Error("unsafe");
  const out = new Uint8Array(3 + 2 * value.length);
  view(out).setUint16(0, value.length, true);
  out[2] = 1;
  for (let i = 0; i < value.length; i++)
    view(out).setUint16(3 + 2 * i, value.charCodeAt(i), true);
  return out;
}
function record(id: number, payload: Uint8Array) {
  if (payload.length > 8224) throw Error("unsafe");
  const header = new Uint8Array(4);
  view(header).setUint16(0, id, true);
  view(header).setUint16(2, payload.length, true);
  return concat([header, payload]);
}
function cell(b: Uint8Array) {
  const col = u16(b, 2) + 1;
  return (
    (col > 26 ? String.fromCharCode(64 + Math.floor((col - 1) / 26)) : "") +
    String.fromCharCode(65 + ((col - 1) % 26)) +
    String(u16(b) + 1)
  );
}
function numberText(id: number, b: Uint8Array) {
  if (id === 0x203) return String(view(b).getFloat64(6, true));
  const rk = u32(b, 6);
  const temp = new DataView(new ArrayBuffer(8));
  temp.setInt32(4, rk & ~3, true);
  return String(
    (rk & 2 ? rk >> 2 : temp.getFloat64(0, true)) / (rk & 1 ? 100 : 1),
  );
}
// Rewrite BIFF8 records without converting workbook styles or recalculating formulas.
export async function xls(job: Job, bytes: Uint8Array) {
  const book = CFB.read(bytes, { type: "array" });
  const stream = CFB.find(book, "Workbook");
  if (!stream || !stream.content) throw Error("format");
  if (
    book.FileIndex.some(
      (e) => e.type === 2 && e !== stream && e.name !== "\x01Sh33tJ5",
    )
  )
    throw Error("unsafe");
  const data = new Uint8Array(stream.content);
  if (u16(data) !== 0x809 || u16(data, 4) !== 0x600) throw Error("unsafe");
  const chunks: Uint8Array[] = [],
    bounds: Uint8Array[] = [],
    shared: Match[][] = [];
  let sheet = 0,
    size = 0,
    line = 0;
  for (let i = 0; i < data.length;) {
    if (line++ % 256 === 0)
      await job.tick({ stage: "read", unit: "sheet", done: sheet });
    const id = u16(data, i),
      end = i + 4 + u16(data, i + 2);
    if (end > data.length) throw Error("unreadable");
    if (id === 0 && data.subarray(i).every((n) => n === 0)) break;
    const b = data.slice(i + 4, end);
    let out = data.subarray(i, end);
    if (id === 0x2f) throw Error("protected");
    if ([0xeb, 0xec, 0x7f].includes(id)) throw Error("embedded");
    // Refuse unsupported continuations, active content and stale row indexes.
    if (
      [
        0x3c, 0x5d, 0x1b8, 0x1c, 0x1ae, 0x23, 0x1b6, 0x207, 0x2f2, 0x1b0, 0x1b1,
      ].includes(id)
    )
      throw Error("unsafe");
    if (id === 0x85) {
      if (b[5] !== 0) throw Error("unsafe");
      const name = readString(
        concat([new Uint8Array([b[6], 0]), b.slice(7)]),
      ).text;
      if (job.scan(name).length) throw Error("unsafe");
      bounds.push(out);
    } else if (id === 0x809 && i > 0) {
      const target = bounds.find((bound) => u32(bound, 4) === i);
      if (!target) throw Error("unsafe");
      sheet = bounds.indexOf(target) + 1;
      set32(target, 4, size);
    } else if (id === 0xfc) {
      const parts = [b.slice(0, 8)];
      let pos = 8;
      for (let j = 0; j < u32(b, 4); j++) {
        const { text, length } = readString(b.subarray(pos));
        const hits = job.scan(text);
        shared.push(hits);
        parts.push(
          hits.length ? string(masked(text, hits)) : b.slice(pos, pos + length),
        );
        pos += length;
      }
      if (pos !== b.length) throw Error("unsafe");
      out = record(id, concat(parts));
    } else if (id === 0xfd || id === 0x204 || id === 0x203 || id === 0x27e) {
      const text =
        id === 0xfd
          ? ""
          : id === 0x204
            ? readString(b.subarray(6)).text
            : numberText(id, b);
      const hits = id === 0xfd ? shared[u32(b, 6)] : job.scan(text);
      if (!hits) throw Error("unreadable");
      for (const h of hits)
        job.record(h, { unit: "sheet", index: sheet, cell: cell(b) });
      if (hits.length && id !== 0xfd)
        out = record(
          0x204,
          concat([b.slice(0, 6), string(masked(text, hits))]),
        );
    } else if (id === 0x6) {
      if (
        job.scan(String(view(b).getFloat64(6, true))).length ||
        b.subarray(22).includes(0x17)
      )
        throw Error("formula");
    } else if (id === 0xbd) {
      for (let p = 4; p + 6 <= b.length - 2; p += 6)
        if (
          job.scan(
            numberText(0x27e, concat([new Uint8Array(4), b.slice(p, p + 6)])),
          ).length
        )
          throw Error("unsafe");
    } else if (
      (id === 0x14 || id === 0x15) &&
      b.length &&
      job.scan(readString(b).text).length
    )
      throw Error("unsafe");
    if (id !== 0x20b && id !== 0xd7 && id !== 0xff) {
      chunks.push(out);
      size += out.length;
    }
    i = end;
  }
  if (!sheet) throw Error("unreadable");
  await job.tick({ stage: "write" });
  const workbook = concat(chunks);
  stream.content = workbook;
  stream.size = workbook.length;
  const out = new Uint8Array(CFB.write(book, { type: "array" }));
  const check = CFB.find(CFB.read(out, { type: "array" }), "Workbook")?.content;
  if (
    !check ||
    check.length !== workbook.length ||
    workbook.some((n, i) => check[i] !== n)
  )
    throw Error("export");
  return new Blob([bytesOf(out)], { type: formats.xls });
}
