import { numericLabel, type ColumnLabel } from "@idoc/rules";
import type { Word } from "./job";

// Find both axes before erasing anything. Otherwise every crossing splits a
// vertical border into fragments, which can look like letters in short rows.
type GridLine = [start: number, end: number, step: number];
function findLines(
  data: Uint8ClampedArray,
  length: number,
  count: number,
  step: number,
  stride: number,
  minimum: number,
  horizontal?: Set<number>,
) {
  const lines: GridLine[] = [];
  for (let row = 0; row < count; row++) {
    const base = row * stride;
    let start = 0;
    for (let i = 0; i <= length; i++) {
      if (i < length && data[base + i * step] < 185) continue;
      const bounded =
        i - start > 2 && horizontal?.has(start) && horizontal.has(i - 1);
      if (bounded || i - start >= minimum) {
        // Sample away from intersections to distinguish grid lines from bold glyphs.
        const thin = [0.25, 0.5, 0.75].some((fraction) => {
          const p = base + (start + Math.floor((i - start) * fraction)) * step;
          return (
            (row < 3 || data[p - 3 * stride] >= 185) &&
            (row + 3 >= count || data[p + 3 * stride] >= 185)
          );
        });
        if (thin || i - start > length * 0.35)
          lines.push([base + start * step, base + i * step, step]);
      }
      start = i + 1;
    }
  }
  return lines;
}

export function formImage(ctx: CanvasRenderingContext2D) {
  const { width, height } = ctx.canvas;
  // Scan strips to avoid an extra full-size pixel buffer on ordinary scans.
  let dark = 0,
    blank = true,
    lightRules = 0,
    darkRules = 0;
  const minimum = Math.max(100, Math.ceil(width * 0.4));
  for (let y = 0; y < height; y += 256) {
    const { data } = ctx.getImageData(0, y, width, Math.min(256, height - y));
    let lightRun = 0,
      darkRun = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (i % (width * 4) === 0) lightRun = darkRun = 0;
      const sum = data[i] + data[i + 1] + data[i + 2];
      if (sum < 765) blank = false;
      if (sum < 384) dark++;
      // Mid-tone borders can contrast with either light or dark paper.
      darkRun = sum < 555 ? darkRun + 1 : 0;
      lightRun = sum > 210 ? lightRun + 1 : 0;
      if (darkRun === minimum) darkRules++;
      if (lightRun === minimum) lightRules++;
    }
  }
  if (blank) return "blank";
  const invert = dark > width * height * 0.65;
  const grid = (invert ? lightRules : darkRules) >= 2;
  if (!grid && !invert) return;
  const pixels = ctx.getImageData(0, 0, width, height);
  const { data } = pixels;
  for (let i = 0; i < data.length; i += 4) {
    const gray = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    data[i] = data[i + 1] = data[i + 2] = invert ? 255 - gray : gray;
  }
  if (grid) {
    const rows = findLines(data, width, height, 4, width * 4, 65);
    const borders = new Set(
      rows.flatMap(([start]) => {
        // Rasterized corners can extend one pixel beyond the horizontal rule.
        const y = Math.floor(start / (width * 4));
        return [y - 1, y, y + 1];
      }),
    );
    const columns = findLines(data, height, width, width * 4, 4, 32, borders);
    for (const [start, end, step] of rows.concat(columns))
      for (let p = start; p < end; p += step)
        data[p] = data[p + 1] = data[p + 2] = 255;
  }
  return pixels;
}

// A row of labels may be followed by a row of values, with unrelated cells in between.
export function columnLabels(
  offsets: { word: Word; start: number; end: number }[],
  text: string,
) {
  const columns: ColumnLabel[] = [];
  const candidates: {
    field: ColumnLabel["field"];
    box: Word["bbox"];
    minY: number;
  }[] = [];
  for (let i = 0; i < offsets.length; i++) {
    const { word, start } = offsets[i];
    if (!/\p{L}/u.test(word.text)) continue;
    for (let j = i; j < Math.min(i + 4, offsets.length); j++) {
      const last = offsets[j];
      if (last.word.line !== word.line || last.word.bbox.y0 >= word.bbox.y1)
        break;
      const field = numericLabel(text.slice(start, last.end));
      if (!field) continue;
      const next = offsets[j + 1]?.word;
      const height = word.bbox.y1 - word.bbox.y0;
      if (
        next &&
        next.line === word.line &&
        next.bbox.y0 < word.bbox.y1 &&
        next.bbox.x0 - last.word.bbox.x1 < 2 * height &&
        /\d/.test(next.text)
      )
        break;
      // Small OCR boxes on consecutive lines can overlap by a few pixels.
      candidates.push({
        field,
        box: word.bbox,
        minY: word.bbox.y1 - height * 0.25,
      });
      i = j;
      break;
    }
  }
  if (!candidates.length) return columns;
  const values = offsets
    .filter((o) => /\d/.test(o.word.text))
    .sort((a, b) => a.word.bbox.y0 - b.word.bbox.y0);
  let from = 0;
  for (const { field, box, minY } of candidates.sort(
    (a, b) => a.minY - b.minY,
  )) {
    const h = box.y1 - box.y0;
    while (from < values.length && values[from].word.bbox.y0 < minY) from++;
    for (let j = from; j < values.length; j++) {
      const value = values[j];
      if (value.word.bbox.y0 - box.y1 > 2 * h) break;
      if (Math.abs(value.word.bbox.x0 - box.x0) > 1.5 * h) continue;
      columns.push({ field, start: value.start });
      break;
    }
  }
  return columns;
}
