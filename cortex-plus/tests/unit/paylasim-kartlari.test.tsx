/** @vitest-environment jsdom */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { WELCOME_CREDITS } from "@/lib/credits/config";
import {
  LEVEL_SHARE_MIN,
  SHARE_SIZES,
  STREAK_SHARE_MIN,
  activityShareLabel,
  monoCaps,
  shareCardFor,
  shareDisplayName,
  shareFileName,
  shareFooterLine,
  shareInviteUrl,
} from "@/lib/share/share-card";
import { SYSTEM_SHARE_FONTS, paintShareCard, wrapLines } from "@/lib/share/paint-share-card";
import { captureReferralFromSearch, REFERRAL_SESSION_KEY } from "@/lib/credits/referral-capture";

/*
  Paylaşım kartları (11 Aralık 2026, L-3): kart yalnız öğrencinin kendi kaydındaki sayıdan kurulur, veri yoksa kart
  sunulmaz (bekçi); çizim yalnız verilen içeriği çizer (ad yalnız açıkça istenince), QR davet bağlantısıdır.
*/

const ROOT = join(__dirname, "..", "..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8").replace(/\r\n/g, "\n");

describe("veri yokken kart sunulmaz", () => {
  it("seri: iki günden kısa, sayı değil ya da tam sayı değilse yok", () => {
    for (const days of [null, undefined, 0, 1, -3, 2.5, Number.NaN]) expect(shareCardFor({ kind: "streak", days })).toBeNull();
    expect(STREAK_SHARE_MIN).toBe(2);
    const card = shareCardFor({ kind: "streak", days: 12 })!;
    expect(card.big).toBe("12");
    expect(card.title).toEqual([{ text: "gün " }, { text: "üst üste.", italic: true }]);
    expect(card.body).toBe("Her gün bir adım. Bugün de çalıştım.");
  });

  it("seviye: 1. seviye ya da yıldızı olmayan kayıt yok; yıldız Türkçe biçimde", () => {
    expect(LEVEL_SHARE_MIN).toBe(2);
    expect(shareCardFor({ kind: "level", level: 1, stars: 40 })).toBeNull();
    expect(shareCardFor({ kind: "level", level: 5, stars: null })).toBeNull();
    expect(shareCardFor({ kind: "level", level: 5, stars: 0 })).toBeNull();
    const card = shareCardFor({ kind: "level", level: 7, stars: 1240 })!;
    expect(card.kicker).toBe("YENİ SEVİYE");
    expect(card.lead).toEqual({ text: "Seviye", tone: "white" });
    expect(card.big).toBe("7");
    expect(card.body).toBe("1.240 yıldız topladım.");
  });

  it("sınav sonucu yalnız not yükseldiyse; eşit, düşük, aralık dışı ya da hazırlık adı yoksa yok", () => {
    expect(shareCardFor({ kind: "exam", prepTitle: "A", baseline: 70, score: 70 })).toBeNull();
    expect(shareCardFor({ kind: "exam", prepTitle: "A", baseline: 70, score: 60 })).toBeNull();
    expect(shareCardFor({ kind: "exam", prepTitle: "A", baseline: null, score: 80 })).toBeNull();
    expect(shareCardFor({ kind: "exam", prepTitle: "A", baseline: 40, score: 120 })).toBeNull();
    expect(shareCardFor({ kind: "exam", prepTitle: "  ", baseline: 40, score: 80 })).toBeNull();
    const card = shareCardFor({ kind: "exam", prepTitle: "kimya vize hazırlığı", baseline: 42, score: 78 })!;
    expect(card.kicker).toBe("KİMYA VİZE HAZIRLIĞI");
    expect(card.lead).toEqual({ text: "42 →", tone: "muted" });
    expect(card.big).toBe("78");
    expect(card.title).toEqual([{ text: "+36 puan. " }, { text: "Oldu.", italic: true }]);
    expect(card.body).toBe("Başlangıç seviyem 42 idi; sınavdan 78 aldım.");
  });

  it("etkinlik sonucu: ölçülmemiş, sıfır doğru, toplamdan fazla doğru ya da puansız tür yok", () => {
    const base = { kind: "activity" as const, activity: "Konu testi", topic: "Hücre" };
    expect(shareCardFor({ ...base, correct: 0, total: 5 })).toBeNull();
    expect(shareCardFor({ ...base, correct: 3, total: 0 })).toBeNull();
    expect(shareCardFor({ ...base, correct: 6, total: 5 })).toBeNull();
    expect(shareCardFor({ ...base, activity: null, correct: 4, total: 5 })).toBeNull();
    expect(activityShareLabel("podcast")).toBeNull();
    expect(activityShareLabel("written_exam")).toBeNull();
    expect(activityShareLabel("quiz")).toBe("Konu testi");
    const card = shareCardFor({ ...base, correct: 4, total: 5 })!;
    expect(card.kicker).toBe("KONU TESTİ");
    expect(card.big).toBe("4/5");
    expect(card.body).toBe("Hücre");
  });
});

