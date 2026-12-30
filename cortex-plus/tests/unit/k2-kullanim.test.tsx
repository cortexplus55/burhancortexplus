// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  CREDIT_TAG_MIN,
  KEEP_WORK_LINE,
  PARENT_LINK_HREF,
  PARENT_LINK_LABEL,
  cheaperPath,
  creditTagLabel,
  earnedRows,
  outOfCreditsLine,
  proFeatureTitle,
  shortfallLine,
  usageBar,
  usageBreakdown,
  usagePeriodStart,
} from "@/lib/credits/usage-view";
import { FREE_PLAN_LOCKED_ACTIONS, FREE_PLAN_LOCKED_GATE_ACTIONS, freePlanLockedAction } from "@/lib/entitlements/plan-locks";
import { getGate } from "@/lib/entitlements/gate";
import { sheetContent } from "@/lib/entitlements/sheet-copy";
import { isPlanRequiredBody, planActionForPath } from "@/lib/credits/plan-required";
import { UpgradeSheet } from "@/components/entitlements/upgrade-sheet";
import { EntitlementUiProvider } from "@/components/entitlements/entitlement-ui";
import { InsufficientCreditsDialog } from "@/components/credits/insufficient-credits-dialog";
import { CreditTag } from "@/components/credits/credit-tag";
import { StudentShellProvider } from "@/lib/student/student-shell-context";
import { UI_V2_KEYS } from "@/lib/ui-v2/flags";
import { fixtureAccount } from "@/app/e2e/ana-ekran/fixture";
import { HER_TUS_PAGES } from "../e2e/her-tus-pages";
import type { EntitlementSnapshot } from "@/lib/entitlements/types";
import type { LedgerRow, WalletSummary } from "@/lib/credits/wallet-view";

/*
  K2 (17 Aralık 2026, denetim yol haritası; bayrak `ui.v2.kullanim`, kapalı): kullanım ekranı, kredi etiketleri, kilit
  rozetleri, sade yükseltme penceresi ve "kredi yetmedi" penceresi. Bayrak kapalıyken her yüzey bugünkü gibi.
  Örnekler ders bağımsız; fiyat, kredi ve ödeme akışı değişmez.
*/

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/krediler",
}));

afterEach(() => cleanup());

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const PRICES = { plusMonthly: 59_900, plusWeekly: 34_900, sigmaMonthly: 199_900 };

const PAID: WalletSummary = {
  periodCredits: 372,
  periodCreditsTotal: 600,
  periodExpiresAt: "2027-01-10T09:00:00.000Z",
  bonusTopupCredits: 0,
  totalCredits: 372,
  unlimited: false,
};

