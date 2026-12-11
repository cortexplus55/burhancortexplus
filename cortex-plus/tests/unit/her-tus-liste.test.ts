import { readdirSync, readFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FIXTURE_PAGES, GALLERY_PAGES, NO_CLICK_PATTERNS, PARAM_PAGES } from "../e2e/her-tus-pages";
import { FLOW_JOBS } from "@/lib/mobile/material-flow";

/*
  Her tuş kalite kapısının sayfa listesi eksiksiz (L-9A, 11 Aralık 2026): `src/app/e2e` altındaki her örnek ekran ve
  mobil galerinin her ekranı taranır; yeni fikstür listeye girmeden bu test düşer. Tıklanmayan eylem kalıpları kısa
  ve gerekçeli kalır.
*/

const E2E = path.join(__dirname, "..", "..", "src", "app", "e2e");

describe("her tuş sayfa listesi", () => {
  it("parametresiz her fikstür listede", () => {
    const dirs = readdirSync(E2E, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && existsSync(path.join(E2E, entry.name, "page.tsx")))
      .map((entry) => `/e2e/${entry.name}`);
    const listed = new Set(FIXTURE_PAGES.map((page) => page.split("?")[0]));
    expect(dirs.filter((dir) => !listed.has(dir))).toEqual([]);
  });

  it("parametreli fikstürler örnekleriyle listede", () => {
    const params = readdirSync(E2E, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !existsSync(path.join(E2E, entry.name, "page.tsx")))
      .map((entry) => entry.name);
    expect(params.sort()).toEqual(["gecis", "mobil"]);
    expect(PARAM_PAGES.every((page) => page.startsWith("/e2e/gecis/"))).toBe(true);
  });

  it("mobil galerinin her ekranı listede", () => {
    const source = readFileSync(path.join(E2E, "mobil", "[ekran]", "page.tsx"), "utf8");
    const screens = Array.from(source.matchAll(/ekran === "([a-z0-9-]+)"/g), (match) => match[1]!);
    const listed = new Set(GALLERY_PAGES.map((page) => page.replace("/e2e/mobil/", "")));
    expect(screens.filter((screen) => !listed.has(screen))).toEqual([]);
    expect(FLOW_JOBS.filter((job) => !listed.has(`uret-${job}`))).toEqual([]);
  });

  it("tıklanmayan eylemler kısa ve gerekçeli", () => {
    expect(NO_CLICK_PATTERNS.length).toBeLessThanOrEqual(6);
    for (const rule of NO_CLICK_PATTERNS) expect(rule.reason.length).toBeGreaterThan(8);
    const blocked = (name: string) => NO_CLICK_PATTERNS.some((rule) => rule.pattern.test(name));
    expect(blocked("Hazırlığı sil")).toBe(true);
    expect(blocked("Çıkış yap")).toBe(true);
    expect(blocked("Aç (5 Kredi)")).toBe(true);
    expect(blocked("Satın al")).toBe(true);
    expect(blocked("Atla (0 Kredi)")).toBe(false);
    expect(blocked("Devam et")).toBe(false);
    expect(blocked("Sesli görüşme")).toBe(false);
  });

  it("iskele işareti yalnız örnek ekranlarda: ürün bileşeni taramadan kaçamaz", () => {
    const SRC = path.join(__dirname, "..", "..", "src");
    const walk = (dir: string, out: string[] = []): string[] => {
      for (const entry of readdirSync(dir)) {
        const full = path.join(dir, entry);
        if (statSync(full).isDirectory()) walk(full, out);
        else if (/\.tsx?$/.test(entry)) out.push(full);
      }
      return out;
    };
    const offenders = walk(SRC)
      .filter((file) => !file.includes(`${path.sep}app${path.sep}e2e${path.sep}`))
      .filter((file) => /data-her-tus=/.test(readFileSync(file, "utf8")))
      .map((file) => path.relative(SRC, file));
    expect(offenders).toEqual([]);
  });
});
