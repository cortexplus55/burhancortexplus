// @vitest-environment jsdom
/*
  T-1 (10 Aralık 2026): mobil kabuğun son hâli. Saf yardımcılar (yönelme eki, sınav şeridi, açılış seçimi, iki tonlu
  başlık, halka yüzdesi, adım satırı), ilk ekranın cümleleri (sayılar `config.ts`'ten), kurulumun ön dolu tarihi, tek
  ikon dili (emoji ve 3B simgenin çizgi ikon ikizi) ve mobil kabuk dosyalarında emoji taraması.
*/
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { CREDIT_COSTS, WELCOME_CREDITS } from "@/lib/credits/config";
import {
  examStripItems,
  homeStepMeta,
  initialHomePrepId,
  ringPercent,
  shortPrepLabel,
  stripDateLabel,
  turkishDative,
  twoToneTitle,
} from "@/lib/mobile/home";
import { firstRunExamSpan, firstRunGoalLabel, firstScreenCreditLine, firstScreenSubline } from "@/lib/mobile/first-screen";
import { storedReadinessPct } from "@/lib/learning/home-cockpit";
import { MASTERY_FORMULA_VERSION } from "@/lib/learning/learning-tracking";
import { firstRunExamLeadDays } from "@/lib/platform/first-run";
import { splitLeadingEmoji } from "@/lib/ui/emoji-label";
import { EMOJI_LINE, ICON_3D_LINE, lineIconForEmoji } from "@/components/ui/line-icon-map";
import { ICON_3D_NAMES } from "@/components/ui/icon-3d";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/ogretmen" }));

afterEach(cleanup);