describe("kullanım görünümü (saf)", () => {
  it("kredi etiketi yalnız 8 Krediden pahalı işte; rakam tarifeden", () => {
    expect(CREDIT_TAG_MIN).toBe(8);
    expect(creditTagLabel("lesson")).toBeNull();
    expect(creditTagLabel("sketch_video")).toBeNull();
    expect(creditTagLabel("podcast", "v1")).toBe("15 Kredi");
    expect(creditTagLabel("podcast", "v2")).toBe("30 Kredi");
    expect(creditTagLabel("board_lesson", "v1")).toBeNull();
    expect(creditTagLabel("board_lesson", "v2")).toBe("25 Kredi");
    expect(creditTagLabel("video_lesson", "v2")).toBe("40 Kredi");
    expect(creditTagLabel("written_exam")).toBe("12 Kredi");
    expect(creditTagLabel("live_voice_minute")).toBe("15 Kredi / dk");
  });

  it("tek çubuk: kullanılan yüzde, kullanılan / toplam, dönem sonu; günlük kredide yarın", () => {
    expect(usageBar(PAID)).toEqual({ percent: 38, headline: "%38 kullanıldı", detail: "228 / 600 Kredi · dönem sonu 10 Ocak" });
    expect(usageBar({ ...PAID, periodCredits: 2, periodCreditsTotal: 5, freeDaily: true, periodExpiresAt: null })).toEqual({
      percent: 60,
      headline: "%60 kullanıldı",
      detail: "3 / 5 Kredi · yarın yenilenir",
    });
    // Paketi ya da günlük kredisi yok, kurucu: çubuk yok.
    expect(usageBar({ ...PAID, periodCreditsTotal: 0, periodCredits: 0 })).toBeNull();
    expect(usageBar({ ...PAID, periodExpiresAt: null })).toBeNull();
    expect(usageBar({ ...PAID, unlimited: true })).toBeNull();
    expect(usageBar(null)).toBeNull();
  });

  it("kredi bitince korkutmayan tek cümle; 'limit' ya da 'yenilenme' sözü yok (web paketi kendiliğinden yenilenmez)", () => {
    expect(outOfCreditsLine({ ...PAID, periodCredits: 0, totalCredits: 0 })).toBe("Bu dönemin kredisi bitti; dönem sonu 10 Ocak.");
    expect(outOfCreditsLine({ ...PAID, periodCredits: 0, totalCredits: 0, freeDaily: true })).toBe("Bugünün kredisi bitti; yarın yenilenir.");
    expect(outOfCreditsLine(PAID)).toBeNull();
    for (const line of [outOfCreditsLine({ ...PAID, totalCredits: 0 }), outOfCreditsLine({ ...PAID, totalCredits: 0, freeDaily: true })]) {
      expect(line).not.toMatch(/limit/i);
    }
  });

  it("döküm: özellik başına kaç kez ve kaç kredi, en çoktan en aza; iade geri alır, sıfır tutar sayılmaz", () => {
    const rows: LedgerRow[] = [
      { id: "1", created_at: "2026-12-16T10:00:00Z", entry_type: "debit", delta: -6, feature_key: "lesson" },
      { id: "2", created_at: "2026-12-16T11:00:00Z", entry_type: "debit", delta: -6, feature_key: "lesson" },
      { id: "3", created_at: "2026-12-16T12:00:00Z", entry_type: "debit", delta: -30, feature_key: "podcast" },
      { id: "4", created_at: "2026-12-16T12:05:00Z", entry_type: "debit", delta: -30, feature_key: "podcast" },
      { id: "5", created_at: "2026-12-16T12:06:00Z", entry_type: "refund", delta: 30, feature_key: "podcast" },
      { id: "6", created_at: "2026-12-16T13:00:00Z", entry_type: "debit", delta: 0, feature_key: "quiz" },
      { id: "7", created_at: "2026-12-16T14:00:00Z", entry_type: "welcome_grant", delta: 25 },
    ];
    const breakdown = usageBreakdown(rows);
    expect(usageBreakdown([...rows].reverse())).toEqual(breakdown);
    expect(breakdown.map((row) => [row.count, row.credits])).toEqual([
      [1, 30],
      [2, 12],
    ]);
    expect(breakdown[0]!.label).toMatch(/Podcast/);
  });

  it("K070 · aynı özellikte önceki dönemin iadesini bugünkü harcamadan düşmez", () => {
    const row = { created_at: "2026-12-28T08:00:00Z", feature_key: "podcast" };
    const debit = { ...row, id: "a", entry_type: "debit", delta: -30, idempotency_key: "a" };
    const refund = { ...row, id: "r", entry_type: "refund", delta: 30, idempotency_key: "refund:a" };
    const prior = { ...refund, id: "old", idempotency_key: "refund:old", created_at: "2026-12-28T09:00:00Z" };
    expect(usageBreakdown([prior, debit])).toEqual([{ label: "Podcast", count: 1, credits: 30 }]);
    expect(usageBreakdown([refund, debit])).toEqual([]);
    expect(usageBreakdown([debit, refund])).toEqual([]);
    expect(usageBreakdown([debit, { ...refund, delta: 5, feature_key: null }]))
      .toEqual([{ label: "Podcast", count: 1, credits: 25 }]);
  });

  it("hoş geldin ve davet kredileri ayrı satırda", () => {
    const earned = earnedRows([
      { id: "a", created_at: "2026-12-01T10:00:00Z", entry_type: "welcome_grant", delta: 25 },
      { id: "b", created_at: "2026-12-02T10:00:00Z", entry_type: "topup_grant", delta: 15, idempotency_key: "referral:x" },
      { id: "c", created_at: "2026-12-03T10:00:00Z", entry_type: "topup_grant", delta: 200, idempotency_key: "paytr:RC1" },
    ]);
    expect(earned).toEqual([
      { label: "Hoş geldin hediyesi", count: 1, credits: 25 },
      { label: "Davet hediyesi", count: 1, credits: 15 },
    ]);
  });

  it("dönemin başı: günlük kredide bugünün başı (İstanbul), pakette son yükleme, yoksa son 30 gün", () => {
    const now = new Date("2026-12-17T10:00:00.000Z");
    expect(usagePeriodStart({ freeDaily: true }, null, now)).toBe("2026-12-16T21:00:00.000Z");
    expect(usagePeriodStart(null, "2026-12-10T09:00:00.000Z", now)).toBe("2026-12-10T09:00:00.000Z");
    expect(usagePeriodStart(null, null, now)).toBe("2026-11-17T10:00:00.000Z");
  });

  it("'Bu iş 25 Kredi, sende 12 var' ve daha ucuz yol (yalnız bakiye yetiyorsa)", () => {
    expect(shortfallLine(25, 12)).toBe("Bu iş 25 Kredi, sende 12 var.");
    expect(cheaperPath({ path: "/api/learning/board", required: 25, available: 12, tariff: "v2" })).toEqual({
      label: "Tahtada değil, öğretmenin sohbette anlatsın",
      href: "/ogretmen",
      credits: 1,
    });
    expect(cheaperPath({ path: "/api/learning/board", required: 25, available: 0, tariff: "v2" })).toBeNull();
    expect(cheaperPath({ path: "/api/learning/exam-prep/video", required: 40, available: 30, tariff: "v2" })).toEqual({
      label: "Video yerine podcast dinle",
      href: "/studio/podcast",
      credits: 30,
    });
    expect(cheaperPath({ path: "/api/learning/exam-prep/video", required: 40, available: 20, tariff: "v2" })).toBeNull();
    expect(cheaperPath({ path: "/api/ai/chat", required: 1, available: 0 })).toBeNull();
  });
});

