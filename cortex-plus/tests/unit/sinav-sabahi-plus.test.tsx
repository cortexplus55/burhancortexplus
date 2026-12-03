// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { makeRecordingDb } from "./helpers/recording-db";

/*
  11 Kasım 2026 (ürün sahibinin kararı): sınav sabahı kâğıdı Plus'a özel; ücretsiz hesapta ilk dersin temel döngüsü
  süre sınırı olmadan açık, Plus'a özel olanlar adıyla söylenir.

   - Sayfa kapısı: kâğıt kredi işi olmadığı için karar sayfada (`plusOnlyLocked`). Ücretsiz hesapta kâğıt hiç
     yüklenmez, yükseltme ekranı açılır; Plus, Plus denemesi ve önizlemesi kapalı kurucu görür; "ücretsiz gibi gör"
     önizlemesindeki kurucu ücretsizdir.
   - Hazırlık sayfasındaki düğme ücretsizde "Plus" rozeti taşır ve kapıyı yerinde açar.
   - Metinler tek kaynaktan (`free-tier-copy.ts`) ve gerçek kapılarla aynı listeyi söyler.
*/

const h = vi.hoisted(() => ({
  db: null as unknown,
  loadCramSheet: null as unknown as ReturnType<typeof import("vitest").vi.fn>,
  push: null as unknown as ReturnType<typeof import("vitest").vi.fn>,
}));
h.loadCramSheet = vi.fn(async () => ({ sections: [], weakSpots: [], focusTopics: [], itemCount: 0, empty: true }));
h.push = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: h.push, replace: vi.fn(), refresh: vi.fn() }),
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@/lib/auth/session", () => ({
  requireStudentArea: async () => ({ supabase: h.db, user: { id: USER, email: "ogrenci@example.com" } }),
}));
vi.mock("@/lib/student/parity-shell-props", () => ({ loadParityShellProps: async () => ({}) }));
vi.mock("@/lib/supabase/server", () => ({ createServiceClient: () => h.db, createClient: async () => h.db }));
vi.mock("@/lib/learning/cram-sheet-load", () => ({ loadCramSheet: (...args: unknown[]) => (h.loadCramSheet as (...a: unknown[]) => unknown)(...args) }));
vi.mock("@/components/parity/sor-shell", () => ({
  ParitySorShell: ({ children }: { children: React.ReactNode }) => <div data-testid="shell">{children}</div>,
}));

import CramSheetPage from "@/app/deneme-sinavlari/[prepId]/sinav-sabahi/page";
import { PrepShareTools } from "@/components/parity/prep-share-tools";
import { plusOnlyLocked } from "@/lib/billing/node-free-meter";
import { FREE_TIER_SENTENCE } from "@/lib/billing/free-meters";
import {
  DOCUMENT_CREDIT_SENTENCE,
  FREE_FIRST_LESSON_SENTENCE,
  NO_FEATURE_LOCK_SENTENCE,
  PLUS_ONLY_SENTENCE,
  WELCOME_GIFT,
  WELCOME_GIFT_SENTENCE,
} from "@/lib/billing/free-tier-copy";
import { WELCOME_CREDITS, creditLabel, planCredits } from "@/lib/credits/config";
import { tierComparisonRows } from "@/lib/billing/tier-presentation";
import { beyondFreeMessage } from "@/lib/billing/free-reach";
import { CRAM_SHEET_NAME, CRAM_SHEET_TITLE, examPrepCramSheetHref } from "@/lib/learning/cram-sheet";
import { FAQ, PLUS_PLAN_POINTS, WEEK_PLAN_POINTS } from "@/lib/marketing/landing-content";
import { homeLine } from "@/lib/companion/voice";
import { renderWelcomeMail } from "@/lib/email/lifecycle-templates";

const USER = "00000000-0000-4000-8000-00000000aaaa";
const PREP = "00000000-0000-4000-8000-0000000000a1";
const read = (path: string) => readFileSync(path, "utf8");
const lower = (text: string) => text.toLocaleLowerCase("tr");

type Account = "free" | "plus" | "trial" | "founder" | "preview";