const root = path.resolve(__dirname, "../..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

describe("yönelme eki (soru çubuğu)", () => {
  it("Türkçe ünlü uyumu ve kaynaştırma", () => {
    expect(turkishDative("Aras")).toBe("Aras'a");
    expect(turkishDative("Bilge")).toBe("Bilge'ye");
    expect(turkishDative("Duru")).toBe("Duru'ya");
    expect(turkishDative("Kerem")).toBe("Kerem'e");
    expect(turkishDative("Ada")).toBe("Ada'ya");
    expect(turkishDative("İrem")).toBe("İrem'e");
    expect(turkishDative("Umut")).toBe("Umut'a");
    expect(turkishDative("Gül")).toBe("Gül'e");
  });
});

describe("sınav şeridi", () => {
  const rows = [
    { prepId: "gecmis", daysLeft: -2, examDate: "2026-12-08", subject: "Fizik", title: "Fizik" },
    { prepId: "tarihsiz", daysLeft: null, examDate: null, subject: "Matematik", title: "Matematik · Türev" },
    { prepId: "uzak", daysLeft: 40, examDate: "2027-01-19", subject: "Kimya", title: "Kimya" },
    { prepId: "yakin", daysLeft: 3, examDate: "2026-12-13", subject: "Biyoloji", title: "Biyoloji" },
  ];

  it("sınavı geçmiş yok; tarihliler en yakın önce, sonra tarihsizler", () => {
    const items = examStripItems(rows);
    expect(items.map((item) => item.prepId)).toEqual(["yakin", "uzak", "tarihsiz"]);
    expect(items[0]).toMatchObject({ dateLabel: "13 ARA", daysLeft: 3, shortLabel: null });
    expect(items[2]).toMatchObject({ dateLabel: null, shortLabel: "Mat." });
  });

  it("tarih etiketi ve kısa ad (en çok 8 harf, kelime ortasında kesilmez ya da kısaltma)", () => {
    expect(stripDateLabel("2026-12-22")).toBe("22 ARA");
    expect(stripDateLabel("2027-01-05")).toBe("5 OCA");
    expect(stripDateLabel("bozuk")).toBeNull();
    expect(shortPrepLabel("Kimya", "Kimya · Mol")).toBe("Kimya");
    expect(shortPrepLabel(null, "Organik Kimyaya Giriş")).toBe("Organik");
    expect(shortPrepLabel("İngilizce", "İngilizce Okuma")).toBe("İng.");
    expect(shortPrepLabel("Türk Dili ve Edebiyatı", null)).toBe("Türk");
    expect([...shortPrepLabel("Edebiyat", null)].length).toBeLessThanOrEqual(8);
  });

  it("açılış seçimi: hatırlanan > son çalışılan > şeridin ilki", () => {
    const items = examStripItems(rows);
    expect(initialHomePrepId(items, rows, "uzak", "yakin")).toBe("uzak");
    expect(initialHomePrepId(items, rows, "gecmis", "uzak")).toBe("uzak");
    expect(initialHomePrepId(items, rows, null, null)).toBe("yakin");
    expect(initialHomePrepId([], rows, null, null)).toBe("gecmis");
  });
});

describe("hazırlık odağı", () => {
  it("iki tonlu başlık, halka yüzdesi, adım satırı", () => {
    expect(twoToneTitle("Biyoloji  Hücre Bölünmeleri")).toEqual({ muted: "Biyoloji", rest: "Hücre Bölünmeleri" });
    expect(twoToneTitle("Türev")).toEqual({ muted: null, rest: "Türev" });
    expect(ringPercent(46.6)).toBe(47);
    expect(ringPercent(undefined)).toBe(0);
    expect(ringPercent(140)).toBe(100);
    expect(homeStepMeta(12, CREDIT_COSTS.lesson)).toBe(` · 12 dk · ${CREDIT_COSTS.lesson} Kredi`);
    expect(homeStepMeta(null, 0)).toBe(" · 0 Kredi");
  });

  it("halkanın yüzdesi kayıtlı Genel Hazırlık'tan; formül eskiyse ya da ölçüm yoksa 0", () => {
    expect(storedReadinessPct({ version: 1, formula: MASTERY_FORMULA_VERSION, examReadinessPct: 63.4 })).toBe(63);
    expect(storedReadinessPct({ version: 1, formula: MASTERY_FORMULA_VERSION - 1, examReadinessPct: 99 })).toBe(0);
    expect(storedReadinessPct(null)).toBe(0);
  });
});

describe("yeni öğrencinin ilk ekranı", () => {
  it("alt satır ilk açılış cevaplarından; hedef ya da süre yoksa yalnız ikinci cümle", () => {
    expect(firstScreenSubline({ goal: "yks", detail: "tyt", examDate: "uc" })).toBe(
      "Hedefin TYT, sınavına 1–3 ay var. Notunu ver, çalışma yolun çıksın.",
    );
    expect(firstScreenSubline({ goal: "okul", detail: "", examDate: "hafta" })).toBe(
      "Hedefin Yazılıların, sınavın bu hafta. Notunu ver, çalışma yolun çıksın.",
    );
    expect(firstScreenSubline({ goal: "", detail: "", examDate: "bilmem" })).toBe("Notunu ver, çalışma yolun çıksın.");
    expect(firstScreenSubline(null)).toBe("Notunu ver, çalışma yolun çıksın.");
    expect(firstRunGoalLabel({ goal: "uni", detail: "tip" })).toBe("Tıp vize ve finalleri");
    expect(firstRunExamSpan("uzun")).toBe("3 aydan fazla");
  });

  it("kredi satırı sayıları config'ten", () => {
    expect(firstScreenCreditLine(true)).toBe(
      `${WELCOME_CREDITS} Kredi hediyen hesabında. Bir ders ${CREDIT_COSTS.lesson}, bir soru çözümü ${CREDIT_COSTS.question_solve} Kredi.`,
    );
    expect(firstScreenCreditLine(false)).toBe(`E-postanı doğrulayınca ${WELCOME_CREDITS} Kredi hediyen hesabına gelir.`);
  });

  it("kurulumun ön dolu tarihi seçilen aralığın gün sayısı; belli değilse yok (D8)", () => {
    expect(firstRunExamLeadDays({ examDate: "hafta" })).toBe(7);
    expect(firstRunExamLeadDays({ examDate: "ay" })).toBe(21);
    expect(firstRunExamLeadDays({ examDate: "uc" })).toBe(60);
    expect(firstRunExamLeadDays({ examDate: "uzun" })).toBe(90);
    expect(firstRunExamLeadDays({ examDate: "bilmem" })).toBeNull();
    expect(firstRunExamLeadDays(null)).toBeNull();
    expect(read("src/components/parity/exam-create-wizard.tsx")).toContain(
      "const leadDays = tourDays ?? firstRunExamLeadDays(readFirstRunAnswers());",
    );
  });

  it("ilk ekran: emoji yok, \"Şimdilik gizle\" yok; eski başlatıcı mobilde kullanılmıyor", async () => {
    const source = read("src/components/mobile/mobile-first-screen.tsx");
    expect(source).not.toContain("Şimdilik gizle");
    const page = read("src/app/ogretmen/page.tsx");
    expect(page).toContain("<MobileFirstScreen");
    const { MobileFirstScreen } = await import("@/components/mobile/mobile-first-screen");
    const { container, getByRole } = render(<MobileFirstScreen levelLabel="11. sınıf" curriculumHref="/deneme-sinavlari/mufredat" giftGranted />);
    expect(getByRole("heading", { level: 2 }).textContent).toBe("İlk dersini birlikte kuralım.");
    expect(container.querySelector("em")?.textContent).toBe("birlikte");
    expect(getByRole("button", { name: /Not seç/ })).toBeTruthy();
    expect(getByRole("button", { name: /Fotoğraf çek/ })).toBeTruthy();
    expect(getByRole("link", { name: /Hazır müfredattan başla/ }).getAttribute("href")).toBe("/deneme-sinavlari/mufredat");
    expect(getByRole("link", { name: /Tek bir soru çöz/ }).getAttribute("href")).toBe("/soru-coz");
  });
});

describe("tek ikon dili", () => {
  it("baştaki emoji ayrılır (değişim seçicisi ve birleşik diziler dahil)", () => {
    expect(splitLeadingEmoji("🔥 İkiz soru")).toEqual({ emoji: "🔥", rest: "İkiz soru" });
    expect(splitLeadingEmoji("⚠️ Notunda Dikkat Çeken Nokta:")).toEqual({ emoji: "⚠️", rest: "Notunda Dikkat Çeken Nokta:" });
    expect(splitLeadingEmoji("😮‍💨")).toEqual({ emoji: "😮‍💨", rest: "" });
    expect(splitLeadingEmoji("Kayıtlı soru yok")).toEqual({ emoji: null, rest: "Kayıtlı soru yok" });
    expect(splitLeadingEmoji("12 dk")).toEqual({ emoji: null, rest: "12 dk" });
  });

  it("her 3B simgenin çizgi ikon ikizi var", () => {
    for (const name of ICON_3D_NAMES) expect(ICON_3D_LINE[name], name).toBeTruthy();
  });

  it("uygulamada ikonla çizilen etiketlerin emojisinin karşılığı var", () => {
    const labels = [
      "🔥 İkiz soru",
      "🤔 Yanlış",
      "🎉 Harika!",
      "🔄 Farklı anlat",
      "⚠️ Notunda Dikkat Çeken Nokta",
      "🔒 Henüz kilitli",
      "🥳 Harika iş çıkardın!",
      "👏 Güzel gidiyor",
      "💪 Biraz daha gelişebilirsin",
      "⚡ Adım Adım Çözüm",
      "💡 Kendim Deneyeyim (İpucu Modu)",
      "🛡️ Çift Kontrollü Çözüm",
      "📸 Yeni Soru Yükle",
      "💬 Hatamı Öğretmenle Bulayım",
      "🎙️ Seni dinliyorum...",
      "⏳ Sınavın Bugün",
      "🔁 Aralıklı Tekrar ve Kontrol",
      "📝 Ara Deneme / Kontrol",
      "🏁 Sınav Finali ve Eksik Kapatma",
      "🎯 En çok yanıldığın noktalar",
      "🚀 1. Konuyu Başarıyla Tamamladın!",
      "😮‍💨",
      "😴",
      "🙂",
      "🤩",
      "🎧",
    ];
    for (const label of labels) {
      const { emoji } = splitLeadingEmoji(label);
      expect(emoji, label).toBeTruthy();
      expect(lineIconForEmoji(emoji!), label).toBeTruthy();
    }
    expect(EMOJI_LINE.size).toBeGreaterThan(30);
  });

  it("EmojiLabel ve Icon3D iki hâli aynı HTML'de çizer; web'de ikiz CSS ile gizli, uygulamada emoji/3B gizli", async () => {
    const { EmojiLabel } = await import("@/components/ui/emoji-label");
    const { Icon3D } = await import("@/components/ui/icon-3d");
    const { container } = render(
      <p>
        <EmojiLabel text="🔥 İkiz soru" />
        <Icon3D name="podcast" size={72} />
      </p>,
    );
    expect(container.querySelector(".cx-emoji")?.textContent).toBe("🔥 ");
    expect(container.querySelector("svg.cx-emoji-icon")?.getAttribute("aria-hidden")).toBe("true");
    expect(container.querySelector("p")?.textContent).toBe("🔥 İkiz soru");
    expect(container.querySelector("img.cp-icon3d")).toBeTruthy();
    expect(container.querySelector(".cp-icon3d-line[data-large] svg")).toBeTruthy();
    expect(read("src/app/globals.css")).toMatch(/html:not\(\.cx-native\) :is\(\.cp-icon3d-line, \.cx-emoji-icon\) \{\s*display: none !important;/);
    expect(read("src/styles/native-theme.css")).toMatch(/html\.cx-native :is\(img\.cp-icon3d, \.cx-emoji\) \{\s*display: none !important;/);
  });

  it("bekçi: mobil kabuk dosyalarında emoji yok (istisna yok)", () => {
    const emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B50}]/u;
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(path.join(root, dir))) {
        const rel = `${dir}/${entry}`;
        if (statSync(path.join(root, rel)).isDirectory()) walk(rel);
        else if (/\.(tsx?|css)$/.test(entry)) files.push(rel);
      }
    };
    walk("src/components/mobile");
    files.push(
      "src/components/parity/student-bottom-nav.tsx",
      "src/lib/mobile/home.ts",
      "src/lib/mobile/first-screen.ts",
      "src/components/ui/emoji-label.tsx",
      "src/styles/mobile.css",
    );
    for (const file of files) {
      const source = read(file).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
      expect(source.match(emoji)?.[0] ?? null, file).toBeNull();
    }
  });

  it("bekçi: ders, test ve soru çözme ekranlarında etiket emojisi düz metin olarak çizilmez", () => {
    // JSX metninde ya da {"…"} içinde emojiyle başlayan etiket kalmasın; EmojiLabel/EmojiIcon'dan geçer.
    // İstisnalar (gerekçeli): yok. Emojili SABİTLER (kütüphane dosyaları) çizildikleri yerde EmojiLabel'dan geçer.
    const files = [
      "src/components/parity/exam-quiz-play.tsx",
      "src/components/parity/exam-lesson-steps.tsx",
      "src/components/learning/twin-question-card.tsx",
      "src/components/learning/two-option-hint.tsx",
      "src/components/parity/exam-node/local-session.tsx",
      "src/components/parity/exam-node/result.tsx",
      "src/components/learning/coach-chrome.tsx",
      "src/components/learning/question-solver.tsx",
      "src/components/learning/student-work-check.tsx",
      "src/components/learning/studio/podcast-studio.tsx",
      "src/components/learning/studio/oral-studio.tsx",
      "src/components/parity/oral-answer-desk.tsx",
      "src/components/parity/tools-hub.tsx",
      "src/components/companion/daily-mood-bubble.tsx",
      "src/components/companion/daily-mood-pill.tsx",
    ];
    const jsxEmoji = /(?:>|\{\s*["`])\s*[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    for (const file of files) {
      const source = read(file).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
      const lines = source.split("\n").filter((line) => jsxEmoji.test(line) && !/EmojiLabel|EmojiIcon/.test(line));
      expect(lines, file).toEqual([]);
    }
  });
});

describe("iPhone'da kenardan geri", () => {
  it("web görünümünde geri hareketi açık", () => {
    expect(read("ios/App/App/CortexBridgeViewController.swift")).toContain("webView?.allowsBackForwardNavigationGestures = true");
  });
});
