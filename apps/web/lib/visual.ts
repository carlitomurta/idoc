import { columnLabels, formImage } from "./form";
import { isFieldLabel } from "@idoc/rules";
import { bytesOf, type Job, type Location, type Word } from "./job";
function encode(canvas: HTMLCanvasElement, type = "image/png") {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob && blob.type === type ? resolve(blob) : reject(Error("export")),
      type,
      0.96,
    ),
  );
}
function surface(width: number, height: number) {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx || !width || !height || c.width !== width || c.height !== height)
    throw Error("resources");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, width, height);
  return ctx;
}
export function uncertain(words: Word[]) {
  return words.some((w) => !(w.confidence >= 90));
}
function blur(ctx: CanvasRenderingContext2D, word: Word, yellow: boolean) {
  const { x0, y0, x1, y1 } = word.bbox;
  const margin = Math.max(2, Math.ceil((y1 - y0) * 0.12));
  const x = Math.max(0, x0 - margin),
    y = Math.max(0, y0 - margin);
  const width = Math.min(ctx.canvas.width, x1 + margin) - x,
    height = Math.min(ctx.canvas.height, y1 + margin) - y;
  if (width <= 0 || height <= 0) throw Error("unsafe");
  const patch = ctx.getImageData(x, y, width, height);
  const scratch = new Uint8ClampedArray(patch.data.length);
  const radius = Math.max(3, Math.ceil(height * 0.4));
  // Sliding windows keep blur linear in the number of pixels on touch devices.
  function pass(
    src: Uint8ClampedArray,
    dst: Uint8ClampedArray,
    lines: number,
    length: number,
    stride: number,
    step: number,
  ) {
    for (let row = 0; row < lines; row++)
      for (let channel = 0; channel < 3; channel++) {
        const base = row * stride + channel;
        let sum = 0,
          lo = 0,
          hi = 0;
        for (let i = 0; i < length; i++) {
          while (hi < length && hi <= i + radius)
            sum += src[base + hi++ * step];
          while (lo < i - radius) sum -= src[base + lo++ * step];
          dst[base + i * step] = sum / (hi - lo);
        }
      }
  }
  for (let i = 0; i < 2; i++) {
    pass(patch.data, scratch, height, width, width * 4, 4);
    pass(scratch, patch.data, width, height, 4, width * 4);
  }
  ctx.putImageData(patch, x, y);
  if (yellow) {
    ctx.fillStyle = "rgba(255,211,25,.67)";
    ctx.fillRect(x, y, width, height);
  }
}
// Keep words in reading order. A label can refer to the line directly below it
// only when the two left edges and the vertical gap agree with the font size.
export function layout(words: Word[]) {
  let text = "";
  let first = words[0];
  let lineStart = 0;
  const offsets = words.map((word, i) => {
    const prev = words[i - 1];
    if (prev) {
      const height = Math.max(
        first.bbox.y1 - first.bbox.y0,
        word.bbox.y1 - word.bbox.y0,
        1,
      );
      const gap = word.bbox.y0 - first.bbox.y1;
      const nextLine = word.line !== prev.line || word.bbox.y0 >= prev.bbox.y1;
      const column = word.bbox.x0 - prev.bbox.x1 > 12 * height;
      if (nextLine || column) {
        const stacked =
          nextLine &&
          gap >= -height * 0.25 &&
          gap <= height * 2 &&
          Math.abs(word.bbox.x0 - first.bbox.x0) <= height * 2 &&
          isFieldLabel(text.slice(lineStart));
        text += stacked ? " " : "\n";
        first = word;
        lineStart = text.length;
      } else text += " ";
    }
    const start = text.length;
    text += word.text;
    return { word, start, end: text.length };
  });
  return { text, offsets };
}
async function readForm(job: Job, pixels: ImageData) {
  const { width, height } = pixels;
  const scale = Math.max(width, height) <= 1600 ? 2 : 1;
  const copy = surface(width * scale, height * scale);
  let input: Blob;
  try {
    copy.putImageData(pixels, 0, 0);
    if (scale > 1)
      copy.drawImage(
        copy.canvas,
        0,
        0,
        width,
        height,
        0,
        0,
        width * scale,
        height * scale,
      );
    input = await encode(copy.canvas);
  } finally {
    copy.canvas.width = 0;
  }
  const words = await job.recognize(input);
  for (const { bbox } of words) {
    bbox.x0 = Math.floor(bbox.x0 / scale);
    bbox.y0 = Math.floor(bbox.y0 / scale);
    bbox.x1 = Math.ceil(bbox.x1 / scale);
    bbox.y1 = Math.ceil(bbox.y1 / scale);
  }
  return words;
}
async function redact(
  job: Job,
  ctx: CanvasRenderingContext2D,
  where: Location,
  nativeText = "",
) {
  const expected = job.scan(nativeText);
  const form = formImage(ctx);
  if (form === "blank") {
    if (expected.length) throw Error("ocr");
    return false;
  }
  const words = form
    ? await readForm(job, form)
    : await job.recognize(await encode(ctx.canvas));
  if (!words.length) throw Error("ocr");
  const { text, offsets } = layout(words);
  const hits = job.scan(text, columnLabels(offsets, text));
  // A readable PDF layer can reveal fields that OCR missed.
  for (const field of new Set(expected.map((h) => h.field))) {
    if (
      hits.filter((h) => h.field === field).length <
      expected.filter((h) => h.field === field).length
    )
      throw Error("ocr");
  }
  let cursor = 0;
  const patches = new Map<Word, boolean>();
  for (const h of hits) {
    while (cursor < offsets.length && offsets[cursor].end <= h.start) cursor++;
    const group: Word[] = [];
    for (let i = cursor; i < offsets.length && offsets[i].start < h.end; i++)
      group.push(offsets[i].word);
    if (!group.length) throw Error("unsafe");
    const low = uncertain(group);
    for (const word of group) patches.set(word, low || !!patches.get(word));
    job.record(h, where, low || h.review);
  }
  for (const [word, low] of patches) blur(ctx, word, low);
  return hits.length > 0;
}
export async function image(
  job: Job,
  blob: Blob,
  where: Location,
  standalone = false,
) {
  job.signal.throwIfAborted();
  const bitmap = await createImageBitmap(blob);
  const ctx = surface(bitmap.width, bitmap.height);
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  try {
    const changed = await redact(job, ctx, where);
    if (!changed) return blob;
    if (standalone) await job.tick({ stage: "write" });
    const edited = await encode(ctx.canvas, blob.type);
    const check = await createImageBitmap(edited);
    const sameSize =
      check.width === ctx.canvas.width && check.height === ctx.canvas.height;
    check.close();
    if (!sameSize) throw Error("export");
    return edited;
  } finally {
    ctx.canvas.width = 0;
  }
}
export async function pdf(job: Job, bytes: Uint8Array) {
  const [{ getDocument, GlobalWorkerOptions }, { PDFDocument }] =
    await Promise.all([import("pdfjs-dist"), import("pdf-lib")]);
  GlobalWorkerOptions.workerSrc = "/engine/pdf.worker.min.mjs";
  const root = location.origin + "/engine/";
  job.signal.throwIfAborted();
  const task = getDocument({
    data: bytes,
    stopAtErrors: true,
    wasmUrl: root + "wasm/",
    standardFontDataUrl: root + "standard_fonts/",
    cMapUrl: root + "cmaps/",
    cMapPacked: true,
  });
  const cancel = () => {
    void task.destroy();
  };
  job.signal.addEventListener("abort", cancel, { once: true });
  try {
    const doc = await task.promise;
    const output = await PDFDocument.create();
    const batch = matchMedia("(max-width: 700px)").matches ? 2 : 4;
    for (let start = 0; start < doc.numPages; start += batch) {
      for (let i = start; i < Math.min(start + batch, doc.numPages); i++) {
        await job.tick({
          stage: "read",
          unit: "page",
          done: i,
          total: doc.numPages,
          batch,
        });
        const page = await doc.getPage(i + 1);
        const size = page.getViewport({ scale: 1 });
        const view = page.getViewport({
          scale: Math.min(2.5, 3200 / Math.max(size.width, size.height)),
        });
        const ctx = surface(Math.ceil(view.width), Math.ceil(view.height));
        try {
          const render = page.render({ canvas: ctx.canvas, viewport: view });
          const stop = () => render.cancel();
          job.signal.addEventListener("abort", stop, { once: true });
          try {
            await render.promise;
          } finally {
            job.signal.removeEventListener("abort", stop);
          }
          const text = (await page.getTextContent()).items
            .map((item) =>
              "str" in item ? item.str + (item.hasEOL ? "\n" : "") : "",
            )
            .join("");
          await redact(job, ctx, { unit: "page", index: i + 1 }, text);
          job.signal.throwIfAborted();
          const img = await output.embedJpg(
            await (await encode(ctx.canvas, "image/jpeg")).arrayBuffer(),
          );
          output
            .addPage([size.width, size.height])
            .drawImage(img, { width: size.width, height: size.height });
        } finally {
          page.cleanup();
          ctx.canvas.width = 0;
        }
      }
    }
    await job.tick({ stage: "write" });
    const result = await output.save();
    if ((await PDFDocument.load(result)).getPageCount() !== doc.numPages)
      throw Error("export");
    return new Blob([bytesOf(result)], { type: "application/pdf" });
  } catch (error) {
    if (error instanceof Error && error.name === "PasswordException")
      throw Error("protected");
    throw error;
  } finally {
    job.signal.removeEventListener("abort", cancel);
    await task.destroy();
  }
}
