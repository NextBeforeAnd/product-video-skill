import { spawnSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { hyperframesBin } from "./render.ts";

export interface FitResult {
  scene: string;
  text: string;
  size: number;
  ok: boolean;
}

/** Chrome to measure with: CHROME_PATH, else the browser HyperFrames renders with. */
export function findChrome(): string | undefined {
  const env = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH;
  if (env) return env;
  const r = spawnSync(process.execPath, [hyperframesBin(), "browser", "path"], {
    encoding: "utf8",
    env: { HYPERFRAMES_NO_TELEMETRY: "1", ...process.env },
  });
  const last = r.stdout?.trim().split(/\r?\n/).pop();
  return r.status === 0 && last ? last : undefined;
}

/**
 * Open a generated project in Chrome with its scenes inlined, let every text box shrink to fit,
 * and report each box. `ok: false` means the text did not fit even at the smallest allowed size.
 */
export async function measureFit(projectDir: string): Promise<FitResult[]> {
  const dir = path.resolve(projectDir);
  const chrome = findChrome();
  if (!chrome) throw new Error("no Chrome found: set CHROME_PATH or run `npx hyperframes browser ensure`");
  let html = readFileSync(path.join(dir, "index.html"), "utf8");
  const size = html.match(/data-width="(\d+)" data-height="(\d+)"/);
  html = html.replace(/<div id="scene-\d+"[^>]*data-composition-src="([^"]+)"[^>]*><\/div>/g, (_m, src: string) =>
    readFileSync(path.join(dir, src), "utf8").replace(/^[\s\S]*?<template[^>]*>/, "").replace(/<\/template>[\s\S]*$/, ""),
  );
  const flat = path.join(dir, ".opm-fit-check.html");
  writeFileSync(flat, html);
  const puppeteer = (await import("puppeteer-core")).default;
  const browser = await puppeteer.launch({ executablePath: chrome, args: ["--no-sandbox", "--allow-file-access-from-files"] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: Number(size?.[1] ?? 1920), height: Number(size?.[2] ?? 1080) });
    await page.goto(pathToFileURL(flat).href);
    await page.evaluate(() => document.fonts.ready);
    await new Promise((r) => setTimeout(r, 300));
    const raw = (await page.evaluate(() => (window as unknown as { __opmFit?: unknown }).__opmFit)) as
      | Record<string, { text: string; size: number; ok: boolean }[]>
      | undefined;
    return Object.entries(raw ?? {}).flatMap(([scene, rows]) => rows.map((r) => ({ scene, ...r })));
  } finally {
    await browser.close();
    rmSync(flat, { force: true });
  }
}
