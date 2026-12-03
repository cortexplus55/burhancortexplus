import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  GUEST_PREVIEW_COLUMN,
  GUEST_PREVIEW_CTA,
  GUEST_PREVIEW_HREF,
  GUEST_PREVIEW_OPEN,
  WEEKLY_PLUS_PLAN_NAME,
  tierComparisonRows,
} from "@/lib/billing/tier-presentation";
import { HERO_FOOT } from "@/lib/marketing/landing-content";
import { PLAN_ALLOWANCES } from "@/lib/credits/price-table";
import { PLAN_OFFER_LABELS } from "@/lib/billing/free-tier-copy";

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");

describe("misafir ön izleme şöleni", () => {
  it("/ornek görsel şöleni Görev 1–5 kartlarını model çağrısı olmadan gösterir", () => {
    const page = read("src/app/ornek/page.tsx");
    expect(page).toContain("DemoWalkthrough");
    expect(page).not.toMatch(/generateJson|openai|chargeCredits/);
    expect(read("src/components/demo/demo-walkthrough.tsx")).toContain("DemoVisualFeast");
    const feast = read("src/components/demo/demo-visual-feast.tsx");
    expect(feast).toContain("Formül Kartı");
    expect(feast).toContain("Sınav Tuzağı");
    expect(feast).toContain("Hafıza Çivisi");
    expect(feast).toContain("Kaydırılabilir Karşılaştırma");
    expect(feast).toContain("Sokratik İpucu Kalkanı");
    expect(feast).toContain("İnteraktif Simülasyon");
    expect(feast).toContain("/araclar/birim-cember");
    expect(feast).toContain("FormulaCard");
    expect(feast).toContain("ExamTrapCard");
    expect(feast).toContain("MemoryHookCard");
    expect(feast).toContain("ComparisonCarousel");
  });

  it("fiyat tablosunda kayıtsız sütun ön izleme ve /ornek düğmesi", () => {
    expect(GUEST_PREVIEW_COLUMN).toBe("Ön İzleme (Kayıtsız)");
    expect(GUEST_PREVIEW_HREF).toBe("/ornek");
    expect(GUEST_PREVIEW_CTA).toContain("Kayıt Olmadan Örnek Dersi Gör");
    const cards = read("src/components/parity/subscription-cards.tsx");
    // Merkezi Kredi (3 Aralık 2026): paket karşılaştırma tablosu fiyat kartlarından kalktı (paket kilidi yok; yerine
    // "Hangi özellik kaç kredi?" tablosu). Misafirin /ornek düğmesi kalır.
    expect(cards).toContain("GUEST_PREVIEW_CTA");
    expect(cards).toContain("GUEST_PREVIEW_HREF");
    expect(cards).not.toMatch(/\[\"Misafir\"/);
    const rows = tierComparisonRows();
    for (const label of ["Örnek ders", "İnteraktif simülasyonlar", "Paylaşılan düello"]) {
      expect(rows.find((row) => row.label === label)?.guest).toBe(GUEST_PREVIEW_OPEN);
    }
  });

  it("kayıt adım 1 ve 3 ile ana sayfa kahramanı /ornek'e gider", () => {
    expect(HERO_FOOT.sample.href).toBe("/ornek");
    expect(HERO_FOOT.sample.label).toMatch(/örnek dersi incele/i);
    const wizard = read("src/app/kayit/signup-wizard.tsx");
    expect(wizard.match(/href=\"\/ornek\"/g)?.length).toBeGreaterThanOrEqual(1);
    expect(wizard).toContain("PreviewLessonLink");
    // 31 Ekim 2026 (Paket J1 #2): ilk adım "level" (sınıf + hedef sınav tek ekranda).
    expect(wizard).toMatch(/step === \"level\"[\s\S]*<PreviewLessonLink/);
    expect(wizard).toMatch(/step === \"account\"[\s\S]*<PreviewLessonLink/);
  });
});

describe("paket adları tutarlı", () => {
  it("haftalık paket adı tek kaynaktan; ana sayfa paket etiketlerini config.ts'ten kurar", () => {
    expect(WEEKLY_PLUS_PLAN_NAME).toBe("Sınav Haftası (7 Günlük Plus)");
    expect(read("src/components/parity/subscription-cards.tsx")).toContain("WEEKLY_PLUS_PLAN_NAME");
    // Merkezi Kredi (3 Aralık 2026): ana sayfa kartları "Sınav Haftası (₺349 / 7 gün · 350 Kredi)" biçiminde.
    expect(read("src/components/landing/landing-page.tsx")).toContain("planOfferLabel(grant");
    expect(PLAN_OFFER_LABELS[0]).toBe("Sınav Haftası (₺349 / 7 gün · 350 Kredi)");
  });

  it("ana sayfada Sigma kendi kartında, Paket Kredisi config.ts'ten; adet vaadi yok", () => {
    const landing = read("src/components/landing/landing-page.tsx");
    expect(landing).not.toContain("lp-sigma-strip");
    expect(landing).toContain('grant("sigma-aylik")');
    expect(landing).toContain('href="/fiyatlandirma"');
    expect(PLAN_ALLOWANCES.sigmaMonthly).toBe(2200);
    expect(read("src/lib/marketing/plan-copy.ts")).not.toContain("planWorkEquivalent");
  });
});
