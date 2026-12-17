import { test, expect, type Page } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { unzipSync, strFromU8, strToU8, zipSync } from "fflate";
import * as CFB from "cfb";
import { readFile } from "node:fs/promises";
const pick = (page: Page) => page.locator("input[type=file]");
const run = (page: Page) =>
  page.getByRole("button", { name: "Analyze file", exact: true }).click();
async function fits(page: Page) {
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth &&
        [
          ...document.querySelectorAll("[role=dialog],main,header,footer"),
        ].every((el) => el.scrollWidth <= el.clientWidth + 1),
    ),
  ).toBe(true);
}
async function literal(page: Page, value: string) {
  await page.getByText("Add rule").click();
  await page.getByPlaceholder("Value to mask").last().fill(value);
}
async function download(page: Page) {
  await expect(page.locator("[download],.error")).toBeVisible();
  if (await page.locator(".error").count())
    throw Error(await page.locator(".error").innerText());
  const result = page.waitForEvent("download");
  await page.locator("[download]").click();
  const d = await result;
  expect(d.suggestedFilename()).toContain("-redacted.");
  return readFile(await d.path());
}
async function drawing(page: Page, format: string) {
  return Buffer.from(
    await page.evaluate((type) => {
      const c = document.createElement("canvas");
      c.width = 1200;
      c.height = 240;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, 1200, 240);
      ctx.font = "bold 72px Arial";
      ctx.fillStyle = "black";
      ctx.fillText("PRIVATE  SAMPLE  123", 65, 141);
      return c.toDataURL(type, 0.98).split(",")[1];
    }, format),
    "base64",
  );
}
test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".counter")).not.toContainText("Loading");
});
test("layout, themes, languages, about, contacts, keyboard and mobile", async ({
  page,
}) => {
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await fits(page);
  }
  await expect(page.locator("footer a")).toHaveCount(5);
  await expect(
    page.getByRole("link", { name: "View source on GitHub" }),
  ).toHaveAttribute("href", "https://github.com/carlitomurta/idoc");
  await page.setViewportSize({ width: 360, height: 720 });
  await page.getByLabel("Switch to Portuguese").click();
  await page.getByLabel("Alternar tema").click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.getByText("Sobre o projeto").click();
  await expect(page.getByRole("dialog")).toContainText("Daylight Transport");
  await fits(page);
  await page.keyboard.press("Escape");
  await pick(page).setInputFiles("tests/fixtures/order.docx");
  await expect(page.getByText("Credenciais", { exact: true })).toBeVisible();
  await page.getByText("Adicionar regra").click();
  await fits(page);
  await page.getByText("LGPD").click();
  await page.getByPlaceholder("Valor para ocultar").fill("Order 112");
  await page.getByText("Analisar arquivo").click();
  await expect(page.getByText("Baixar")).toBeVisible();
  await fits(page);
});
test("unsupported and oversized files clear, drop recovers, errors stay open", async ({
  page,
}) => {
  await pick(page).setInputFiles({
    name: "a.exe",
    mimeType: "text/plain",
    buffer: Buffer.from("abc"),
  });
  await expect(page.locator(".error")).toContainText("Unsupported");
  await pick(page).setInputFiles({
    name: "big.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.alloc(4000001),
  });
  await expect(page.locator(".error")).toContainText("exceeds");
  expect(await pick(page).inputValue()).toBe("");
  const bytes = await readFile("tests/fixtures/order.docx");
  await page.locator(".drop").evaluate((drop, b64) => {
    const dt = new DataTransfer();
    dt.items.add(
      new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], "a.docx"),
    );
    drop.dispatchEvent(
      new DragEvent("drop", { dataTransfer: dt, bubbles: true }),
    );
  }, bytes.toString("base64"));
  await run(page);
  await expect(page.locator(".error")).toContainText("Select a profile");
  await literal(page, "ABSENT");
  await run(page);
  await expect(page.locator(".error")).toContainText("No matches");
  await page.locator("select").selectOption("regex");
  await page.getByPlaceholder("Pattern").fill("[");
  await run(page);
  await expect(page.locator(".error")).toContainText("Rule 1");
  await page.getByPlaceholder("Pattern").fill("Order [0-9]+");
  await run(page);
  await download(page);
  await page.getByLabel("Discard and start again").click();
  await expect(page.getByText("Choose file")).toBeVisible();
});
for (const name of [
  "order.docx",
  "order.xlsx",
  "order.xls",
  "picture.docx",
  "picture.xlsx",
]) {
  test("Office export " + name, async ({ page }) => {
    const traffic: string[] = [];
    page.on("request", (r) => traffic.push(r.url() + " " + r.postData()));
    await pick(page).setInputFiles("tests/fixtures/" + name);
    await page.getByText("LGPD").click();
    if (name.startsWith("picture.")) await literal(page, "PRIVATE");
    if (name === "order.docx") await literal(page, "buyer@example.com");
    await run(page);
    const file = await download(page);
    if (name.endsWith(".xls")) {
      const workbook = CFB.find(
        CFB.read(file, { type: "buffer" }),
        "Workbook",
      )!;
      expect(
        Buffer.from(workbook.content).includes(
          Buffer.from("[email]", "utf16le"),
        ),
      ).toBe(true);
      expect(
        Buffer.from(workbook.content).includes(Buffer.from("buyer@")),
      ).toBe(false);
    } else {
      const doc = unzipSync(file);
      const text = Object.keys(doc)
        .filter((k) => k.endsWith(".xml"))
        .map((k) => strFromU8(doc[k]))
        .join(" ");
      expect(text).not.toContain("buyer@");
      expect(text).toContain("[email]");
      expect(text).toContain("Order 112");
      if (name.endsWith("docx")) {
        expect(text).toContain("[cpf]");
        expect(text).not.toContain("[personalizado]");
        expect(doc["docProps/thumbnail.jpeg"]).toBeUndefined();
        await expect(page.locator(".warning")).toContainText("Section 2");
        expect(text).not.toContain("123.456.789-00");
      } else {
        expect(text).toContain("A2+1");
        expect(text).toContain("hidden");
      }
      if (name.startsWith("picture.")) {
        const old = unzipSync(await readFile("tests/fixtures/" + name));
        const key = Object.keys(doc).find((k) => k.includes("/media/"))!;
        expect(doc[key]).not.toEqual(old[key]);
        if (name.endsWith("xlsx"))
          expect(doc["xl/drawings/drawing1.xml"]).toEqual(
            old["xl/drawings/drawing1.xml"],
          );
        else {
          const extents = (bytes: Uint8Array) =>
            strFromU8(bytes).match(/<wp:extent [^>]+>/g);
          expect(extents(doc["word/document.xml"])).toEqual(
            extents(old["word/document.xml"]),
          );
        }
      }
    }
    expect(traffic.join(" ")).not.toMatch(
      /buyer@|PRIVATE|order\.docx|123\.456\.789|picture\.docx/,
    );
    await fits(page);
  });
}
test("tracked changes, cached formula matches and XLS drawings block export", async ({
  page,
}) => {
  for (const [name, part, from, to, message] of [
    [
      "order.docx",
      "word/document.xml",
      "<w:body>",
      "<w:body><w:p><w:del><w:r><w:delText>buyer@example.com</w:delText></w:r></w:del></w:p>",
      "tracked changes",
    ],
    [
      "order.xlsx",
      "xl/worksheets/sheet1.xml",
      "<f>A2+1</f><v></v>",
      "<f>A2+1</f><v>12345678900</v>",
      "formula",
    ],
    ["order.xls", "", "", "", "embedded image"],
  ]) {
    const original = await readFile("tests/fixtures/" + name);
    let buffer: Buffer;
    if (part) {
      const doc = unzipSync(original);
      expect(strFromU8(doc[part])).toContain(from);
      doc[part] = strToU8(strFromU8(doc[part]).replace(from, to));
      buffer = Buffer.from(zipSync(doc));
    } else {
      const book = CFB.read(original, { type: "buffer" });
      const stream = CFB.find(book, "Workbook")!;
      // Mark the second record as a drawing group to exercise the unsupported-record guard.
      const offset = 4 + Buffer.from(stream.content).readUInt16LE(2);
      stream.content[offset] = 0xeb;
      stream.content[offset + 1] = 0;
      buffer = Buffer.from(CFB.write(book, { type: "buffer" }));
    }
    await pick(page).setInputFiles({
      name,
      mimeType: "application/octet-stream",
      buffer,
    });
    await page.getByText("LGPD").click();
    const sent = page.waitForRequest((r) => r.url().endsWith("/api/events"));
    await run(page);
    await expect(page.locator(".error")).toContainText(message);
    expect((await sent).postDataJSON()).toEqual({ code: "unsafe" });
    await expect(page.locator("[download]")).toHaveCount(0);
    await page.keyboard.press("Escape");
  }
});
test("cancellation never emits an event, including late results", async ({
  page,
}) => {
  const events: string[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/events")) events.push(r.postData()!);
  });
  const buffer = await drawing(page, "image/png");
  await page.route("**/recognize.js", async (r) => {
    await new Promise((resolve) => setTimeout(resolve, 700));
    await r.continue().catch(() => {});
  });
  for (const method of ["escape", "close", "outside", "button"]) {
    await pick(page).setInputFiles({
      name: "a.png",
      mimeType: "image/png",
      buffer,
    });
    await literal(page, "PRIVATE");
    await run(page);
    await expect(page.getByRole("progressbar")).toBeVisible();
    if (method === "escape") await page.keyboard.press("Escape");
    if (method === "close")
      await page.getByRole("button", { name: "Close", exact: true }).click();
    if (method === "outside") await page.mouse.click(4, 4);
    if (method === "button")
      await page.getByText("Cancel analysis", { exact: true }).click();
    await expect(
      page.getByText("Analysis cancelled.", { exact: false }),
    ).toBeVisible();
  }
  await expect(page.locator("[download]")).toHaveCount(0);
  expect(events).toEqual([]);
});
test("cancel during image export, then ignore the late encoder callback", async ({
  page,
}) => {
  const events: string[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/events")) events.push(r.postData()!);
  });
  const buffer = await drawing(page, "image/png");
  await page.evaluate(() => {
    const encode = HTMLCanvasElement.prototype.toBlob;
    let calls = 0;
    HTMLCanvasElement.prototype.toBlob = function (callback, ...args) {
      if (++calls === 2) {
        window.addEventListener(
          "release-encoder",
          () => encode.call(this, callback, ...args),
          { once: true },
        );
      } else encode.call(this, callback, ...args);
    };
  });
  await pick(page).setInputFiles({
    name: "check.png",
    mimeType: "image/png",
    buffer,
  });
  await literal(page, "PRIVATE");
  await run(page);
  await expect(page.getByText("Building edited copy…")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByText("Choose file")).toBeFocused();
  await pick(page).setInputFiles("tests/fixtures/order.docx");
  await page.evaluate(() => {
    window.dispatchEvent(new Event("release-encoder"));
  });
  await expect(page.getByRole("dialog")).toContainText("order.docx");
  await expect(page.locator(".rules input[type=text]")).toHaveCount(0);
  await page.getByText("LGPD").click();
  await run(page);
  await download(page);
  await expect.poll(() => events.length).toBe(1);
  expect(JSON.parse(events[0])).toHaveProperty("id");
});
test("real local OCR changes only the matching area", async ({ page }) => {
  for (const fmt of ["png", "jpeg", "webp"]) {
    const mimeType = "image/" + fmt,
      buffer = await drawing(page, mimeType);
    await pick(page).setInputFiles({ name: "a." + fmt, mimeType, buffer });
    await literal(page, "private");
    await run(page);
    const result = await download(page);
    const count = await page.evaluate(async (b64) => {
      const img = await createImageBitmap(
        new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]),
      );
      const c = document.createElement("canvas");
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      return [65, 495].map(
        (x) =>
          ctx
            .getImageData(x, 70, 235, 80)
            .data.filter((v, i) => i % 4 === 0 && v < 50).length,
      );
    }, result.toString("base64"));
    expect(count[0]).toBeLessThan(100);
    expect(count[1]).toBeGreaterThan(500);
    await page.getByLabel("Discard and start again").click();
  }
});
test("51-page PDF, blank pages and final batch", async ({ page }) => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  for (let i = 0; i < 51; i++) doc.addPage([520, 140]);
  doc
    .getPage(50)
    .drawText("PRIVATE  SAMPLE  123", { x: 24, y: 58, font, size: 32 });
  await pick(page).setInputFiles({
    name: "order.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await doc.save()),
  });
  await literal(page, "PRIVATE");
  await run(page);
  const output = await PDFDocument.load(await download(page));
  expect(output.getPageCount()).toBe(51);
  expect(output.getPage(50).node.Resources()?.toString()).toContain("XObject");
});
test("scanned and mixed PDF pages survive a blank page without source attachments", async ({
  page,
}) => {
  const doc = await PDFDocument.create();
  const scan = await doc.embedPng(await drawing(page, "image/png"));
  doc
    .addPage([600, 120])
    .drawImage(scan, { x: 0, y: 0, width: 600, height: 120 });
  doc.addPage([600, 120]);
  const mixed = doc.addPage([600, 190]);
  mixed.drawImage(scan, { x: 0, y: 0, width: 600, height: 120 });
  mixed.drawText("TEST FORM", { x: 32, y: 153, size: 22 });
  doc.setTitle("PRIVATE INPUT");
  await doc.attach(new Uint8Array([1, 2, 3]), "private.txt");
  await pick(page).setInputFiles({
    name: "mixed.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await doc.save()),
  });
  await literal(page, "PRIVATE");
  await run(page);
  const exported = await PDFDocument.load(await download(page));
  expect(exported.getPageCount()).toBe(3);
  expect(exported.getTitle()).toBeUndefined();
  expect(exported.catalog.toString()).not.toContain("Names");
  await expect(page.locator(".result dl")).toContainText("2");
});
test("a corrupt file blocks export and reports only the error code", async ({
  page,
}) => {
  const sent = page.waitForRequest((r) => r.url().endsWith("/api/events"));
  await pick(page).setInputFiles({
    name: "secret.png",
    mimeType: "image/png",
    buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1]),
  });
  await literal(page, "secret");
  await run(page);
  await expect(page.getByRole("dialog")).toContainText("could not be read");
  expect((await sent).postDataJSON()).toEqual({ code: "unreadable" });
  await expect(page.locator("[download]")).toHaveCount(0);
});
test("a late unreadable page prevents any partial PDF download", async ({
  page,
}) => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  doc
    .addPage([520, 140])
    .drawText("PRIVATE  SAMPLE  123", { x: 24, y: 58, font, size: 32 });
  for (let i = 0; i < 4; i++) doc.addPage([520, 140]);
  doc
    .addPage([520, 140])
    .drawRectangle({ x: 10, y: 10, width: 30, height: 30 });
  const events: string[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/events")) events.push(r.postData()!);
  });
  await pick(page).setInputFiles({
    name: "later.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await doc.save()),
  });
  await literal(page, "PRIVATE");
  await run(page);
  await expect(page.locator(".error")).toContainText("Page 6");
  await expect(page.locator("[download]")).toHaveCount(0);
  await expect.poll(() => events).toEqual([JSON.stringify({ code: "ocr" })]);
});
test("an offline counter does not block an edit and repeated downloads report once", async ({
  page,
}) => {
  const events: string[] = [];
  await page.route("**/api/events", async (route) => {
    events.push(route.request().postData()!);
    await route.fulfill({ status: 503, json: {} });
  });
  await pick(page).setInputFiles("tests/fixtures/order.xlsx");
  await page.getByText("GDPR").click();
  await run(page);
  await download(page);
  await expect(page.locator(".counter")).toContainText("unavailable");
  await download(page);
  expect(events).toHaveLength(1);
  expect(Object.keys(JSON.parse(events[0]))).toEqual(["id"]);
});
test("yellow blur, minimum confidence, and no sensitive values in review", async ({
  page,
}) => {
  const buffer = await drawing(page, "image/png");
  await page.route("**/recognize.js", (r) =>
    r.fulfill({
      contentType: "text/javascript",
      body: `onmessage=()=>postMessage([
 {text:'PRIVATE',confidence:99,bbox:{x0:65,y0:85,x1:370,y1:150}},
 {text:'SAMPLE',confidence:89,bbox:{x0:400,y0:85,x1:700,y1:150}}
 ])`,
    }),
  );
  await pick(page).setInputFiles({
    name: "review.png",
    mimeType: "image/png",
    buffer,
  });
  await literal(page, "private sample");
  await run(page);
  const bytes = await download(page);
  await expect(page.locator(".warning")).toContainText("Image 1");
  await expect(page.locator(".result")).not.toContainText("PRIVATE");
  const yellow = await page.evaluate(async (b64) => {
    const pic = await createImageBitmap(
      new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]),
    );
    const c = document.createElement("canvas");
    c.width = pic.width;
    c.height = pic.height;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(pic, 0, 0);
    return [130, 600].every((x) => {
      const [r, g, b] = ctx.getImageData(x, 110, 1, 1).data;
      return r > b + 90 && g > b + 70;
    });
  }, bytes.toString("base64"));
  expect(yellow).toBe(true);
});

