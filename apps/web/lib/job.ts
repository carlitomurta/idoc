import type { Field, Match, Scan } from "@idoc/rules";
export const formats = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
};
export type Format = keyof typeof formats;
export function accept(file: Pick<File, "name" | "size">) {
  if (file.size > 4000000) throw Error("size");
  if (!file.size) throw Error("empty");
  const ext = file.name.slice(file.name.lastIndexOf(".") + 1).toLowerCase();
  if (!file.name.includes(".") || !Object.hasOwn(formats, ext))
    throw Error("format");
  return ext as Format;
}
export function signature(bytes: Uint8Array, ext: Format) {
  const match = (...n: number[]) => n.every((v, i) => bytes[i] === v);
  const ok = {
    pdf: match(37, 80, 68, 70, 45),
    png: match(137, 80, 78, 71, 13, 10, 26, 10),
    jpg: match(255, 216, 255),
    jpeg: match(255, 216, 255),
    webp:
      match(82, 73, 70, 70) &&
      String.fromCharCode(...bytes.slice(8, 12)) === "WEBP",
    xls: match(208, 207, 17, 224, 161, 177, 26, 225),
    docx: match(80, 75, 3, 4),
    xlsx: match(80, 75, 3, 4),
  };
  if (ok.xls && (ext === "xlsx" || ext === "docx")) throw Error("protected");
  if (!ok[ext]) throw Error("format");
  // Canvas decodes only one frame. Never silently discard the others.
  if (ext === "webp" && bytes[12] === 86 && bytes[15] === 88 && bytes[20] & 2)
    throw Error("animated");
  if (ext === "png") {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (
      let pos = 8;
      pos + 8 <= bytes.length;
      pos += 12 + view.getUint32(pos)
    ) {
      const type = view.getUint32(pos + 4);
      if (type === 0x6163544c) throw Error("animated"); // acTL
      if (type === 0x49444154) break; // IDAT
    }
  }
}
export type Location = {
  unit: "page" | "section" | "sheet" | "cell" | "image";
  index: number;
  cell?: string;
};
export type Progress = {
  stage: "prepare" | "read" | "write" | "verify";
  unit?: Location["unit"];
  done?: number;
  total?: number;
  batch?: number;
};
export type Summary = {
  counts: Partial<Record<Field, number>>;
  review: Array<Location & { field: Field }>;
};
export type Word = {
  line?: number;
  text: string;
  confidence: number;
  bbox: { x0: number; y0: number; x1: number; y1: number };
};
export class Job {
  summary: Summary = { counts: {}, review: [] };
  worker?: Worker;
  constructor(
    readonly scan: Scan,
    readonly signal: AbortSignal,
    readonly report: (p: Progress) => void,
  ) {}
  record(h: Match, where: Location, review = h.review) {
    const { counts } = this.summary;
    counts[h.field] = (counts[h.field] ?? 0) + 1;
    if (review) this.summary.review.push({ ...where, field: h.field });
  }
  async tick(p: Progress) {
    this.signal.throwIfAborted();
    this.report(p);
    await new Promise((resolve) => setTimeout(resolve, 0));
    this.signal.throwIfAborted();
  }
  stop = () => {
    this.worker?.terminate();
  };
  recognize(blob: Blob) {
    this.signal.throwIfAborted();
    const worker = (this.worker ??= new Worker("/recognize.js"));
    return new Promise<Word[]>((resolve, reject) => {
      const abort = () => {
        this.stop();
        reject(this.signal.reason);
      };
      this.signal.addEventListener("abort", abort, { once: true });
      const finish = (words: Word[] | null) => {
        this.signal.removeEventListener("abort", abort);
        worker.onmessage = worker.onerror = null;
        if (words) resolve(words);
        else reject(Error("ocr"));
      };
      worker.onmessage = ({ data }) => finish(data);
      worker.onerror = () => finish(null);
      worker.postMessage(blob);
    });
  }
}
export function outputName(name: string) {
  return name.replace(/\.[^.]+$/, "-redacted$&");
}
export function bytesOf(bytes: Uint8Array) {
  return new Uint8Array(bytes).buffer;
}
export async function processFile(
  file: File,
  scan: Scan,
  signal: AbortSignal,
  report: Job["report"],
) {
  const ext = accept(file),
    job = new Job(scan, signal, report);
  const bytes = new Uint8Array(await file.arrayBuffer());
  signature(bytes, ext);
  try {
    signal.throwIfAborted();
    let blob: Blob;
    if (ext === "pdf") blob = await (await import("./visual")).pdf(job, bytes);
    else if (ext === "docx" || ext === "xlsx")
      blob = await (await import("./office")).office(job, bytes, ext);
    else if (ext === "xls")
      blob = await (await import("./xls")).xls(job, bytes);
    else {
      await job.tick({ stage: "read", unit: "image", done: 0, total: 1 });
      blob = await (
        await import("./visual")
      ).image(
        job,
        new Blob([bytesOf(bytes)], { type: formats[ext] }),
        {
          unit: "image",
          index: 1,
        },
        true,
      );
    }
    if (!Object.keys(job.summary.counts).length) throw Error("none");
    await job.tick({ stage: "verify" });
    signature(new Uint8Array(await blob.slice(0, 12).arrayBuffer()), ext);
    signal.throwIfAborted();
    return { blob, summary: job.summary, name: outputName(file.name) };
  } finally {
    job.stop();
  }
}