/** Hesap türüne göre abonelik, yönetici rolü ve önizleme satırı. */
function service(account: Account) {
  const plusRow = (extra: Record<string, unknown> = {}) => ({
    user_id: USER,
    status: "active",
    current_period_end: "2099-01-01T00:00:00.000Z",
    cancel_at_period_end: false,
    plans: { is_premium: true, tier: "plus", name: "Plus", slug: "plus-aylik", monthly_allowance: 7200 },
    ...extra,
  });
  const tables: Record<string, Record<string, unknown>[]> = {
    exam_preps: [{ id: PREP, user_id: USER, title: "Anatomi", exam_type: "universite", exam_date: null, target_score: 70 }],
    subscriptions: account === "plus" ? [plusRow()] : account === "trial" ? [plusRow({ trial_until: "2099-01-01T00:00:00.000Z" })] : [],
    admin_free_preview:
      account === "preview" ? [{ user_id: USER, started_at: "2026-11-01T00:00:00.000Z", remaining: 0, period_ends_at: "2099-01-01T00:00:00.000Z" }] : [],
  };
  const admin = account === "founder" || account === "preview";
  return makeRecordingDb(tables, { timeline: [], rpc: (name) => (name === "is_admin" ? { data: admin } : undefined) }).client;
}

async function openPage(account: Account) {
  h.db = service(account);
  render(await CramSheetPage({ params: Promise.resolve({ prepId: PREP }) }));
}

beforeEach(() => {
  h.loadCramSheet.mockClear();
  h.push.mockClear();
});
afterEach(() => cleanup());

describe("sınav sabahı kâğıdı: sayfa kapısı", () => {
  it("ücretsiz hesapta kâğıt yüklenmez; yükseltme ekranı açılır, kapanınca hazırlığa dönülür", async () => {
    await openPage("free");
    expect(h.loadCramSheet).not.toHaveBeenCalled();
    expect(screen.getByTestId("plus-only-gate")).toBeTruthy();
    expect(document.querySelector("#cram-title")).toBeNull();
    const dialog = screen.getByRole("dialog");
    // Merkezi Kredi (3 Aralık 2026): kapı tek pencereyi açar; paket kilidi dili yok.
    expect(dialog.textContent).toContain("Yetersiz Kredi");
    expect(dialog.textContent).not.toContain("Plus'ta");
    // Beklemek çözmez: geri sayım ve yenilenme saati yok.
    expect(dialog.textContent).not.toMatch(/yenilen/i);
    const upgrade = dialog.querySelector('a[href^="/pay"]')!;
    expect(decodeURIComponent(upgrade.getAttribute("href")!)).toContain(examPrepCramSheetHref(PREP));
    fireEvent.click(screen.getByRole("button", { name: "Kapat" }));
    expect(h.push).toHaveBeenCalledWith(`/deneme-sinavlari/${PREP}`);
  });

  it("Plus, Plus denemesi ve kurucu kâğıdı görür", async () => {
    for (const account of ["plus", "trial", "founder"] as const) {
      await openPage(account);
      expect(h.loadCramSheet, account).toHaveBeenCalledTimes(1);
      expect(document.querySelector("#cram-title")?.textContent, account).toBe(CRAM_SHEET_TITLE);
      expect(screen.queryByTestId("plus-only-gate"), account).toBeNull();
      cleanup();
      h.loadCramSheet.mockClear();
    }
  });

  it("'ücretsiz gibi gör' önizlemesindeki kurucu ücretsiz hesap gibi kilitlidir", async () => {
    await openPage("preview");
    expect(h.loadCramSheet).not.toHaveBeenCalled();
    expect(screen.getByTestId("plus-only-gate")).toBeTruthy();
  });

  it("karar yolun Plus adımlarıyla aynı işlevden; okuma düşerse kilit yok", async () => {
    expect(await plusOnlyLocked(service("free"), USER)).toBe(true);
    expect(await plusOnlyLocked(service("plus"), USER)).toBe(false);
    expect(await plusOnlyLocked(service("founder"), USER)).toBe(false);
    expect(await plusOnlyLocked(service("preview"), USER)).toBe(true);
    const broken = { from: () => { throw new Error("db down"); }, rpc: async () => { throw new Error("db down"); } };
    expect(await plusOnlyLocked(broken as never, USER)).toBe(false);
  });

  it("sayfa kâğıdı kapıdan sonra yükler; Suspense ve istemci modülünden fonksiyon yok", () => {
    const page = read("src/app/deneme-sinavlari/[prepId]/sinav-sabahi/page.tsx");
    expect(page.indexOf("plusOnlyLocked(service, user.id)")).toBeGreaterThan(0);
    expect(page.indexOf("plusOnlyLocked(service, user.id)")).toBeLessThan(page.indexOf("loadCramSheet(service"));
    expect(page).toContain('export const dynamic = "force-dynamic"');
    expect(page).not.toMatch(/<Suspense/);
    // İstemci dosyasından yalnız bileşen (JSX) alınır; fonksiyon çağrısı saf modüllerden.
    expect(read("src/lib/learning/cram-sheet.ts")).not.toMatch(/^"use client"/);
    expect(read("src/lib/billing/node-free-meter.ts")).not.toMatch(/^"use client"/);
  });
});