test("profile markers in Word preserve boleto values and omit secrets from traffic", async ({
  page,
}) => {
  const files = unzipSync(await readFile("tests/fixtures/order.docx"));
  const main = "word/document.xml";
  const fields = [
    "Date of birth: 1992-03-31",
    "RG: 12.345.678-X",
    "Username: demoUser72",
    "Senha: demoPass52",
    "Token: demoToken44",
    "Boleto: 52998224725",
  ];
  files[main] = strToU8(
    strFromU8(files[main]).replace(
      "<w:body>",
      "<w:body>" +
        fields
          .map((v) => "<w:p><w:r><w:t>" + v + "</w:t></w:r></w:p>")
          .join(""),
    ),
  );
  const traffic: string[] = [];
  page.on("request", (r) => traffic.push(r.url() + " " + r.postData()));
  await pick(page).setInputFiles({
    name: "private-fields.docx",
    mimeType: "application/octet-stream",
    buffer: Buffer.from(zipSync(files)),
  });
  await page.getByText("Credentials", { exact: true }).click();
  await page.getByText("LGPD", { exact: true }).click();
  await fits(page);
  await run(page);
  const xml = strFromU8(unzipSync(await download(page))[main]);
  for (const marker of [
    "[rg]",
    "[usuario]",
    "[senha]",
    "[credencial]",
    "[data_de_nascimento]",
  ])
    expect(xml).toContain(marker);
  expect(xml).toContain("Boleto: 52998224725");
  expect(
    xml + traffic.join(" ") + (await page.locator(".result").innerText()),
  ).not.toMatch(/demoUser72|demoPass52|demoToken44|1992-03-31|12\.345\.678-X/);
  await fits(page);
});