describe("biçim, metin ve davet", () => {
  it("iki biçim: hikâye 1080×1920, gönderi 1080×1350; dosya adı Türkçe harfsiz", () => {
    expect(SHARE_SIZES).toEqual({ story: { width: 1080, height: 1920 }, post: { width: 1080, height: 1350 } });
    const card = shareCardFor({ kind: "streak", days: 5 })!;
    expect(shareFileName(card, "story")).toBe("cortex-plus-seri-5-hikaye.png");
    expect(shareFileName(card, "post")).toBe("cortex-plus-seri-5-gonderi.png");
  });

  it("mono satır Türkçe büyük harf; alt satırdaki hediye sayısı kredi tablosundan", () => {
    expect(monoCaps("ilk ışık")).toBe("İLK IŞIK");
    expect(shareFooterLine()).toBe(`CORTEXPLUS.APP · ${WELCOME_CREDITS} KREDİ HEDİYE`);
  });

  it("QR ana sayfaya davet koduyla gider; geçersiz kod eklenmez", () => {
    expect(shareInviteUrl("https://cortexplus.app/", "AB12CD")).toBe("https://cortexplus.app/?ref=AB12CD");
    expect(shareInviteUrl("https://cortexplus.app", null)).toBe("https://cortexplus.app/");
    expect(shareInviteUrl("https://cortexplus.app", "a b<c>")).toBe("https://cortexplus.app/");
  });

  it("ad: yalnız ilk ad; e-posta ya da harfsiz değer ad değil", () => {
    expect(shareDisplayName("deniz yılmaz")).toBe("Deniz");
    expect(shareDisplayName("ışıl")).toBe("Işıl");
    expect(shareDisplayName("ogrenci@example.com")).toBeNull();
    expect(shareDisplayName("   ")).toBeNull();
    expect(shareDisplayName("1234")).toBeNull();
  });
});

type Call = { op: string; text?: string; font?: string; args?: number[] };

function fakeContext() {
  const calls: Call[] = [];
  const gradient = { addColorStop: vi.fn() };
  const ctx = {
    fillStyle: "" as unknown,
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    globalAlpha: 1,
    fillRect: (...args: number[]) => calls.push({ op: "fillRect", args }),
    fillText: (text: string, x: number, y: number) => calls.push({ op: "fillText", text, font: ctx.font, args: [x, y] }),
    measureText: (text: string) => {
      const size = Number(/(\d+)px/.exec(ctx.font)?.[1] ?? 16);
      return { width: text.length * size * 0.55 } as TextMetrics;
    },
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    beginPath: () => undefined,
    moveTo: () => undefined,
    lineTo: () => undefined,
    arcTo: () => undefined,
    closePath: () => undefined,
    fill: () => calls.push({ op: "fill" }),
    save: () => undefined,
    restore: () => undefined,
    drawImage: () => calls.push({ op: "drawImage" }),
  };
  return { ctx, calls };
}

