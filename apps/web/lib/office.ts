import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { masked, type Match } from "@idoc/rules";
import { type Job, type Location, formats, bytesOf, signature } from "./job";
import { image } from "./visual";

function xml(bytes: Uint8Array) {
  const source = strFromU8(bytes);
  if (/<!DOCTYPE|<!ENTITY/i.test(source)) throw Error("unsafe");
  const doc = new DOMParser().parseFromString(source, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw Error("unreadable");
  return doc;
}
function elements(node: Document | Element, name: string) {
  return Array.from(node.getElementsByTagNameNS("*", name));
}
function change(nodes: Element[], hits: Match[]) {
  let start = 0;
  for (const node of nodes) {
    const text = node.textContent ?? "";
    const end = start + text.length;
    let out = "",
      offset = 0;
    for (const h of hits) {
      if (h.end <= start || h.start >= end) continue;
      if (h.start >= start)
        out += text.slice(offset, h.start - start) + "[" + h.field + "]";
      offset = Math.min(text.length, h.end - start);
    }
    if (offset) node.textContent = out + text.slice(offset);
    start = end;
  }
}
function replace(job: Job, nodes: Element[], where?: Location) {
  const hits = job.scan(nodes.map((n) => n.textContent).join(""));
  if (hits.length) {
    change(nodes, hits);
    if (where) for (const h of hits) job.record(h, where);
  }
  return hits;
}
function save(doc: Document) {
  return strToU8(new XMLSerializer().serializeToString(doc));
}
// A saved thumbnail is a snapshot of the unedited document.
function removePreview(files: Record<string, Uint8Array>) {
  const rels = xml(files["_rels/.rels"]);
  const types = xml(files["[Content_Types].xml"]);
  for (const rel of elements(rels, "Relationship")) {
    if (!rel.getAttribute("Type")?.endsWith("/thumbnail")) continue;
    const path = rel.getAttribute("Target")?.replace(/^\//, "");
    if (!path || !/^docProps\/thumbnail\.\w+$/i.test(path))
      throw Error("unsafe");
    delete files[path];
    rel.remove();
    for (const item of elements(types, "Override"))
      if (item.getAttribute("PartName") === "/" + path) item.remove();
    files["_rels/.rels"] = save(rels);
    files["[Content_Types].xml"] = save(types);
  }
}
function ensureNoLeaks(job: Job, doc: Document) {
  for (const el of elements(doc, "*")) {
    if (
      el.children.length === 0 &&
      el.textContent &&
      el.textContent
        .split(
          /\[(?:cpf|cnpj|email|telefone|ip|iban|ssn|prontuario|personalizado|rg|registro_academico|data_de_nascimento|usuario|senha|credencial)\]/g,
        )
        .some((part) => part && job.scan(part).length)
    )
      throw Error("unsafe");
    for (const a of Array.from(el.attributes)) {
      if (
        [
          "href",
          "Target",
          "title",
          "descr",
          "author",
          "name",
          "tooltip",
          "val",
        ].includes(a.localName) &&
        job.scan(decodeSafe(a.value)).length
      )
        throw Error("unsafe");
    }
  }
}
function decodeSafe(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
async function sheet(
  job: Job,
  doc: Document,
  index: number,
  strings: Match[][],
) {
  const cells = elements(doc, "c");
  for (let i = 0; i < cells.length; i++) {
    if (i % 256 === 0)
      await job.tick({
        stage: "read",
        unit: "cell",
        done: i,
        total: cells.length,
        batch: 256,
      });
    const c = cells[i],
      kind = c.getAttribute("t"),
      value = elements(c, "v")[0];
    const where: Location = {
      unit: "sheet",
      index,
      cell: c.getAttribute("r") ?? String(i + 1),
    };
    const formula = elements(c, "f")[0];
    if (formula) {
      if (
        job.scan(formula.textContent ?? "").length ||
        job.scan(value?.textContent ?? "").length
      )
        throw Error("formula");
      continue;
    }
    if (kind === "s") {
      const hits = strings[Number(value?.textContent)];
      if (!hits) throw Error("unreadable");
      for (const h of hits) job.record(h, where);
    } else if (kind === "inlineStr") replace(job, elements(c, "t"), where);
    else if (value) {
      const text = value.textContent ?? "";
      const hits = job.scan(text);
      if (hits.length) {
        c.setAttribute("t", "str");
        value.textContent = masked(text, hits);
        for (const hit of hits) job.record(hit, where);
      }
    }
  }
}

export async function office(
  job: Job,
  bytes: Uint8Array,
  ext: "docx" | "xlsx",
) {
  let expanded = 0;
  const names = new Set<string>();
  const files = unzipSync(bytes, {
    filter: (entry) => {
      const path = entry.name.toLowerCase();
      if (
        names.has(path) ||
        path.includes("..") ||
        path.startsWith("/") ||
        path.includes("\\")
      )
        throw Error("unsafe");
      names.add(path);
      expanded += entry.originalSize;
      // Bound allocation before inflating untrusted archives.
      if (expanded > 128 * 1024 * 1024 || names.size > 20000)
        throw Error("resources");
      if (
        /vbaproject|activex|embeddings\/|externallinks\/|_xmlsignatures|\.bin$|\.vml$|\.emf$|\.wmf$|\.svg$/.test(
          path,
        )
      )
        throw Error("unsafe");
      return true;
    },
  });
  const main = ext === "docx" ? "word/document.xml" : "xl/workbook.xml";
  if (!files[main] || !files["[Content_Types].xml"] || !files["_rels/.rels"])
    throw Error("format");
  const root = xml(files[main]).documentElement.localName;
  if (root !== (ext === "docx" ? "document" : "workbook"))
    throw Error("format");
  removePreview(files);
  const keys = Object.keys(files);
  if (
    keys.some(
      (key) =>
        /\.(?:png|jpe?g|webp|gif|bmp|tiff?)$/i.test(key) &&
        !key.includes("/media/"),
    )
  )
    throw Error("embedded");
  const media = keys.filter((k) => /\/media\/[^/]+$/i.test(k));
  const shared = "xl/sharedStrings.xml";
  const strings: Match[][] = [];
  if (files[shared]) {
    const doc = xml(files[shared]);
    const items = elements(doc, "si");
    for (let i = 0; i < items.length; i++) {
      if (i % 256 === 0)
        await job.tick({
          stage: "read",
          unit: "section",
          done: i,
          total: items.length,
          batch: 256,
        });
      strings.push(replace(job, elements(items[i], "t")));
    }
    files[shared] = save(doc);
  }
  let section = 0;
  for (const path of keys) {
    job.signal.throwIfAborted();
    if (!/\.(xml|rels)$/i.test(path)) continue;
    const doc = xml(files[path]);
    if (
      elements(doc, "del").length ||
      elements(doc, "moveFrom").length ||
      elements(doc, "delText").length ||
      elements(doc, "moveTo").length ||
      elements(doc, "ins").length
    )
      throw Error("revision");
    if (elements(doc, "altChunk").length || elements(doc, "oleObject").length)
      throw Error("unsafe");
    if (path.endsWith(".rels")) {
      for (const rel of elements(doc, "Relationship")) {
        if (
          rel.getAttribute("TargetMode") === "External" &&
          !rel.getAttribute("Type")?.endsWith("/hyperlink")
        )
          throw Error("unsafe");
      }
    }
    if (
      path.startsWith("word/") ||
      path.startsWith("xl/drawings/") ||
      path.startsWith("xl/comments")
    ) {
      const paragraphs = elements(doc, "p");
      for (let i = 0; i < paragraphs.length; i++) {
        if (i % 64 === 0)
          await job.tick({
            stage: "read",
            unit: "section",
            done: i,
            total: paragraphs.length,
            batch: 64,
          });
        const p = paragraphs[i];
        const nodes = elements(p, "t").filter((n) => {
          let parent = n.parentElement;
          while (parent && parent.localName !== "p")
            parent = parent.parentElement;
          return parent === p;
        });
        replace(job, nodes, { unit: "section", index: ++section });
      }
      if (paragraphs.length) files[path] = save(doc);
    }
    const worksheet = path.match(/^xl\/worksheets\/sheet(\d+)\.xml$/);
    if (doc.documentElement.localName === "worksheet" && !worksheet)
      throw Error("unsafe");
    if (worksheet) {
      await sheet(job, doc, Number(worksheet[1]), strings);
      files[path] = save(doc);
    }
  }
  for (let i = 0; i < media.length; i++) {
    const path = media[i];
    const ext = path.split(".").pop()?.toLowerCase();
    if (ext !== "png" && ext !== "jpg" && ext !== "jpeg" && ext !== "webp")
      throw Error("embedded");
    await job.tick({
      stage: "read",
      unit: "image",
      done: i,
      total: media.length,
    });
    signature(files[path], ext);
    const edited = await image(
      job,
      new Blob([bytesOf(files[path])], { type: formats[ext] }),
      { unit: "image", index: i + 1 },
    );
    files[path] = new Uint8Array(await edited.arrayBuffer());
  }
  if (
    ext === "xlsx" &&
    !keys.some((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k))
  )
    throw Error("unreadable");
  await job.tick({ stage: "write" });
  const out = zipSync(files, { level: 3 });
  const reopened = unzipSync(out);
  if (Object.keys(reopened).length !== keys.length) throw Error("export");
  for (const path of keys) {
    if (!reopened[path]) throw Error("export");
    if (/\.(xml|rels)$/i.test(path)) ensureNoLeaks(job, xml(reopened[path]));
  }
  return new Blob([bytesOf(out)], { type: formats[ext] });
}