test("real OCR separates payment codes from CPF and credentials", async ({
  page,
}) => {
  const buffer = Buffer.from(
    await page.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 1340;
      c.height = 520;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.fillStyle = "black";
      ctx.font = "bold 56px Arial";
      [
        "Boleto: 52998224725",
        "CPF: 52998224725",
        "Username: DEMOUSER",
        "Password: DEMOPASS",
        "DOB: 1992-03-31",
      ].forEach((row, i) => ctx.fillText(row, 50, 82 + i * 96));
      return c.toDataURL().split(",")[1];
    }),
    "base64",
  );
  await pick(page).setInputFiles({
    name: "fields.png",
    mimeType: "image/png",
    buffer,
  });
  await page.getByText("LGPD", { exact: true }).click();
  await page.getByText("Credentials", { exact: true }).click();
  await run(page);
  const result = await download(page);
  const totals = page.locator(".result dl");
  for (const label of ["Username", "Password", "Date of birth", "CPF"])
    await expect(totals.getByText(label, { exact: true })).toBeVisible();
  await expect(totals).not.toContainText("Phone");
  await expect(totals.locator("dd").last()).toHaveText("4");
  const ink = await page.evaluate(async (b64) => {
    const image = await createImageBitmap(
      new Blob([Uint8Array.from(atob(b64), (s) => s.charCodeAt(0))]),
    );
    const c = document.createElement("canvas");
    c.width = image.width;
    c.height = image.height;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(image, 0, 0);
    return [0, 1, 2, 3, 4].map(
      (i) =>
        ctx
          .getImageData(390, 28 + i * 96, 220, 65)
          .data.filter((v, n) => n % 4 === 0 && v < 45).length,
    );
  }, result.toString("base64"));
  expect(ink[0]).toBeGreaterThan(500);
  expect(ink.slice(1).every((n) => n < 100)).toBe(true);
});

