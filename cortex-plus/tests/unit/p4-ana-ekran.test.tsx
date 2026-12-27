// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { EMPTY_RING_LINE, homeFacts, type HomePrep } from "@/lib/mobile/home";
import { isPhoneUserAgent } from "@/lib/platform/phone-ua";

/*
  P4 (12 Aralık 2026): mobil ana ekran tek görevli. Çipler kalktı, halkanın altında üç sabit satır (sınav tarihi,
  hedef puan, tamamlanan ders), halka boşken tek cümle; masaüstü halkasındaki "Devam et" sıradaki adıma gider
  ("Ayrıntılar" hazırlık sayfasına); telefon tarayıcısında aynı ekran `ui.v2.mobilWeb` arkasında.
*/

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => "/ogretmen" }));

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), "utf8");

const PREP: HomePrep = {
  prepId: "p1",
  href: "/deneme-sinavlari/p1",
  title: "Biyoloji · Hücre",
  subject: "Biyoloji",
  progressPct: 10,
  daysLeft: 12,
  steps: [{ kind: "lesson", kindLabel: "Ders", heading: "Hücre zarı", minutes: 12, href: "/deneme-sinavlari/p1/dugum/n1" }],
  status: null,
  examDate: "2026-12-24",
  readinessPct: 0,
  targetScore: 80,
  lessonsDone: 3,
};

afterEach(cleanup);

describe("P4 sabit satırlar", () => {
  it("tarih, hedef ve biten ders; veri yoksa uydurulmaz", () => {
    expect(homeFacts(PREP)).toEqual([
      { id: "exam", label: "Sınav", value: "24 Ara" },
      { id: "target", label: "Hedef", value: "%80" },
      { id: "lessons", label: "Biten ders", value: "3" },
    ]);
    expect(homeFacts({ examDate: null, daysLeft: null, targetScore: null, lessonsDone: 0 }).map((fact) => fact.value)).toEqual([
      "Yok",
      "Yok",
      "0",
    ]);
    expect(homeFacts({ ...PREP, daysLeft: 0 })[0]!.value).toBe("Bugün");
    expect(homeFacts({ ...PREP, daysLeft: -2 })[0]!.value).toBe("24 Ara");
  });

  it("halka boşken %0 ve tek cümle; çip yok; tek Devam et", async () => {
    const { MobileHome } = await import("@/components/mobile/mobile-home");
    render(<MobileHome preps={[PREP]} lastPrepId="p1" characterName="Bilge" />);
    expect(screen.getByRole("img", { name: "Hazırlık yüzde 0" })).toBeTruthy();
    expect(screen.getByText(EMPTY_RING_LINE)).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Hızlı eylemler" })).toBeNull();
    expect(screen.getAllByRole("link", { name: "Derse devam et" })).toHaveLength(1);
    expect(screen.getByText("%80")).toBeTruthy();
  });

  it("ölçüm varken boş halka cümlesi yok; adım adı başlıkla aynıysa ikinci kez yazılmaz", async () => {
    const { MobileHome } = await import("@/components/mobile/mobile-home");
    const same = { ...PREP, readinessPct: 40, steps: [{ ...PREP.steps[0]!, heading: PREP.title }] };
    render(<MobileHome preps={[same]} lastPrepId="p1" characterName="Bilge" />);
    expect(screen.queryByText(EMPTY_RING_LINE)).toBeNull();
    expect(document.querySelector(".cxm-focus-step strong")).toBeNull();
  });
});

describe("P4 kaynak kuralları", () => {
  it("masaüstü halkasındaki Devam et sıradaki adıma, Ayrıntılar hazırlığa", () => {
    const source = read("src/components/parity/home-cockpit.tsx");
    expect(source).toContain('<Link href={continueHref} className="cx-ring-go cx-brand" aria-label="Devam et">');
    expect(source).toContain("const continueHref = nextStep && !nextStep.locked ? nextStep.href : prep.href;");
    expect(source).toContain('<Link href={prep.href} className="cx-cockpit-details cx-glass">');
  });

  it("gösterge hedef puanı ve biten dersi aynı sorgudan okur", () => {
    const source = read("src/lib/learning/home-cockpit.ts");
    expect(source).toContain('"id, title, exam_type, exam_date, created_at, learning_tracking, target_score"');
    expect(source).toContain('row.kind === "lesson" && row.status === "completed"');
  });

  it("telefon tarayıcı kimliği", () => {
    expect(isPhoneUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148")).toBe(true);
    expect(isPhoneUserAgent("Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/131 Mobile Safari/537.36")).toBe(true);
    expect(isPhoneUserAgent("Mozilla/5.0 (Linux; Android 14; Tab S9) Chrome/131 Safari/537.36")).toBe(false);
    expect(isPhoneUserAgent("Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)")).toBe(false);
    expect(isPhoneUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe(false);
    expect(isPhoneUserAgent(null)).toBe(false);
  });

  it("bayrak listede ve yönetim ekranında", () => {
    expect(read("src/lib/ui-v2/flags.ts")).toContain('"mobilWeb"');
    expect(read("src/app/admin/feature-flags/page.tsx")).toContain('key: "ui.v2.mobilWeb"');
  });
});
