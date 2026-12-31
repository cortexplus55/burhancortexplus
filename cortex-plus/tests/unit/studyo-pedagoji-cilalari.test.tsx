// @vitest-environment jsdom
/**
 * Stüdyo pedagoji cilaları (30 Kasım 2026, iki sayfalık bir PDF'le canlı test):
 * - Anlatarak Öğren: 15 kelimelik alt sınır doğru ve kısa bir formül özetini geri çeviriyordu; eşik 6 (ekran ve uç aynı
 *   sabitten). Açılış ekranında öbür stüdyolardaki "← Çalışma Stüdyosu" geri çubuğu yoktu.
 * - Sözlü Sınav: 45 sn soru ekrana gelir gelmez başlıyordu; önce 5 sn "Soruyu oku", "Cevaba başla" payı atlar. Başlık
 *   "Sözlü Sınav", köşe etiketi "SÖZLÜ DENEME" diyordu; tek ad.
 * - Sınav sabahı kâğıdı: sayısı 0 olan süzgeç çipleri ("Formüller 0", "Yanıldığım Noktalar 0") çizilmez; yalnız "Tümü"
 *   kalırsa çip satırı hiç yok.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/studio",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/student/student-shell-context", () => ({
  useStudentShellAccount: () => ({ isPremium: true }),
  useIsFounder: vi.fn(() => false),
}));
vi.mock("@/lib/learning/studio-speech", () => ({
  speakTurkish: vi.fn(),
  stopSpeech: vi.fn(),
  createRecognizer: () => null,
  pickVoiceFor: () => null,
  pickTurkishVoice: () => null,
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), message: vi.fn() } }));
vi.mock("@/components/paywall/credit-gate", () => ({ CreditGate: () => null }));

const postStudio = vi.hoisted(() => vi.fn());
vi.mock("@/components/learning/studio/studio-shared", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/learning/studio/studio-shared")>();
  return { ...actual, postStudio: (...args: unknown[]) => postStudio(...args) };
});

// Uç: koruma, model ve kayıt sahte; eşik kararı gerçek kodla (`isLongEnough`).
const generateJson = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/guards", async () => {
  const { NextResponse } = await import("next/server");
  return {
    withUser: async () => ({ ok: true, ctx: { userId: "u1", service: {} } }),
    errorResponse: (status: number, code: string) => NextResponse.json({ error: code }, { status }),
  };
});
vi.mock("@/lib/ai/generate", () => ({
  generateJson: (...args: unknown[]) => generateJson(...args),
  isPremiumUser: async () => true,
}));
vi.mock("@/lib/learning/studio-teacher-source", () => ({ studioTeacherSource: async () => null }));
vi.mock("@/lib/learning/explain-history-store", () => ({
  saveExplainAttempt: async () => ({ id: "a1", createdAt: "2026-11-30T10:00:00.000Z" }),
}));

import { EXPLAIN_TOO_SHORT_MESSAGE, isLongEnough, MIN_WORDS } from "@/lib/learning/explain-review";
import { actionCreditCost, creditLabel } from "@/lib/credits/config";
import { useIsFounder } from "@/lib/student/student-shell-context";
import { ExplainStudio } from "@/components/learning/studio/explain-studio";
import { OralStudio } from "@/components/learning/studio/oral-studio";
import {
  ORAL_PREP_SECONDS,
  ORAL_STUDIO_NAME,
  ORAL_TURN_SECONDS,
  oralPrepLabel,
} from "@/lib/learning/oral-studio-turn";
import { STUDIOS } from "@/lib/parity/studios";
import { buildCramSheet } from "@/lib/learning/cram-sheet";
import { readLessonV3 } from "@/lib/learning/lesson-v3";
import { CramSheetView, cramFilterCounts, visibleCramFilters } from "@/components/parity/cram-sheet-view";
import { POST as explainPost } from "@/app/api/learning/explain/route";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const words = (n: number) => Array.from({ length: n }, (_, i) => `kelime${i}`).join(" ");

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ attempts: [] }), { status: 200, headers: { "content-type": "application/json" } })),
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  postStudio.mockReset();
  generateJson.mockReset();
  window.localStorage.clear();
});

// ---------------------------------------------------------------- Anlatarak Öğren

describe("Anlatarak Öğren: en az 6 kelime (ekran ve uç tek sabitten)", () => {
  it("eşik 6: 5 kelime geçmez, 6 ve 7 kelime geçer; kısa formül özeti geçer", () => {
    expect(MIN_WORDS).toBe(6);
    expect(isLongEnough(words(5))).toBe(false);
    expect(isLongEnough(words(6))).toBe(true);
    expect(isLongEnough(words(7))).toBe(true);
    expect(isLongEnough("P = F / A, basınç kuvvetin alana oranıdır")).toBe(true);
    expect(EXPLAIN_TOO_SHORT_MESSAGE).toContain(`en az ${MIN_WORDS} kelime`);
  });

  it("uç: 5 kelime 400 too_short (model çağrılmaz), 6 kelime değerlendirilir", async () => {
    generateJson.mockResolvedValue({
      ok: true,
      data: { verdict: "anladin", summary: "Bağ kurulmuş.", gaps: [], missed: [], followUp: "Alan iki katına çıkarsa?" },
    });
    const call = (explanation: string) =>
      explainPost(
        new Request("http://localhost/api/learning/explain", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ topic: "Katı basıncı", explanation }),
        }),
      );

    const short = await call(words(5));
    expect(short.status).toBe(400);
    expect(await short.json()).toEqual({ error: "too_short" });
    expect(generateJson).not.toHaveBeenCalled();

    const six = await call(words(6));
    expect(six.status).toBe(200);
    expect(generateJson).toHaveBeenCalledTimes(1);

    const seven = await call(words(7));
    expect(seven.status).toBe(200);
    expect(generateJson).toHaveBeenCalledTimes(2);
  });

  it("uç ve ekran aynı sabiti okur; ekranda ayrı bir sayı yazılı değil", () => {
    const route = read("src/app/api/learning/explain/route.ts");
    expect(route).toContain("isLongEnough(explanation)");
    const studio = read("src/components/learning/studio/explain-studio.tsx");
    expect(studio).toContain("words >= MIN_WORDS");
    expect(studio).toContain("en az ${MIN_WORDS} kelime gerekiyor");
    expect(studio).not.toMatch(/en az 15|>= 15/);
  });

  it.each([0, actionCreditCost("ORAL_EXAM_GENERATE")!, 7])("094 · son düğme %i kredilik sunucu tutarını gösterir", (cost) => {
    render(<ExplainStudio creditCost={cost} initialTopic="Katı basıncı" />);
    fireEvent.click(screen.getByRole("button", { name: "Anlatmaya başla" }));
    fireEvent.change(screen.getByLabelText("Anlatımın"), { target: { value: words(6) } });
    expect(screen.getByRole("button", { name: `Değerlendir · ${creditLabel(cost)}` })).toBeTruthy();
    expect(postStudio).not.toHaveBeenCalled();
  });

  it("094 · iki tarifede de girişteki sözlü tutarı geçerlidir, muaf hesapta sıfır görünür", () => {
    const cost = actionCreditCost("ORAL_EXAM_GENERATE");
    expect(cost).toBe(actionCreditCost("ORAL_EXAM_GENERATE", 1, "v2"));
    vi.mocked(useIsFounder).mockReturnValue(true);
    try {
      render(<ExplainStudio creditCost={cost} initialTopic="Katı basıncı" />);
      fireEvent.click(screen.getByRole("button", { name: "Anlatmaya başla" }));
      expect(screen.getByRole("button", { name: `Değerlendir · ${creditLabel(0)}` })).toBeTruthy();
    } finally {
      vi.mocked(useIsFounder).mockReturnValue(false);
    }
  });

  it("yazma ekranı: 5 kelimede düğme kapalı ve ipucu 6 der; 6 ve 7 kelimede açık", () => {
    render(<ExplainStudio creditCost={null} initialTopic="Katı basıncı" />);
    fireEvent.click(screen.getByRole("button", { name: "Anlatmaya başla" }));
    const textarea = screen.getByLabelText("Anlatımın");
    const submit = () => screen.getByRole("button", { name: "Anlatımımı değerlendir" }) as HTMLButtonElement;

    fireEvent.change(textarea, { target: { value: words(5) } });
    expect(submit().disabled).toBe(true);
    expect(screen.getByText("5 kelime · en az 6 kelime gerekiyor")).toBeTruthy();

    fireEvent.change(textarea, { target: { value: words(6) } });
    expect(submit().disabled).toBe(false);
    expect(screen.getByText("6 kelime")).toBeTruthy();

    fireEvent.change(textarea, { target: { value: words(7) } });
    expect(submit().disabled).toBe(false);
  });

  it("açılış ekranında öbür stüdyolar gibi '← Çalışma Stüdyosu' geri bağlantısı var", () => {
    const { container } = render(<ExplainStudio creditCost={null} />);
    const back = screen.getByRole("link", { name: /Çalışma Stüdyosu/ });
    expect(back.getAttribute("href")).toBe("/araclar");
    expect(container.querySelector(".ls-studio.ls-studio--anlat .ls-studio-bar")).toBeTruthy();
    expect(container.querySelector(".ls-studio-kicker")?.textContent).toBe("Anlatarak Öğren");
    // Açılış (konu sorusu) hâlâ aynı ekranda.
    expect(screen.getByRole("button", { name: "Anlatmaya başla" })).toBeTruthy();
  });
});

// ---------------------------------------------------------------- Sözlü Sınav

const QUESTIONS = [
  { prompt: "Katı basıncı neye bağlıdır?" },
  { prompt: "Sıvı basıncı derinlikle nasıl değişir?" },
];

async function startOral() {
  postStudio.mockResolvedValue({ ok: true, data: { title: "Basınç", questions: QUESTIONS } });
  const utils = render(<OralStudio creditCost={null} initialTopic="Basınç" />);
  fireEvent.click(screen.getByRole("button", { name: "Sözlüyü başlat" }));
  await act(async () => {
    await Promise.resolve();
  });
  await act(async () => {
    await Promise.resolve();
  });
  return utils;
}

function tick(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

describe("Sözlü Sınav: önce 5 sn soruyu okuma payı, sonra 45 sn cevap süresi", () => {
  it("ölçüler ve satır", () => {
    expect(ORAL_PREP_SECONDS).toBe(5);
    expect(ORAL_TURN_SECONDS).toBe(45);
    expect(oralPrepLabel(5)).toBe("Soruyu oku · 5");
  });

  it("okuma payında cevap süresi işlemez; pay bitince 45'ten başlar", async () => {
    vi.useFakeTimers();
    await startOral();
    expect(screen.getByText(QUESTIONS[0]!.prompt)).toBeTruthy();
    expect(screen.getByText("Soruyu oku · 5")).toBeTruthy();
    expect(screen.queryByTestId("oral-turn-timer")).toBeNull();
    expect(screen.getByRole("button", { name: "Cevaba başla" })).toBeTruthy();

    tick(1000);
    expect(screen.getByText("Soruyu oku · 4")).toBeTruthy();
    tick(3000);
    expect(screen.getByText("Soruyu oku · 1")).toBeTruthy();
    expect(screen.queryByTestId("oral-turn-timer")).toBeNull();

    tick(1000);
    expect(screen.queryByTestId("oral-prep")).toBeNull();
    expect(screen.getByTestId("oral-turn-timer").textContent).toBe("45s");

    tick(1000);
    expect(screen.getByTestId("oral-turn-timer").textContent).toBe("44s");
    tick(2000);
    expect(screen.getByTestId("oral-turn-timer").textContent).toBe("42s");
  });

  it("'Cevaba başla' payı atlar: süre hemen 45'ten işler", async () => {
    vi.useFakeTimers();
    await startOral();
    tick(2000);
    expect(screen.getByText("Soruyu oku · 3")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cevaba başla" }));
    expect(screen.queryByTestId("oral-prep")).toBeNull();
    expect(screen.getByTestId("oral-turn-timer").textContent).toBe("45s");
    tick(1000);
    expect(screen.getByTestId("oral-turn-timer").textContent).toBe("44s");
  });

  it("yazmaya başlamak da payı bitirir; sonraki soruda pay yeniden başlar", async () => {
    vi.useFakeTimers();
    await startOral();
    fireEvent.change(screen.getByLabelText("Cevabın"), { target: { value: "Kuvvete ve yüzey alanına" } });
    expect(screen.getByTestId("oral-turn-timer").textContent).toBe("45s");
    tick(3000);
    expect(screen.getByTestId("oral-turn-timer").textContent).toBe("42s");

    fireEvent.click(screen.getByRole("button", { name: "Cevabı gönder" }));
    expect(screen.getByText(QUESTIONS[1]!.prompt)).toBeTruthy();
    expect(screen.getByText("Soruyu oku · 5")).toBeTruthy();
    expect(screen.queryByTestId("oral-turn-timer")).toBeNull();
    tick(5000);
    expect(screen.getByTestId("oral-turn-timer").textContent).toBe("45s");
  });

  it("tek ad: köşe etiketi, başlık ve kart 'Sözlü Sınav'; 'Sözlü deneme' bu stüdyoda yok", () => {
    expect(STUDIOS.find((studio) => studio.id === "sozlu")?.title).toBe(ORAL_STUDIO_NAME);
    const { container } = render(<OralStudio creditCost={null} />);
    expect(container.querySelector(".ls-studio-kicker")?.textContent).toBe("Sözlü Sınav");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Sözlü Sınav");
    expect(container.textContent ?? "").not.toMatch(/sözlü deneme/i);
    expect(read("src/components/learning/studio/oral-studio.tsx")).not.toMatch(/Sözlü deneme/i);
  });

  it("okuma payı çubuğu hareket azaltmada durur", () => {
    const css = read("src/styles/oral-studio-prep.css");
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.ls-oral-prep-bar::after\s*\{\s*animation: none;/);
  });
});

// ---------------------------------------------------------------- Sınav sabahı kâğıdı

const trapLesson = readLessonV3({
  format: 3,
  title: "Basınç",
  screens: [
    {
      heading: "Basınç",
      blocks: [
        {
          type: "exam_trap_card",
          trap: { title: "Yüzey", wrong: "Basınç yalnız kuvvete bağlıdır.", right: "Basınç kuvvete ve yüzey alanına bağlıdır." },
        },
        { type: "note", note: { title: "Akılda tut", body: "Yüzey alanı küçüldükçe basınç artar.", tone: "remember" } },
      ],
    },
  ],
})!;

const plainLesson = readLessonV3({
  format: 3,
  title: "Basınç",
  screens: [
    {
      heading: "Basınç",
      blocks: [{ type: "note", note: { title: "Akılda tut", body: "Yüzey alanı küçüldükçe basınç artar.", tone: "remember" } }],
    },
  ],
})!;

describe("Sınav sabahı kâğıdı: sayısı 0 olan süzgeç çipi çizilmez", () => {
  it("yalnız tuzak varken: Tümü ve Sınav Tuzakları görünür; Formüller ve Yanıldığım Noktalar yok", () => {
    const sheet = buildCramSheet({ topics: [{ key: "t", label: "Basınç" }], lessons: [{ topicKey: "t", lesson: trapLesson }] });
    const counts = cramFilterCounts(sheet);
    expect(counts.formulas).toBe(0);
    expect(counts.mistakes).toBe(0);
    expect(counts.traps).toBeGreaterThan(0);
    expect(visibleCramFilters(counts).map((item) => item.id)).toEqual(["all", "traps"]);

    render(<CramSheetView sheet={sheet} prepTitle="Fizik" examDay={null} homeHref="/x" />);
    const group = screen.getByRole("group", { name: "Kâğıdı süz" });
    expect(group.querySelectorAll("button")).toHaveLength(2);
    expect(screen.getByRole("button", { name: /Tümü/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Sınav Tuzakları/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Formüller/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Yanıldığım Noktalar/ })).toBeNull();
  });

  it("yalnız 'Tümü' kalacaksa çip satırı hiç çizilmez; görünüm düğmeleri kalır", () => {
    const sheet = buildCramSheet({ topics: [{ key: "t", label: "Basınç" }], lessons: [{ topicKey: "t", lesson: plainLesson }] });
    expect(sheet.empty).toBe(false);
    expect(visibleCramFilters(cramFilterCounts(sheet)).map((item) => item.id)).toEqual(["all"]);

    const { container } = render(<CramSheetView sheet={sheet} prepTitle="Fizik" examDay={null} homeHref="/x" />);
    expect(screen.queryByRole("group", { name: "Kâğıdı süz" })).toBeNull();
    expect(container.querySelector(".cp-cram-chip")).toBeNull();
    expect(screen.getByRole("group", { name: "Görünüm" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /A4 Kağıt Önizlemesi/ })).toBeTruthy();
  });

  it("dört süzgecin de maddesi varsa dördü de görünür; yazdırmada seçilen bölüm korunur", () => {
    const sheet = buildCramSheet({
      topics: [{ key: "t", label: "Basınç" }],
      lessons: [
        {
          topicKey: "t",
          lesson: readLessonV3({
            format: 3,
            title: "Basınç",
            screens: [
              {
                heading: "Basınç",
                blocks: [
                  { type: "formula", formula: { title: "Katı basıncı", expression: "P = F / A" } },
                  {
                    type: "exam_trap_card",
                    trap: { title: "Yüzey", wrong: "Basınç yalnız kuvvete bağlıdır.", right: "Basınç kuvvete ve yüzey alanına bağlıdır." },
                  },
                ],
              },
            ],
          })!,
        },
      ],
      weakSpots: [{ text: "Sıvı basıncı kabın şekline bağlı değildir.", topic: "Basınç" }],
    });
    render(<CramSheetView sheet={sheet} prepTitle="Fizik" examDay={null} homeHref="/x" />);
    for (const name of [/Tümü/, /Formüller/, /Sınav Tuzakları/, /Yanıldığım Noktalar/]) {
      expect(screen.getByRole("button", { name })).toBeTruthy();
    }
    fireEvent.click(screen.getByRole("button", { name: /Sınav Tuzakları/ }));
    expect(screen.getByRole("button", { name: /Sınav Tuzakları/ }).getAttribute("aria-pressed")).toBe("true");
    act(() => {
      window.dispatchEvent(new Event("beforeprint"));
    });
    expect(screen.getByRole("button", { name: /Sınav Tuzakları/ }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByRole("region", { name: "Formül özeti" })).toBeNull();
    expect(screen.queryByRole("region", { name: "En çok yanıldığın noktalar" })).toBeNull();
  });
});