test("real OCR masks both halves of a CNPJ and aligned values on a dark form", async ({
  page,
}) => {
  const buffer = Buffer.from(
    await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 940;
      canvas.height = 300;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "black";
      ctx.fillRect(0, 0, 940, 300);
      ctx.fillStyle = "#aaa";
      for (const y of [108, 186, 264]) ctx.fillRect(12, y, 914, 1);
      for (const x of [12, 260, 516, 740, 925]) ctx.fillRect(x, 108, 1, 156);
      ctx.fillStyle = "white";
      ctx.font = "22px Arial";
      ctx.fillText(
        "Contrato da instituição de ensino, inscrita sob o CNPJ nº 11.222.333/0001-",
        22,
        39,
      );
      ctx.fillText("81, conforme o regulamento acadêmico.", 22, 68);
      ctx.font = "18px Arial";
      for (const [x, y, label, value] of [
        [24, 134, "RG:", "23456789"],
        [272, 134, "Órgão Expedidor:", "ABC"],
        [528, 134, "Data de Nascimento:", "01/02/2000"],
        [752, 134, "Idade:", "26"],
        [24, 212, "Curso:", "Engenharia"],
        [272, 212, "Estado:", "SP"],
        [528, 212, "Registro Acadêmico:", "87654321"],
        [752, 212, "Data da Matrícula:", "10/03/2024"],
      ] as const) {
        ctx.fillText(label, x, y);
        ctx.fillText(value, x + 3, y + 29);
      }
      return canvas.toDataURL().split(",")[1];
    }),
    "base64",
  );
  await pick(page).setInputFiles({
    name: "form.png",
    mimeType: "image/png",
    buffer,
  });
  await page.getByText("LGPD", { exact: true }).click();
  await run(page);
  const result = await download(page);
  const totals = page.locator(".result dl");
  for (const label of ["CNPJ", "RG", "Date of birth", "Student ID"])
    await expect(totals.getByText(label, { exact: true })).toBeVisible();
  await expect(totals.locator("dd").last()).toHaveText("4");
  const edits = await changedPixels(page, buffer.toString("base64"), result, [
    [610, 20, 130, 20],
    [22, 50, 24, 20],
    [27, 147, 80, 20],
    [531, 147, 90, 20],
    [531, 225, 80, 20],
    [755, 225, 95, 20],
    [755, 147, 30, 20],
    [28, 225, 118, 20],
  ]);
  expect(edits.slice(0, 5).every((count) => count > 80)).toBe(true);
  expect(edits.slice(5)).toEqual([0, 0, 0]);
});

