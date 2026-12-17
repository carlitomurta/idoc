// Own the nested worker so cancellation also interrupts model initialization.
importScripts("/engine/tesseract.min.js");
const base = self.location.origin + "/engine";
function fail() {
  self.postMessage(null);
}
let worker;
self.onmessage = async ({ data }) => {
  try {
    worker ??= await Tesseract.createWorker(["eng", "por"], 1, {
      workerPath: base + "/worker.min.js",
      workerBlobURL: false,
      langPath: base,
      corePath: base,
      cacheMethod: "none",
      errorHandler: fail,
    });
    const result = await worker.recognize(data, {}, { blocks: true });
    let line = 0;
    const words =
      result.data.blocks?.flatMap((b) =>
        b.paragraphs.flatMap((p) =>
          p.lines.flatMap((l) => {
            line++;
            return l.words.map(({ text, confidence, bbox }) => ({
              text,
              confidence,
              bbox,
              line,
            }));
          }),
        ),
      ) ?? [];
    self.postMessage(words);
  } catch {
    fail();
  }
};
