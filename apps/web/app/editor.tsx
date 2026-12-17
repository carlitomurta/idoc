"use client";
import { useState, useEffect, useRef } from "react";
import {
  Download,
  FileCheck2,
  FileUp,
  LockKeyhole,
  Plus,
  RefreshCw,
  Trash2,
  X,
  Files,
} from "lucide-react";
import { Checkbox } from "@idoc/ui/components/checkbox";
import { Button } from "@idoc/ui/components/button";
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogDescription,
} from "@idoc/ui/components/dialog";
import {
  profiles,
  compile,
  InvalidRule,
  type Manual,
  type Profile,
  type Field,
} from "@idoc/rules";
import {
  accept,
  formats,
  signature,
  processFile,
  type Location,
  type Progress,
  type Summary,
} from "../lib/job";
import { DocumentArt } from "./document-art";
import { type Key, type T } from "./copy";

type Output = { url: string; name: string; summary: Summary };
function locationText(t: T, loc: Location) {
  return t(loc.unit) + " " + loc.index + (loc.cell ? " · " + loc.cell : "");
}
function ProgressView({
  t,
  p,
  cancel,
}: {
  t: T;
  p: Progress;
  cancel: () => void;
}) {
  const { done = 0, total, batch, unit } = p;
  return (
    <div className="processing" aria-live="polite">
      <strong role="status">
        {t(p.stage === "read" ? "reading" : p.stage)}
      </strong>
      <progress
        aria-label={t(p.stage)}
        max={total ?? 1}
        value={total ? done : undefined}
      />
      {unit && (
        <div>
          {locationText(t, { unit, index: done + 1 })}{" "}
          {total && (
            <>
              {" "}
              {t("of")} {total} · {Math.floor((100 * done) / total)}%
            </>
          )}
        </div>
      )}
      {total && batch && (
        <div>
          {t("batch")} {Math.floor(done / batch) + 1} {t("of")}{" "}
          {Math.ceil(total / batch)}
        </div>
      )}
      <p>{t("keep")}</p>
      <Button variant="outline" onClick={cancel}>
        {t("cancel")}
      </Button>
    </div>
  );
}
function Result({ t, out, clear }: { t: T; out: Output; clear: () => void }) {
  const { counts, review } = out.summary;
  return (
    <section className="result">
      <Button
        className="absolute right-3 top-3"
        size="icon"
        variant="ghost"
        aria-label={t("reset")}
        onClick={clear}
      >
        <X />
      </Button>
      <FileCheck2 size={42} />
      <h2 role="status">{t("ready")}</h2>
      <p>{out.name}</p>
      <dl>
        {Object.entries(counts).map(([field, n]) => (
          <div key={field}>
            <dt>{t(field as Field)}</dt>
            <dd>{n}</dd>
          </div>
        ))}
        <div>
          <dt>{t("edits")}</dt>
          <dd>{Object.values(counts).reduce((n, m) => n + m, 0)}</dd>
        </div>
      </dl>
      {!!review.length && (
        <div className="warning" role="alert">
          {t("review")}
          <ul>
            {review.map((loc, i) => (
              <li key={i}>
                {t(loc.field)} · {locationText(t, loc)}
              </li>
            ))}
          </ul>
        </div>
      )}
      <Button asChild size="lg">
        <a download={out.name} href={out.url}>
          <Download />
          {t("download")}
        </a>
      </Button>
      <p>{t("warning")}</p>
    </section>
  );
}
const errors = [
  "unreadable",
  "protected",
  "resources",
  "unsafe",
  "ocr",
  "export",
  "format",
] as const;
function failure(error: unknown) {
  return (
    errors.find((x) => error instanceof Error && error.message === x) ??
    "unreadable"
  );
}
export function Editor({ t, pt }: { t: T; pt: boolean }) {
  const input = useRef<HTMLInputElement>(null),
    choose = useRef<HTMLButtonElement>(null);
  const active = useRef<AbortController | null>(null);
  const requests = useRef(new Set<AbortController>());
  const serial = useRef(0);
  const [count, setCount] = useState<number | null>();
  const [drag, setDrag] = useState(false);
  const [file, setFile] = useState<File>();
  const [out, setOut] = useState<Output>();
  const [message, setMessage] = useState<Key>();
  const [row, setRow] = useState<number>();
  const [where, setWhere] = useState<Location>();
  const [selected, setSelected] = useState<Profile[]>([]);
  const [manual, setManual] = useState<Manual[]>([]);
  const [progress, setProgress] = useState<Progress>();
  const url = useRef("");
  const pending = useRef(0);
  async function event(data?: { id: string } | { code: string }) {
    const ctrl = new AbortController();
    requests.current.add(ctrl);
    const update = !(data && "code" in data);
    const ticket = update ? ++pending.current : 0;
    const timeout = setTimeout(() => ctrl.abort(), 5000);
    try {
      const response = await fetch(data ? "/api/events" : "/api/count", {
        method: data ? "POST" : "GET",
        body: data ? JSON.stringify(data) : undefined,
        headers: data ? { "Content-Type": "application/json" } : {},
        cache: "no-store",
        signal: ctrl.signal,
      });
      const value = await response.json();
      if (!response.ok) throw Error();
      if (ticket === pending.current && update)
        setCount(Number.isSafeInteger(value.count) ? value.count : null);
    } catch {
      if (ticket === pending.current && update) setCount(null);
    } finally {
      clearTimeout(timeout);
      requests.current.delete(ctrl);
    }
  }
  function clear() {
    serial.current++;
    active.current?.abort();
    active.current = null;
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = "";
    setProgress(undefined);
    setMessage(undefined);
    setFile(undefined);
    setOut(undefined);
    setRow(undefined);
    setWhere(undefined);
    setSelected([]);
    setManual([]);
    setDrag(false);
    if (input.current) input.current.value = "";
  }
  function close() {
    const running = !!active.current;
    clear();
    if (running) setMessage("cancelled");
    requestAnimationFrame(() => choose.current?.focus());
  }
  useEffect(() => {
    const leave = () => {
      clear();
      pending.current++;
      for (const c of requests.current) c.abort();
    };
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) void event();
    };
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", restore);
    void event();
    return () => {
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("pageshow", restore);
      leave();
    };
  }, []);
  async function pick(files: File[]) {
    if (active.current || out || file) return;
    clear();
    const id = serial.current;
    if (files.length !== 1) {
      setMessage("multiple");
      return;
    }
    try {
      const f = files[0],
        ext = accept(f);
      const bytes = new Uint8Array(await f.slice(0, 12).arrayBuffer());
      if (serial.current !== id) return;
      signature(bytes, ext);
      setFile(f);
    } catch (e) {
      if (serial.current === id)
        setMessage(
          e instanceof Error &&
            ["size", "empty", "format", "protected"].includes(e.message)
            ? (e.message as Key)
            : "unreadable",
        );
    }
  }
  async function start() {
    if (active.current || !file) return;
    setMessage(undefined);
    setRow(undefined);
    setWhere(undefined);
    const controller = new AbortController();
    active.current = controller;
    let latest: Progress = { stage: "prepare" };
    try {
      const scan = compile(selected, manual);
      setProgress(latest);
      const result = await processFile(file, scan, controller.signal, (p) => {
        latest = p;
        setProgress(p);
      });
      if (controller.signal.aborted) return;
      active.current = null;
      clear();
      url.current = URL.createObjectURL(result.blob);
      setOut({ url: url.current, name: result.name, summary: result.summary });
      void event({ id: crypto.randomUUID() });
    } catch (e) {
      if (controller.signal.aborted) return;
      active.current = null;
      setProgress(undefined);
      if (e instanceof InvalidRule) {
        setMessage(e.row < 0 ? "required" : "invalid");
        if (e.row >= 0) setRow(e.row + 1);
        return;
      }
      if (e instanceof Error && e.message === "none") {
        setMessage("none");
        return;
      }
      const code = failure(e);
      if (latest.unit)
        setWhere({ unit: latest.unit, index: (latest.done ?? 0) + 1 });
      const detail = e instanceof Error ? e.message : "";
      const unsafe =
        detail === "revision" ||
        detail === "formula" ||
        detail === "embedded" ||
        detail === "animated";
      setMessage(unsafe ? detail : code);
      void event({ code: unsafe ? "unsafe" : code });
    }
  }
  const notice = message && (
    <div role="alert" className={message === "cancelled" ? "notice" : "error"}>
      {t(message)} {row} {where && locationText(t, where)}
    </div>
  );
  return (
    <>
      {out ? (
        <Result out={out} t={t} clear={close} />
      ) : (
        <div
          className={"drop" + (drag ? " dragging" : "")}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={(e) => {
            if (!(
              e.relatedTarget instanceof Node &&
              e.currentTarget.contains(e.relatedTarget)
            ))
              setDrag(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            void pick(Array.from(e.dataTransfer.files));
          }}
          onClick={() => input.current?.click()}
        >
          <input
            ref={input}
            type="file"
            hidden
            aria-label={t("choose")}
            accept={Object.keys(formats)
              .map((k) => "." + k)
              .join(",")}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => {
              if (e.target.files?.length) void pick(Array.from(e.target.files));
            }}
          />
          <DocumentArt />
          <h2>
            {drag ? (
              t("drag")
            ) : (
              <>
                <span className="desktop-copy">{t("drop")}</span>
                <span className="touch-copy">{t("touch")}</span>
              </>
            )}
          </h2>
          <p className="formats">
            {t("types")} <span>·</span> <span>{t("limit")}</span>
          </p>
          <Button size="lg" ref={choose}>
            <FileUp />
            {t("choose")}
          </Button>
          <p className="local">
            <LockKeyhole size={15} />
            {t("private")}
          </p>
        </div>
      )}
      {!file && notice}
      <div className="counter" aria-live="polite">
        <Files size={18} />
        {count === undefined ? (
          t("loading")
        ) : count === null ? (
          <>
            {t("offline")}
            <Button
              size="icon"
              variant="ghost"
              aria-label={t("retry")}
              onClick={() => {
                setCount(undefined);
                void event();
              }}
            >
              <RefreshCw />
            </Button>
          </>
        ) : (
          <>
            <b>{count.toLocaleString(pt ? "pt-BR" : "en-US")}</b>{" "}
            {t(count === 1 ? "one" : "total")}
          </>
        )}
      </div>
      <Dialog
        open={!!file}
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        <DialogContent
          closeLabel={t("close")}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            choose.current?.focus();
          }}
        >
          <div>
            <DialogTitle>{progress ? t("read") : t("rules")}</DialogTitle>
            <DialogDescription className="mt-1 break-all">
              {file?.name}
            </DialogDescription>
          </div>
          {progress ? (
            <ProgressView p={progress} t={t} cancel={close} />
          ) : (
            <form
              className="rules"
              onSubmit={(e) => {
                e.preventDefault();
                void start();
              }}
            >
              <fieldset>
                <legend>{t("profiles")}</legend>
                <p>{t("common")}</p>
                {profiles.map((name) => (
                  <label className="profile" key={name}>
                    <Checkbox
                      checked={selected.includes(name)}
                      onCheckedChange={(v) =>
                        setSelected(
                          v
                            ? [...selected, name]
                            : selected.filter((n) => n !== name),
                        )
                      }
                    />
                    <b>
                      {name === "Credentials" ? t("credentialsTitle") : name}
                    </b>
                    <span>{t(name)}</span>
                  </label>
                ))}
              </fieldset>
              <div>
                <div className="custom">
                  <strong>{t("custom")}</strong>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() =>
                      setManual([...manual, { kind: "literal", value: "" }])
                    }
                  >
                    <Plus />
                    {t("add")}
                  </Button>
                </div>
                {manual.map((rule, i) => (
                  <div className="row" key={i}>
                    <select
                      aria-label={t("custom") + " " + (i + 1)}
                      value={rule.kind}
                      onChange={(e) =>
                        setManual(
                          manual.map((r, k) =>
                            k === i
                              ? { ...r, kind: e.target.value as Manual["kind"] }
                              : r,
                          ),
                        )
                      }
                    >
                      <option value="literal">{t("literal")}</option>
                      <option value="regex">{t("regex")}</option>
                    </select>
                    <input
                      type="text"
                      aria-label={t("value") + " " + (i + 1)}
                      placeholder={t(
                        rule.kind === "literal" ? "value" : "pattern",
                      )}
                      spellCheck={false}
                      autoComplete="off"
                      autoCapitalize="off"
                      value={rule.value}
                      onChange={(e) =>
                        setManual(
                          manual.map((r, k) =>
                            k === i ? { ...r, value: e.target.value } : r,
                          ),
                        )
                      }
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={t("remove") + " " + (i + 1)}
                      onClick={() =>
                        setManual(manual.filter((_, k) => k !== i))
                      }
                    >
                      <Trash2 />
                    </Button>
                  </div>
                ))}
                <p>{t("help")}</p>
              </div>
              <p>
                {file?.name.toLowerCase().endsWith(".pdf") && t("pdf") + " "}
                {t("warning")}
              </p>
              {notice}
              <Button type="submit">{t("start")}</Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
