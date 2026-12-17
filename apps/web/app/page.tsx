"use client";
import { useState, useEffect } from "react";
import {
  Github,
  Linkedin,
  Mail,
  Globe2,
  Sun,
  Moon,
  ArrowUpRight,
  Globe,
} from "lucide-react";
import { Button } from "@idoc/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@idoc/ui/components/dialog";
import { copy, type Key } from "./copy";
import { Editor } from "./editor";
const github = "https://github.com/carlitomurta";
const portfolio = "https://www.carlitomurta.com";
const published = process.env.NEXT_PUBLIC_SOURCE_PUBLISHED === "true";
export default function Home() {
  const [pt, setPt] = useState(false),
    [dark, setDark] = useState(false);
  const [panel, setPanel] = useState<"about" | "source" | null>(null);
  const t = (k: Key) => copy[k][pt ? 1 : 0];
  useEffect(() => {
    document.documentElement.lang = pt ? "pt-BR" : "en";
    document.documentElement.classList.toggle("dark", dark);
  }, [pt, dark]);
  useEffect(() => {
    function block(e: DragEvent) {
      e.preventDefault();
    }
    window.addEventListener("dragover", block);
    window.addEventListener("drop", block);
    return () => {
      window.removeEventListener("dragover", block);
      window.removeEventListener("drop", block);
    };
  }, []);
  return (
    <div className="shell">
      <header>
        <div className="wrap bar">
          <a className="brand" href="#editor">
            <svg
              width="33"
              height="36"
              viewBox="0 0 40 44"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M4 7a5 5 0 0 1 5-5h15l12 12v23a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5Z"
                fill="var(--shield)"
              />
              <path d="M23 2v9a4 4 0 0 0 4 4h9" fill="var(--faint)" />
              <path
                stroke="white"
                strokeWidth="4"
                strokeLinecap="round"
                d="M12 22h10M12 30h16"
              />
            </svg>
            iDoc
          </a>
          <nav>
            <a href="#editor" aria-current="page">
              {t("analyze")}
            </a>
            <button onClick={() => setPanel("about")}>{t("about")}</button>
          </nav>
          <div className="tools">
            <Button
              variant="ghost"
              aria-label={t("lang")}
              onClick={() => setPt(!pt)}
            >
              <Globe2 />
              {pt ? "PT" : "EN"}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("theme")}
              onClick={() => setDark(!dark)}
            >
              {dark ? <Sun /> : <Moon />}
            </Button>
            <Button
              asChild={published}
              variant="outline"
              className="source"
              onClick={published ? undefined : () => setPanel("source")}
            >
              {published ? (
                <a href={github + "/idoc"} target="_blank" rel="noreferrer">
                  <Github />
                  {t("code")}
                  <ArrowUpRight />
                </a>
              ) : (
                <>
                  <Github />
                  {t("code")}
                  <ArrowUpRight />
                </>
              )}
            </Button>
          </div>
        </div>
      </header>
      <main id="editor">
        <h1>{t("title")}</h1>
        <p className="intro">{t("intro")}</p>
        <Editor t={t} pt={pt} />
      </main>
      <footer>
        <div className="wrap foot">
          <p>
            {t("created")} <a href={portfolio}>Carlito Murta</a>
          </p>
          <div>
            <a href="https://www.linkedin.com/in/carlitomurta/">
              <Linkedin />
              LinkedIn
            </a>
            <a href="mailto:carlitomurtaramalho@gmail.com">
              <Mail />
              {t("email")}
            </a>
            <a href={github}>
              <Github />
              GitHub
            </a>
            <a href={portfolio}>
              <Globe />
              {t("portfolio")}
            </a>
          </div>
        </div>
      </footer>
      <Dialog
        open={!!panel}
        onOpenChange={(v) => {
          if (!v) setPanel(null);
        }}
      >
        <DialogContent closeLabel={t("close")}>
          <DialogTitle>{t(panel ?? "about")}</DialogTitle>
          <DialogDescription>
            {t(panel === "source" ? "pending" : "story")}
          </DialogDescription>
          {panel === "about" ? (
            <div className="about">
              <h3>{t("how")}</h3>
              <p>{t("privacy")}</p>
              <h3>{t("limits")}</h3>
              <p>
                {t("coverage")} {t("warning")}
              </p>
              <a href={portfolio}>
                Carlito Murta <ArrowUpRight size={16} />
              </a>
            </div>
          ) : (
            <Button asChild>
              <a href={github}>
                <Github />
                Carlito Murta · GitHub
              </a>
            </Button>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
