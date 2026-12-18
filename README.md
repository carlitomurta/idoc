# iDoc

iDoc is a browser-based tool for finding and masking sensitive information in PDFs, PNG, JPEG and WebP images, Excel workbooks (XLS and XLSX) and Word documents (DOCX). The goal is to let someone share an edited copy while keeping the original on their device.

**Run locally** with [the steps below](#development-and-verification). The editor works without Redis credentials. Only the edit counter and error reporting require the API to reach Redis. See [AGENTS.md](./AGENTS.md) for the engineering contract.

[Carlito Murta](https://www.carlitomurta.com) designed this portfolio project to demonstrate a small part of his work with Daylight Transport at Lean Tech. It brings together local optical character recognition (OCR), document editing and information security rules. Use synthetic examples and independently written code throughout.

## How it works

1. Open **Analyze and edit**. Drop one file or choose it from your device. Files up to **4 MB (4,000,000 bytes)** are accepted. Supported extensions are `.pdf`, `.png`, `.jpg`, `.jpeg`, `.webp`, `.docx`, `.xls` and `.xlsx`. The total below the drop area shows how many successful edits the service has recorded.
2. Choose one or more profiles from **LGPD**, **GDPR**, **HIPAA** and **Credentials**, add one or more custom rules, or combine both approaches. Each rule can be a case-insensitive fixed value or a regular expression. Add or remove rules before starting. For example, a fixed rule for `DEMO-042` matches that literal text. The pattern `DEMO-[0-9]{3}` also matches `DEMO-107`.
3. Select **Analyze file**. The browser processes the entire file in batches, page by page, with English and Portuguese OCR where needed. Keep the dialog open until processing finishes. **Closing the dialog cancels an active analysis**, just like selecting **Cancel analysis**. Leaving the site also stops pending work. A cancelled run produces no download and does not count as an edit. You can choose another file immediately.
4. Check the local summary of edits by field and any warnings. Use **Download** to save the copy. For example, `contract.pdf` becomes `contract-redacted.pdf` in either interface language. Review the copy before sharing it. Select **×** to clear the result, summary and custom rules and start again.

If no rule matches, the dialog stays open so you can adjust the rules. No copy is generated and the counter stays unchanged. If the counter service is unavailable, you can still download a successful edit. The interface reports the outage instead of showing a made-up total.

Oversized files and unsupported formats are cleared immediately with an alert. Choose another file without reloading the page. Processing errors appear in the rules dialog with a specific explanation and a way to recover.

The interface starts in English and includes Brazilian Portuguese, light and dark themes, and touch and keyboard controls. **About the project** explains the design, its limitations and how to reach the author. [View source on GitHub](https://github.com/carlitomurta/idoc).

## Following an analysis

The dialog shows progress and a cancellation button throughout processing. For example, a 24-page PDF might show the following progress.

> **Analyzing page 13 of 24**
>
> Batch 4 of 6 · 12 pages checked (50%)
>
> Reading text in images
>
> **Cancel analysis**

The percentage reflects completed pages. For Word and Excel, progress follows document sections, worksheets, cell ranges and embedded images as appropriate. When the total is unknown, the interface shows the current task without inventing a percentage. After analysis, the browser builds and checks the copy before offering a download.

Blank pages count as checked. If any part cannot be processed, the dialog identifies the problem and the browser withholds the incomplete copy. For PDFs and images, including images inside Office files, the lowest OCR confidence among the words in a match determines the blur. Scores of **90% or higher** use regular blur. Scores below 90% use yellow blur and trigger a review warning. You can still download the completed copy.

The local summary shows edit counts and lists uncertain matches by field and location, such as a PDF page, Word section or spreadsheet cell. It never displays the original values. The following example shows the counts for one file.

| Field | Edits |
| --- | ---: |
| CPF | 3 |
| Email | 7 |
| Phone | 2 |
| Custom rule | 1 |
| **Total** | **13** |

These 13 edits count as one edited file in the global counter. A review item might read “CPF · Page 3 · Review”.

## What the profiles detect

All four profiles include email addresses, phone numbers and labeled dates of birth. Selecting multiple profiles combines their detectors. With only custom rules selected, iDoc applies exactly those rules. A birth date needs a nearby label such as `Date of birth`, `DOB` or `Data de nascimento`. Unrelated dates such as invoice deadlines stay unchanged.

| Profile | Additional patterns |
| --- | --- |
| LGPD | Brazilian CPF and CNPJ, labeled RG and academic registration numbers (RA) |
| GDPR | International bank account numbers (IBAN) and IP addresses |
| HIPAA | US Social Security numbers (SSN) and medical record numbers with an identifying label |
| Credentials | Labeled usernames, passwords, tokens, API keys, client secrets and JWT-like strings |

The [Tesseract.js recognition API](https://github.com/naptha/tesseract.js/blob/v7.0.0/docs/api.md#workerrecognizeimage-options-output-jobid-promise) provides words grouped into lines with bounding boxes. iDoc uses these positions to associate labels with nearby values on the same line or immediately below an aligned label. For forms, iDoc uses a temporary OCR image to improve contrast and reduce interference from grid lines. It pairs RG, birth date and academic registration labels with the values below them in the same column. A CNPJ that wraps after a separator counts as one edit, with blur on both lines. The downloaded copy keeps the original layout and colors outside the matched areas.

It excludes recognized Brazilian boleto payment lines from automatic numeric ID and phone matches. An explicit custom rule can still mask a payment code.

These checks are heuristics. OCR errors, distant columns and missing labels can cause misses or false positives. In editable text, labels and values must share a paragraph or cell. Put multi-word passwords in quotes for full matching or use a custom rule to cover the entire value. Treat any exposed secret as compromised and rotate it before distributing an edited copy.

See the [detector reference](./packages/rules/README.md) for examples, boundaries and supported regular expressions. Use a fixed value or regular expression for names and street addresses in free text. The profiles are detection aids and cannot certify legal compliance.

## What stays on the device

| Data | Where it belongs |
| --- | --- |
| Original, filename, extracted text, coordinates, custom rules and edited copy | Browser memory for the current session |
| OCR worker, language data and WebAssembly | Static assets served by the web application |
| Successful edits | An aggregate counter without expiration in the existing Upstash Redis resource `upstash-idoc-counter` |
| Processing failures | Only approved error codes and server timestamps, limited to the latest 1,000 errors and a maximum age of 30 days |

The API has no document upload endpoint. No account or document database is required. The browser contacts the service for the public count and operation events that exclude document data. As with any website, the hosting provider can receive network metadata such as IP addresses. Do not include file content in requests, URLs, analytics, traces or error reports.

## What changes in the copy

**PDF and images.** The browser applies blur directly to the pixels inside each matching word’s bounding box, with a small margin. A partial match blurs the whole word. A match spanning several words blurs each of them. The new PDF contains only the rendered pages, so it loses text search and selection. It carries over no original text layer, attachments or embedded source file.

**Blur can leave information recognizable or recoverable.** [Research on blurred text](https://petsymposium.org/popets/2016/popets-2016-0047.php) explains this risk. The original document stays untouched.

**Word and Excel.** The edited copy keeps its original format (DOCX, XLSX or XLS). Detected values become field markers such as `[cpf]`, `[email]` or `[telefone]`. Even a CPF with invalid check digits becomes plain `[cpf]` in editable text, without a color highlight or blur. A manual match becomes `[personalizado]` unless a selected profile identifies the same value. In DOCX and XLSX the browser also runs OCR on supported embedded images, blurs matches and puts the edited images back at the same size and position. If it cannot safely replace an image or if editing could damage formulas, macros or formatting, or leave a matched value in hidden revisions, iDoc blocks the export and explains why.

OCR can miss faint, rotated or handwritten text. A rule can miss a sensitive value or match an innocent one. Always inspect the downloaded copy before distributing it.

## Architecture

TypeScript and Turborepo organize four workspaces.

| Workspace | Responsibility |
| --- | --- |
| `apps/web` | Next.js interface, local file handling, [Tesseract.js](https://github.com/naptha/tesseract.js/blob/master/docs/local-installation.md), editing and download |
| `apps/api` | Node.js, NestJS and Fastify for the counter and sanitized failure events through `@upstash/redis` |
| `packages/rules` | Pure detection profiles, literal and regex matching, and merging of overlapping matches |
| `packages/ui` | Shared [shadcn/ui components](https://ui.shadcn.com/docs/monorepo), theme tokens and Storybook stories |

The deployment target is Vercel. Keep the OCR engine, language models and document parsers out of the API function. The project caps input files and request bodies at 4 MB (4,000,000 bytes), below the [default Vercel request limit](https://vercel.com/docs/functions/limitations). Only the NestJS API uses Redis credentials. Vercel Services shares project environment variables, so keep secrets server-side.

## Development and verification

Use Node.js 22.13 or later and the pinned pnpm 12.11.2. Local checks used Node.js 26.9.0. From the monorepo root, run

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [localhost:3000](http://localhost:3000). The local Nest server listens on port 3001. Next.js forwards only `GET /api/count` and `POST /api/events` to that server. Development and production builds copy OCR models, workers, fonts and PDF resources from installed packages into the web app. The first OCR operation downloads public assets from the app's origin.

The default paths need no environment files. For custom settings, copy [the API example](./apps/api/.env.example) to `apps/api/.env` and [the web example](./apps/web/.env.example) to `apps/web/.env.local`. Set `WEB_ORIGIN` to the exact browser origin without a trailing slash. Restart after changes. In production, provide the API environment through the host. With Redis disconnected, the API returns HTTP 503 and the UI offers a retry.

Stop development servers before running the full suite. Run the following from the root.

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm build:storybook
pnpm exec playwright install chromium
pnpm e2e
```

Use `IDOC_CHROME=1 pnpm e2e` for installed Google Chrome. Playwright starts production web and API servers and a static Storybook preview on local ports 3000, 3001 and 16116. It covers desktop and emulated mobile, synthetic documents, real OCR, both themes, API responses and Storybook interactions. Run `pnpm storybook` for interactive development on port 6006. To serve the production builds manually, run `pnpm --filter @idoc/api start` and `pnpm --filter @idoc/web start` in separate shells.

The default test run checks unavailable Redis. To exercise atomic increments, set `IDOC_TEST_REDIS_URL` to an isolated localhost Upstash-compatible HTTP endpoint accepting token `test`. The runner sets `VERCEL_ENV=test` and rejects non-local service URLs. Never point synthetic tests at production.

## Export limits

- PDF pages are rendered sequentially in batches of two on narrow screens and four on wider screens. Re-encoding can change image quality, transparency and file size. The 4 MB limit applies to the input. Animated images, unreadable nonblank pages and unsupported output encodings stop export.
- Word and Excel edits operate on supported OOXML parts. Saved preview thumbnails are removed. Tracked changes, unsafe formulas, macros, external objects or unsupported graphics can block the entire export. Formula results are not recalculated by iDoc. An archive exceeding the processing budget of 128 MiB expanded or 20,000 entries is stopped to limit memory use.
- Legacy Excel supports a subset of BIFF8 in a compound file. It preserves supported workbook records and edits cells in place within that format. Drawings, images, additional streams, continued records and complex formatting can block export. If this happens, save a separate XLSX copy in a spreadsheet editor and review it before processing.
- OCR can miss words even on a readable page. Always review the exported file. The tool cannot certify that every hidden field or metadata value in an arbitrary document is safe.

## Vercel and Upstash

Import the repository once in Vercel with the **repository root** as Root Directory. The root [vercel.json](./vercel.json) defines two [Vercel Services](https://vercel.com/docs/services). Leave project-level build and framework overrides unset. Enable Corepack with `ENABLE_EXPERIMENTAL_COREPACK=1` to use the pnpm version pinned in the root package manifest.

- **web** is public at `/*`. The Next.js build runs the web package's `pnpm build`, including the static OCR assets. Storybook and the shared libraries are not services.
- **api** is private. Its build packages NestJS, Fastify and Upstash into `dist/server.cjs` so production can start without the workspace's dependency links. The browser calls the two same-origin Next.js endpoints above. Their server handlers call the matching NestJS endpoints through the [binding](https://vercel.com/docs/services/bindings) from web to api. Vercel injects `IDOC_INTERNAL_API_URL` at runtime. Do not set it manually. `IDOC_API_URL` is only an optional standalone local override.
- Connect **upstash-idoc-counter** to the project. The API uses `IDOC_KV_REST_API_URL` and `IDOC_KV_REST_API_TOKEN`. It also accepts the `UPSTASH_REDIS_REST_*` and `KV_REST_API_*` pairs, in that order, if the preceding pair is absent. Use a write-capable REST token. Never expose it to the browser or commit a populated environment file.
- Set `WEB_ORIGIN` to the exact public web origin, including HTTPS and no trailing slash. Set an appropriate origin for each environment. Redeploy after changes. Redis keys are separated by `VERCEL_ENV`.

For a local Services check, use an isolated checkout without production credentials. Run the following from the repository root with the Vercel CLI installed. Stop other servers on port 3000 first.

```sh
WEB_ORIGIN=http://localhost:3000 vercel dev --local --listen 3000
```

In another terminal, run `IDOC_TEST_URL=http://localhost:3000 IDOC_TEST_API=http://localhost:3000 pnpm e2e --project=api`. With no Redis credentials the counter returns HTTP 503. With an isolated Redis test endpoint, use the test settings described above. On a preview, verify the count and one edit, confirm repeated downloads do not increment it, and inspect the API function's uncompressed size against 250 MB. The API has a five-second budget and the Redis client has a two-second timeout with no retries.

`POST /api/events` accepts a single random UUIDv4 in `id` or a single allowed failure `code`. An atomic Redis operation deduplicates each success for 24 hours. The aggregate has no expiry. Each error expires independently after 30 days and only the latest 1,000 are retained. Writes require the configured origin and share a limit of 120 per minute per environment. The count reflects client-reported successful edits that reached Redis. The API cannot independently verify an edit, and events lost during outages are not replayed.

## Contact

[Carlito Murta](https://www.carlitomurta.com) · [LinkedIn](https://www.linkedin.com/in/carlitomurta/) · [GitHub](https://github.com/carlitomurta) · [Email](mailto:carlitomurtaramalho@gmail.com)