describe("çizim", () => {
  const card = shareCardFor({ kind: "exam", prepTitle: "Fizik final", baseline: 50, score: 74 })!;

  it("içeriği, alt satırı ve QR'ı çizer; ad yalnız verilirse", () => {
    for (const format of ["story", "post"] as const) {
      const { ctx, calls } = fakeContext();
      paintShareCard(ctx as never, { card, format, fonts: SYSTEM_SHARE_FONTS, qrData: "https://cortexplus.app/?ref=AB12CD", logo: null, name: null });
      const texts = calls.filter((call) => call.op === "fillText").map((call) => call.text);
      expect(texts).toEqual(
        expect.arrayContaining(["Cortex Plus", "FİZİK FİNAL", "50 →", "74", "+24 puan. ", "Oldu.", "Sen de başla", shareFooterLine()]),
      );
      expect(texts.join(" ")).toContain("Başlangıç seviyem 50 idi;");
      expect(texts).not.toContain("Deniz");
      // QR: yüzlerce modül kutusu, hepsi tuvalin içinde.
      const rects = calls.filter((call) => call.op === "fillRect" && call.args![2]! < 40);
      expect(rects.length).toBeGreaterThan(100);
      const { width, height } = SHARE_SIZES[format];
      for (const call of calls.filter((entry) => entry.op === "fillText")) {
        expect(call.args![0]).toBeGreaterThanOrEqual(0);
        expect(call.args![0]).toBeLessThanOrEqual(width);
        expect(call.args![1]).toBeLessThanOrEqual(height);
      }
    }
    const { ctx, calls } = fakeContext();
    paintShareCard(ctx as never, { card, format: "story", fonts: SYSTEM_SHARE_FONTS, qrData: "https://x/", logo: null, name: "Deniz" });
    expect(calls.some((call) => call.op === "fillText" && call.text === "Deniz")).toBe(true);
  });

  it("italik vurgu serif italik yazı tipiyle; büyük sayı genişliğe sığacak kadar küçülür", () => {
    const { ctx, calls } = fakeContext();
    const long = shareCardFor({ kind: "activity", activity: "Konu testi", correct: 120, total: 125, topic: null })!;
    paintShareCard(ctx as never, { card: long, format: "post", fonts: SYSTEM_SHARE_FONTS, qrData: "https://x/", logo: null, name: null });
    const big = calls.find((call) => call.op === "fillText" && call.text === "120/125")!;
    const size = Number(/(\d+)px/.exec(big.font!)![1]);
    expect(size * 0.55 * "120/125".length).toBeLessThanOrEqual(1080 - 144);
    const { ctx: ctx2, calls: calls2 } = fakeContext();
    paintShareCard(ctx2 as never, { card: shareCardFor({ kind: "streak", days: 3 })!, format: "story", fonts: SYSTEM_SHARE_FONTS, qrData: "https://x/", logo: null, name: null });
    expect(calls2.find((call) => call.text === "üst üste.")!.font).toMatch(/^italic 500 /);
  });

  it("uzun gövde en çok üç satır ve '…' ile biter", () => {
    const { ctx } = fakeContext();
    ctx.font = "400 40px x";
    const lines = wrapLines(ctx as never, Array.from({ length: 80 }, () => "kelime").join(" "), 600, 3);
    expect(lines).toHaveLength(3);
    expect(lines[2]!.endsWith("…")).toBe(true);
  });
});

describe("davet kodu kayda taşınır", () => {
  beforeEach(() => window.sessionStorage.clear());

  it("tanıtım sayfası geçerli kodu sekme belleğine yazar; bozuk kodu yazmaz", () => {
    expect(captureReferralFromSearch("?ref=AB12CD")).toBe("AB12CD");
    expect(window.sessionStorage.getItem(REFERRAL_SESSION_KEY)).toBe("AB12CD");
    window.sessionStorage.clear();
    expect(captureReferralFromSearch("?ref=%3Cscript%3E")).toBeNull();
    expect(window.sessionStorage.getItem(REFERRAL_SESSION_KEY)).toBeNull();
  });

  it("kayıt sihirbazı ve ilk açılış kaydı aynı anahtarı okur; tanıtım sayfası yakalayıcıyı çizer", () => {
    expect(read("src/app/kayit/signup-wizard.tsx")).toContain("sessionStorage.getItem(REFERRAL_SESSION_KEY)");
    expect(read("src/lib/platform/first-run-signup.ts")).toContain("sessionStorage.getItem(REFERRAL_SESSION_KEY)");
    expect(read("src/components/landing/landing-page.tsx")).toContain("<ReferralCapture />");
  });
});