describe("hazırlık sayfasındaki düğme", () => {
  it("ücretsizde 'Plus' rozeti taşır ve yükseltme ekranını yerinde açar; adres durur", () => {
    render(<PrepShareTools prepId={PREP} cramSheetLocked />);
    const link = screen.getByText(CRAM_SHEET_TITLE).closest("a")!;
    expect(link.getAttribute("href")).toBe(examPrepCramSheetHref(PREP));
    expect(screen.getByTestId("cram-sheet-plus").textContent).toBe("Plus");
    expect(link.getAttribute("aria-label")).toBe(`${CRAM_SHEET_NAME}, Plus'ta`);
    expect(screen.queryByRole("dialog")).toBeNull();
    const click = fireEvent.click(link);
    // preventDefault: sayfaya gidilmez.
    expect(click).toBe(false);
    expect(screen.getByRole("dialog").textContent).toContain("Yetersiz Kredi");
    fireEvent.click(screen.getByRole("button", { name: "Kapat" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Plus'ta rozet ve kapı yok; bağlantı kâğıda gider", () => {
    render(<PrepShareTools prepId={PREP} />);
    const link = screen.getByText(CRAM_SHEET_TITLE).closest("a")!;
    expect(screen.queryByTestId("cram-sheet-plus")).toBeNull();
    expect(link.getAttribute("aria-label")).toBeNull();
    expect(fireEvent.click(link)).toBe(true);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("hazırlık sayfası kilidi yolun Plus adımlarıyla aynı okumadan verir", () => {
    const page = read("src/app/deneme-sinavlari/[prepId]/page.tsx");
    expect(page).toContain("cramSheetLocked: skipKinds.size > 0");
    // 29 Kasım 2026: giriş "Araçlar" penceresinde; kilitliyse "Plus" rozeti (kapı kâğıdın sayfasında).
    expect(read("src/components/parity/exam-prep-home.tsx")).toContain('{shareTools?.cramSheetLocked ? <span className="cp-prep-extra-plus">Plus</span> : null}');
  });
});

describe("metinler gerçek davranışı söyler", () => {
  /*
    Merkezi Kredi (3 Aralık 2026, Burhan'ın kararı): ücretsiz katman sayaç ve "ilk ders ücretsiz" cümlesiyle değil, bir
    kez verilen hoş geldin hediyesiyle anlatılır; paket bazlı özellik kilidi yok. Bu bölüm kopyanın tek kaynaktan
    (`free-tier-copy.ts`, `config.ts`) geldiğini tutar. Sayfa kapısı (yukarısı) kilit mantığının işidir.
  */
  it("hoş geldin hediyesi bir kez ve onaylı hesaba; 'sınırsız' denmez", () => {
    expect(WELCOME_GIFT).toBe(`${creditLabel(WELCOME_CREDITS)} Hediye`);
    expect(WELCOME_GIFT_SENTENCE).toBe(
      `Google ile girdiğinde ya da e-postanı onayladığında hesabına bir kez ${creditLabel(WELCOME_CREDITS)} Hediye tanımlanır.`,
    );
    // Eski adlar yeni cümleye bağlı (geçiş dönemi takma adları).
    expect(FREE_FIRST_LESSON_SENTENCE).toBe(WELCOME_GIFT_SENTENCE);
    expect(PLUS_ONLY_SENTENCE).toBe(NO_FEATURE_LOCK_SENTENCE);
    expect(FREE_TIER_SENTENCE).toBe(`${WELCOME_GIFT} ile her özellik`);
    for (const line of [WELCOME_GIFT_SENTENCE, NO_FEATURE_LOCK_SENTENCE, FREE_TIER_SENTENCE]) {
      expect(lower(line)).not.toContain("sınırsız");
      expect(line).not.toMatch(/(?<!Cortex )Plus'ta|Plus'a özel|ilk ders/);
    }
  });

  it("kilit cümlesi yok: kapı işin kredisini ve yolunu söyler", () => {
    expect(beyondFreeMessage(CRAM_SHEET_NAME)).toBe(
      `${CRAM_SHEET_NAME} için kredin yetmiyor. ${FREE_TIER_SENTENCE} açık; paket ya da süresiz Ek Kredi alarak devam edebilirsin.`,
    );
    expect(beyondFreeMessage(CRAM_SHEET_NAME)).not.toMatch(/Plus'ta/);
    expect(NO_FEATURE_LOCK_SENTENCE).toContain("Sınav Sabahı Kağıdı");
    expect(NO_FEATURE_LOCK_SENTENCE).toContain("Canlı Sesli Öğretmen");
  });

  it("fiyat tablosu: kilit satırı yok; kredi, hediye, 0 Kredi tekrar açma ve iade satırları", () => {
    const rows = tierComparisonRows();
    expect(rows.find((row) => row.label === "Kredi")).toMatchObject({
      free: `${WELCOME_GIFT} (bir kez)`,
      plus: `Ayda ${creditLabel(planCredits("plus-aylik")!)}`,
    });
    expect(rows.find((row) => row.label === "Açılmış içeriği tekrar açma")?.free).toBe(creditLabel(0));
    expect(rows.find((row) => row.label === "Üretim yarıda kalırsa")?.free).toBe("Kredi otomatik iade");
    for (const row of rows) {
      expect(`${row.free} ${row.plus} ${row.sigma}`, row.label).not.toMatch(/Plus'ta|Kapalı|Haftada|haftalık/);
    }
    // Elle yazılmış eski sayaç cümlesi kalmadı.
    expect(read("src/lib/billing/tier-presentation.ts")).not.toContain('"Haftada 3 ders, günde 3 mesaj, günde 1 fotoğraf"');
  });

  it("fiyat ve abonelik sayfasının açıklaması hoş geldin hediyesini tek kaynaktan alır", () => {
    expect(read("src/app/fiyatlandirma/page.tsx")).toContain("${WELCOME_GIFT_SENTENCE}");
    expect(read("src/components/marketing/premium-plan-hero.tsx")).toContain("WELCOME_GIFT_SENTENCE");
    for (const path of ["src/app/fiyatlandirma/page.tsx", "src/components/marketing/premium-plan-hero.tsx", "src/app/ozellikler/page.tsx"]) {
      const source = read(path);
      expect(source, path).not.toContain("Kart istemiyoruz");
      expect(source, path).not.toContain("FREE_FIRST_LESSON_SENTENCE");
      expect(source, path).not.toContain("ücretsiz planda da açık");
    }
    expect(read("src/app/ozellikler/page.tsx")).toContain("WELCOME_GIFT_SENTENCE");
    // Merkezi Kredi (3 Aralık 2026): /krediler "Kredi & Kullanım" oldu; paket kilidi cümlesi yok.
    expect(read("src/app/krediler/page.tsx")).not.toContain("PLUS_ONLY_SENTENCE");
  });

  it("SSS 'Ücretsiz neler yapabilirim?' hediyeyi ve kilit olmadığını söyler; paket kartları kilit anlatmaz", () => {
    const free = FAQ.find((item) => item.q === "Ücretsiz neler yapabilirim?")!.a;
    expect(free).toContain(WELCOME_GIFT_SENTENCE);
    expect(free).toContain(NO_FEATURE_LOCK_SENTENCE);
    expect(free).not.toMatch(/toplam \d+ sayfa|Plus'ta|ilk dersin/);
    const plus = `${PLUS_PLAN_POINTS.join(" ")} ${WEEK_PLAN_POINTS.join(" ")}`;
    expect(plus).toContain("Bütün özellikler açık");
    expect(lower(plus)).not.toContain("sınırsız ders");
  });

  it("hoş geldin e-postası ücretsiz başlangıcı aynı cümlelerle anlatır", () => {
    const mail = renderWelcomeMail({
      firstName: null,
      via: "google",
      needsVerification: false,
      exam: null,
      next: null,
      ctaUrl: "https://cortexplus.app/ogretmen",
      createUrl: "https://cortexplus.app/deneme-sinavlari/olustur",
      solveUrl: "https://cortexplus.app/soru-coz",
    });
    expect(mail.text).toContain(WELCOME_GIFT_SENTENCE.replace(/\.$/, ""));
    expect(mail.text).toContain(NO_FEATURE_LOCK_SENTENCE);
    expect(mail.text).toContain(DOCUMENT_CREDIT_SENTENCE.replace(/\.$/, ""));
    expect(mail.text).not.toMatch(/Haftada|haftalık ders|günde \d+ öğretmen mesajı|ayda \d+ fotoğraf|1\. konusu tamamen açık/);
  });

  it("sınav günü satırı kilitli hesaba kâğıdı önermez", () => {
    const signals = { firstName: null, mood: null, streak: 0, daysSinceLast: 0, examDaysLeft: 0, hour: 9, seed: "2026-11-11" };
    expect(homeLine(signals).text).toContain("sınav sabahı kâğıdıyla");
    const locked = homeLine({ ...signals, cramSheetLocked: true });
    expect(locked.reason).toBe("exam_day");
    expect(lower(locked.text)).not.toContain("kâğıd");
    expect(read("src/app/ogretmen/page.tsx")).toContain("cramSheetLocked: account?.showsUpgradeChrome === true");
  });
});