describe("kilitler (lib/entitlements)", () => {
  it("liste tek yerde; sunucu kapısı aynı listeyi okur", async () => {
    expect(FREE_PLAN_LOCKED_ACTIONS).toEqual([
      "PODCAST_GENERATE",
      "SKETCH_VIDEO_GENERATE",
      "VIDEO_GENERATE",
      "ORAL_EXAM_GENERATE",
      "PRACTICE_EXAM_GENERATE",
      "CRAM_SHEET_GENERATE",
    ]);
    expect(FREE_PLAN_LOCKED_GATE_ACTIONS).toEqual(["podcast.create", "video.create", "oral.start", "written.start", "cram.export"]);
    expect(read("src/lib/credits/free-plan.ts")).toContain('export { FREE_PLAN_LOCKED_ACTIONS } from "@/lib/entitlements/plan-locks";');
    expect(freePlanLockedAction("lesson.create")).toBe(false);
  });

  it("kilit yalnız planLocks açık ücretsiz hesapta; yoksa bugünkü kredi kapısı", () => {
    const free: EntitlementSnapshot = { plan: "free", balance: 100 };
    expect(getGate({ ...free, planLocks: true }, "podcast.create")).toEqual({ state: "locked", reason: "feature_requires_plus", requiredPlan: "plus" });
    expect(getGate({ ...free, planLocks: true }, "lesson.create").state).not.toBe("locked");
    expect(getGate(free, "podcast.create").reason).not.toBe("feature_requires_plus");
    expect(getGate({ plan: "plus", balance: 0, planLocks: true, quota: { remaining: 300, allowance: 600, usedPercent: 50 } }, "podcast.create").reason).not.toBe(
      "feature_requires_plus",
    );
  });

  it("sunucunun plus_required cevabı ve reddeden adres", () => {
    expect(isPlanRequiredBody({ code: "plus_required" })).toBe(true);
    expect(isPlanRequiredBody({ error: "plus_required" })).toBe(true);
    expect(isPlanRequiredBody({ code: "INSUFFICIENT_CREDITS" })).toBe(false);
    expect(planActionForPath("/api/learning/exam-prep/podcast")).toBe("podcast.create");
    expect(planActionForPath("/api/learning/exam-prep/video")).toBe("video.create");
    expect(planActionForPath("/api/learning/exam-prep/mock-exam")).toBe("written.start");
    expect(planActionForPath("/api/learning/exam-prep/cram-sheet")).toBe("cram.export");
    expect(planActionForPath(null)).toBe("lesson.create");
  });
});