describe("girişler ve yerel eklenti", () => {
  it("beş giriş: seri penceresi, seviye kutlaması, etkinlik sonucu, sınav sonrası kartı, profil", () => {
    expect(read("src/components/parity/journey-dialog.tsx")).toMatch(/ShareCardButton card=\{\{ kind: "streak"/);
    expect(read("src/components/parity/gamification-host.tsx")).toMatch(/shareCardFor\(\{ kind: "level"/);
    expect(read("src/components/parity/exam-node/result.tsx")).toMatch(/kind: "activity"/);
    expect(read("src/components/parity/exam-result-card.tsx")).toMatch(/kind: "exam"/);
    expect(read("src/components/parity/profile-identity.tsx")).toContain("function ProfileShareRow");
    expect(read("src/components/mobile/mobile-profile.tsx")).toContain("<ProfileShareRow");
  });

  it("@capacitor/filesystem kayıtlı; iOS bildirimi FileTimestamp C617.1; Android'de yeni izin yok", () => {
    expect(JSON.parse(read("package.json")).dependencies["@capacitor/filesystem"]).toBe("8.1.6");
    expect(read("android/capacitor.settings.gradle")).toContain("include ':capacitor-filesystem'");
    expect(read("android/app/capacitor.build.gradle")).toContain("implementation project(':capacitor-filesystem')");
    expect(read("ios/App/CapApp-SPM/Package.swift")).toContain('.product(name: "CapacitorFilesystem", package: "CapacitorFilesystem")');
    expect(read("ios/App/App/PrivacyInfo.xcprivacy")).toContain("NSPrivacyAccessedAPICategoryFileTimestamp");
    expect(read("android/app/src/main/AndroidManifest.xml")).not.toMatch(/EXTERNAL_STORAGE/);
    expect(read("src/lib/share/share-image.ts")).toContain("Directory.Cache");
  });

  it("kart ağ isteği yapmaz; sunucuya yalnız profil ucu gider", () => {
    for (const file of ["src/lib/share/share-card.ts", "src/lib/share/paint-share-card.ts", "src/lib/share/share-card-render.ts", "src/lib/share/share-image.ts"]) {
      expect(read(file), file).not.toMatch(/fetch\(/);
    }
    expect(read("src/components/share/share-card-dialog.tsx").match(/fetch\(/g)).toHaveLength(1);
  });
});

// ── Önizleme ──────────────────────────────────────────────────────────────────────────────────

vi.mock("@/lib/share/share-card-render", () => ({
  renderShareCard: vi.fn(async () => ({ canvas: { toDataURL: () => "data:image/png;base64,AAAA" } })),
  canvasToPng: vi.fn(async () => new Blob(["x"], { type: "image/png" })),
}));
vi.mock("@/lib/share/share-image", () => ({
  shareCardImage: vi.fn(async () => "downloaded"),
  SHARE_OUTCOME_COPY: { shared: null, cancelled: null, downloaded: "Kart indirildi.", link: "bağlantı", unavailable: "olmadı" },
}));

describe("önizleme penceresi", () => {
  afterEach(cleanup);

  it("veri yoksa düğme yok; varsa açılır, ad anahtarı yalnız izinliyse, Esc kapatır", async () => {
    const { ShareCardButton } = await import("@/components/share/share-card-button");
    const { container } = render(<ShareCardButton card={{ kind: "streak", days: 1 }} label="Seriyi paylaş" />);
    expect(container.innerHTML).toBe("");
    cleanup();

    const profile = { inviteUrl: "https://cortexplus.app/?ref=AB12CD", name: "Deniz", nameAllowed: true };
    render(<ShareCardButton card={{ kind: "streak", days: 9 }} label="Seriyi paylaş" profile={profile} />);
    fireEvent.click(screen.getByRole("button", { name: "Seriyi paylaş" }));
    const dialog = await screen.findByRole("dialog", { name: "Kartını paylaş" });
    expect(await screen.findByTestId("share-preview")).toBeTruthy();
    const toggle = screen.getByRole("checkbox", { name: "Adımı göster" }) as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    expect(screen.getByRole("radio", { name: /Hikâye/ }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Paylaş" }));
    expect(await screen.findByText("Kart indirildi.")).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(dialog.isConnected).toBe(false);
  });

  it("ad gösterilemiyorsa anahtar hiç çizilmez", async () => {
    const { ShareCardButton } = await import("@/components/share/share-card-button");
    const profile = { inviteUrl: "https://cortexplus.app/", name: null, nameAllowed: false };
    render(<ShareCardButton card={{ kind: "level", level: 3, stars: 260 }} label="Seviyeni paylaş" profile={profile} />);
    fireEvent.click(screen.getByRole("button", { name: "Seviyeni paylaş" }));
    await screen.findByRole("dialog", { name: "Kartını paylaş" });
    expect(screen.queryByRole("checkbox", { name: "Adımı göster" })).toBeNull();
  });
});
