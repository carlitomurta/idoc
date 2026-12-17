import { copyFileSync, cpSync, mkdirSync, readdirSync } from "node:fs";
const dest = "public/engine/";
mkdirSync(dest, { recursive: true });
function copy(pkg, name) {
  copyFileSync("node_modules/" + pkg + "/" + name, dest + name);
}
for (const name of [
  "worker.min.js",
  "tesseract.min.js",
  "worker.min.js.LICENSE.txt",
  "tesseract.min.js.LICENSE.txt",
])
  copy("tesseract.js/dist", name);
for (const name of readdirSync("node_modules/tesseract.js-core"))
  if (name.endsWith("lstm.wasm.js")) copy("tesseract.js-core", name);
for (const lang of ["eng", "por"])
  copy(
    "@tesseract.js-data/" + lang + "/4.0.0_best_int",
    lang + ".traineddata.gz",
  );
copy("pdfjs-dist/build", "pdf.worker.min.mjs");
for (const dir of ["wasm", "standard_fonts", "cmaps"])
  cpSync("node_modules/pdfjs-dist/" + dir, dest + dir, { recursive: true });