describe("sade yükseltme penceresi", () => {
  const input = { reason: "feature_requires_plus" as const, action: "podcast.create" as const, prices: PRICES };

  it("bayrak kapalıyken bugünkü içerik aynen", () => {
    const old = sheetContent(input)!;
    expect(old.title).toBe("Podcast için kredi gerekli");
    expect(old.choose).toBeUndefined();
    expect(old.parentLink).toBeUndefined();
  });

  it("açıkken: 'Podcast Pro'da', üç kazanım satırı, Go ve Pro, altın 'Pro'yu aç', veli bağlantısı, çalışmalar yerinde", () => {
    const sheet = sheetContent({ ...input, usageV2: true })!;
    expect(sheet.title).toBe("Podcast Pro'da");
    expect(proFeatureTitle("Sözlü")).toBe("Sözlü Pro'da");
    expect(sheet.body).toHaveLength(3);
    expect(sheet.options.map((option) => [option.title, option.price])).toEqual([
      ["Go", "₺349 / 7 gün"],
      ["Pro", "₺599 / ay"],
    ]);
    expect(sheet.options.find((option) => option.title === "Pro")?.recommended).toBe(true);
    expect(sheet.primary).toMatchObject({ label: "Pro'yu aç", plan: "plus" });
    expect(sheet.primaryTone).toBe("gold");
    expect(sheet.parentLink).toEqual({ label: PARENT_LINK_LABEL, href: PARENT_LINK_HREF });
    expect(sheet.keepNote).toBe(KEEP_WORK_LINE);
    // Go tek seferlik paket: abonelik denmez; eski adlar görünmez.
    const text = JSON.stringify(sheet);
    expect(text).not.toMatch(/abonelik|Plus|Sigma|Sınav Haftası/);
  });

  it("uygulamada web fiyatı ve veli bağlantısı yok (native-payment-policy)", () => {
    const sheet = sheetContent({ ...input, usageV2: true, native: true })!;
    expect(sheet.options.every((option) => option.price === null)).toBe(true);
    expect(sheet.parentLink).toBeUndefined();
  });

  it("seçim ana düğmeyi değiştirir: Go seçilince 'Go'yu aç' ve haftalık paketin adresi", () => {
    const sheet = sheetContent({ ...input, usageV2: true })!;
    render(<UpgradeSheet content={sheet} onClose={() => undefined} />);
    expect(screen.getByRole("link", { name: "Pro'yu aç" }).getAttribute("href")).toBe("/pay?plan=plus&from=podcast.create");
    fireEvent.click(screen.getByRole("radio", { name: /Go/ }));
    expect(screen.getByRole("radio", { name: /Go/ }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("link", { name: "Go'yu aç" }).getAttribute("href")).toBe("/pay?plan=week&from=podcast.create");
    expect(screen.getByTestId("ent-parent-link").getAttribute("href")).toBe(PARENT_LINK_HREF);
    expect(screen.getByText(KEEP_WORK_LINE)).toBeTruthy();
  });
});

describe("kredi etiketi ve kredi yetmedi penceresi", () => {
  const withUsage = (children: React.ReactNode, usage: { tariff: "v1" | "v2"; planLocks: boolean } | null) => (
    <StudentShellProvider account={fixtureAccount("free")}>
      <EntitlementUiProvider prices={PRICES} usage={usage}>
        {children}
      </EntitlementUiProvider>
    </StudentShellProvider>
  );

  it("etiket bayrak kapalıyken yok; açıkken tarifenin rakamı", () => {
    const { container, rerender } = render(withUsage(<CreditTag feature="podcast" />, null));
    expect(container.textContent).toBe("");
    rerender(withUsage(<CreditTag feature="podcast" />, { tariff: "v2", planLocks: false }));
    expect(screen.getByTestId("credit-tag").textContent).toBe("30 Kredi");
    rerender(withUsage(<CreditTag feature="lesson" />, { tariff: "v2", planLocks: false }));
    expect(screen.queryByTestId("credit-tag")).toBeNull();
  });

  it("bayrak kapalıyken bugünkü cümle; açıkken bedel, bakiye, daha ucuz yol ve veli bağlantısı", () => {
    const shortfall = { required: 25, available: 12, deficit: 13 };
    const { rerender } = render(
      withUsage(<InsufficientCreditsDialog shortfall={shortfall} sourcePath="/api/learning/board" onClose={() => undefined} />, null),
    );
    expect(screen.getByText("Bu işlem için 25 Kredi gerekiyor; bakiyen 12 Kredi.")).toBeTruthy();
    expect(screen.queryByTestId("credit-cheaper")).toBeNull();
    expect(screen.queryByTestId("credit-parent-link")).toBeNull();
    rerender(
      withUsage(<InsufficientCreditsDialog shortfall={shortfall} sourcePath="/api/learning/board" onClose={() => undefined} />, {
        tariff: "v2",
        planLocks: false,
      }),
    );
    expect(screen.getByText("Bu iş 25 Kredi, sende 12 var.")).toBeTruthy();
    expect(screen.getByTestId("credit-cheaper").textContent).toBe("Tahtada değil, öğretmenin sohbette anlatsın · 1 Kredi");
    expect(screen.getByTestId("credit-parent-link").getAttribute("href")).toBe(PARENT_LINK_HREF);
  });
});

describe("bağlantılar ve bayrak", () => {
  it("bayrak kabuktan; araçlar sayfası ve sınav sabahı kartı yalnız bayrakla kapılı", () => {
    expect(UI_V2_KEYS).toContain("kullanim");
    expect(read("src/lib/student/parity-shell-props.ts")).toContain('uiV2("kullanim", userId)');
    expect(read("src/app/admin/feature-flags/page.tsx")).toContain('key: "ui.v2.kullanim"');
    expect(read("src/app/araclar/page.tsx")).toContain("const gated = studyo || Boolean(shell.usage);");
    expect(read("src/components/parity/tools-hub.tsx")).toContain("const on = Boolean(useEntitlementUi()?.usage);");
  });

  it("kredi sayfası bayrak kapalıyken bugünkü gövde; açıkken kullanım gövdesi", () => {
    const page = read("src/app/krediler/page.tsx");
    expect(page).toContain("if (shell.usage) {");
    expect(page).toContain("<UsagePageBody");
    expect(page).toContain("<CreditUsageBody summary={summary}");
  });

  it("süre bitimi e-postası bayrakla 'çalışmaların yerinde kalır' der; pahalı düğmelerde etiket", () => {
    expect(read("src/lib/email/plan-notice-mails.ts")).toContain('notice.kind === "expired" ? uiV2("kullanim", notice.userId)');
    expect(read("src/components/parity/mock-exam-setup.tsx")).toContain('<CreditTag feature="written_exam" />');
    expect(read("src/components/parity/video-lesson.tsx")).toContain('<CreditTag feature="video_lesson" />');
    expect(read("src/components/learning/studio/studio-shared.tsx")).toContain("<CreditTag feature={STUDIO_TAG_FEATURE[tool]} />");
    expect(read("src/components/board/board-launcher.tsx")).toContain("creditCostsFor(usage.tariff).board_lesson");
  });

  it("örnek ekranlar her-tuş listesinde", () => {
    for (const page of ["/e2e/kullanim", "/e2e/kullanim?ekran=studyo", "/e2e/kullanim?ekran=pencere", "/e2e/kullanim?ekran=yetmedi"]) {
      expect(HER_TUS_PAGES).toContain(page);
    }
  });
});