test("compact form keeps short vertical lines out of birth and registration labels", async ({
  page,
}) => {
  const source = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 679;
    c.height = 833;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "black";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = "white";
    for (const y of [305, 395, 680]) {
      ctx.fillRect(20, y, 635, 1);
      ctx.fillRect(20, y + 29, 635, 1);
      for (const x of [20, 306, 470, 654]) ctx.fillRect(x, y - 1, 1, 31);
    }
    for (const [x, y, label, value] of [
      [24, 305, "Estado Civil:", "Solteiro"],
      [309, 305, "Data de Nascimento:", "05/08/1998"],
      [474, 305, "Idade:", "28"],
      [24, 395, "Contato:", "Casa"],
      [309, 395, "CPF:", "52998224725"],
      [474, 395, "Telefone:", "52998224725"],
      [24, 680, "Curso:", "Literatura"],
      [309, 680, "Registro Acadêmico:", "98765432"],
      [474, 680, "Data da Matrícula:", "03/02/2026"],
    ] as const) {
      ctx.font = "11px Arial";
      ctx.fillText(label, x, y + 11);
      ctx.font = "9px Arial";
      ctx.fillText(value, x + 3, y + 24);
    }
    return c.toDataURL().split(",")[1];
  });
  await pick(page).setInputFiles({
    name: "compact.png",
    mimeType: "image/png",
    buffer: Buffer.from(source, "base64"),
  });
  await page.getByText("LGPD", { exact: true }).click();
  await run(page);
  const result = await download(page);
  const totals = page.locator(".result dl");
  await expect(totals).toContainText("Date of birth");
  await expect(totals).toContainText("Student ID");
  await expect(totals).toContainText("CPF");
  await expect(totals).toContainText("Phone");
  await expect(totals.locator("dd").last()).toHaveText("4");
  const differences = await changedPixels(page, source, result, [
    [312, 321, 50, 10],
    [312, 696, 50, 10],
    [312, 411, 60, 10],
    [477, 411, 60, 10],
    [477, 321, 50, 10],
    [477, 696, 50, 10],
    [309, 307, 105, 8],
    [309, 682, 105, 8],
  ]);
  expect(differences.slice(0, 4).every((count) => count > 80)).toBe(true);
  expect(differences.slice(4)).toEqual([0, 0, 0, 0]);
});

async function changedPixels(
  page: Page,
  original: string,
  result: Buffer,
  boxes: [number, number, number, number][],
) {
  return page.evaluate(
    async ({ original, edited, boxes }) => {
      async function pixels(b64: string) {
        const img = await createImageBitmap(
          new Blob([Uint8Array.from(atob(b64), (s) => s.charCodeAt(0))]),
        );
        const c = document.createElement("canvas");
        c.width = img.width;
        c.height = img.height;
        const ctx = c.getContext("2d", { willReadFrequently: true })!;
        ctx.drawImage(img, 0, 0);
        return boxes.map((box) => ctx.getImageData(...box).data);
      }
      const a = await pixels(original),
        b = await pixels(edited);
      return a.map(
        (data, i) => data.filter((v, k) => k % 4 === 1 && v !== b[i][k]).length,
      );
    },
    { original, edited: result.toString("base64"), boxes },
  );
}
