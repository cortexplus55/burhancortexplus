// @vitest-environment jsdom
/*
  P5 (17 Aralık 2026, denetim planı): öğretmenin yüzü ve tek kartlı cevap. Bayrak `teacher_face` (varsayılan kapalı).
  - Bayrak kapalıyken: yüz yok, kartlar bugünkü gibi yerinde, hazırlık sohbeti eski görünümde, Bilge'nin istemi boş.
  - Bayrak açıkken: sohbetin başında yüz ve ad, yanıtlarda küçük yüz; bir yanıtta en çok bir zengin kart, gerisi
    "Daha fazla göster" arkasında; teacher.v2 de açıksa v3 görünümü hazırlık sohbetinde; Bilge'nin üslup satırı.
  - Stil adı her yerde: Sokratik, Adım Adım, Doğrudan Çöz (tek sabit); istem metni değişmez.
  - P5 eki: v3 mesaj listesi sohbet panelinden ayrı bileşende.
*/
import type { ComponentProps } from "react";
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/deneme-sinavlari/p1/sohbet",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), message: vi.fn() }) }));

import { ChatPanel } from "@/components/chat/chat-panel";
import { TeacherV3Reply } from "@/components/chat/teacher-v3/teacher-v3-reply";
import { TeacherV3Messages } from "@/components/chat/teacher-v3/teacher-v3-messages";
import { TeacherFace } from "@/components/chat/teacher-v3/teacher-face";
import { MORE_CARDS_LABEL, cardSlots, limitRichCards } from "@/lib/teacher/teacher-face";
import { characterPromptLine, teacherCharacter } from "@/lib/teacher/characters";
import {
  LIVE_TUTOR_STYLE_OPTIONS,
  TEACH_MODE_V2_OPTIONS,
  TUTOR_STYLE_NAMES,
  TUTOR_STYLE_OPTIONS,
  tutorStyleLabel,
  tutorStylePromptLabel,
} from "@/lib/learning/tutor-style";

Element.prototype.scrollIntoView = vi.fn();
Element.prototype.scrollTo = vi.fn() as unknown as typeof Element.prototype.scrollTo;
window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });

const read = (path: string) => readFileSync(path, "utf8");

const THREE_CARDS = [
  "Mitozda hücre ikiye bölünür.",
  "",
  "> 💡 Benzetme: Fotokopi makinesi gibi düşün.",
  "",
  "Mayoz ise farklı ilerler.",
  "",
  "> ⚠️ Sık hata: İkisini aynı sanmak.",
  "",
  "> 🧠 Ezber kodu: MİTO iki, MAYO dört.",
].join("\n");

beforeEach(() => {
  window.localStorage.clear();
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("{}", { status: 404 }));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("tek kartlı cevap (saf)", () => {
  it("gövdedeki öğretim kutularından ilki yerinde kalır, gerisi sırayla arkaya", () => {
    const limited = limitRichCards(THREE_CARDS, 1);
    expect(limited.cards).toBe(3);
    expect(limited.body).toContain("Fotokopi makinesi");
    expect(limited.body).toContain("Mayoz ise farklı ilerler.");
    expect(limited.body).not.toContain("İkisini aynı sanmak");
    expect(limited.more).toEqual(["> ⚠️ Sık hata: İkisini aynı sanmak.", "> 🧠 Ezber kodu: MİTO iki, MAYO dört."]);
  });

  it("yer kalmamışsa hepsi arkada; kod bloğu ve etiketsiz alıntı kart sayılmaz; tek kartta metin aynen", () => {
    expect(limitRichCards(THREE_CARDS, 0).more).toHaveLength(3);
    const plain = "Giriş.\n\n```\n> ⚠️ Sık hata: kod içinde\n```\n\n> Sade bir alıntı.\n\n> 📌 Sınav ipucu: Tek kart.";
    const kept = limitRichCards(plain, 1);
    expect(kept.cards).toBe(1);
    expect(kept.more).toEqual([]);
    expect(kept.body).toBe(plain);
  });

  it("kart yerleri sırayla verilir; sınırsızda hepsi yerinde", () => {
    const slots = cardSlots(1);
    expect(slots.take(false)).toBe("none");
    expect(slots.take(true)).toBe("main");
    expect(slots.take(true)).toBe("more");
    expect(slots.remaining()).toBe(0);
    const open = cardSlots(Number.POSITIVE_INFINITY);
    expect([open.take(true), open.take(true), open.take(true)]).toEqual(["main", "main", "main"]);
  });
});

describe("yanıt: bir kart yerinde, gerisi Daha fazla göster arkasında", () => {
  it("bayrakla: ilk kart görünür, öbürleri kapalı hapın içinde", () => {
    const { container } = render(
      <TeacherV3Reply content={THREE_CARDS} streaming={false} animate={false} interactiveCheck={false} oneCard />,
    );
    const more = container.querySelector("details.cx-v3-cards-more");
    expect(more).toBeTruthy();
    expect(more?.hasAttribute("open")).toBe(false);
    expect(more?.querySelector("summary")?.textContent).toContain(MORE_CARDS_LABEL);
    expect(more?.textContent).toContain("İkisini aynı sanmak");
    expect(more?.textContent).toContain("MİTO iki");
    expect(more?.textContent).not.toContain("Fotokopi");
    const main = container.textContent?.replace(more?.textContent ?? "", "") ?? "";
    expect(main).toContain("Fotokopi");
    expect(main).toContain("Mayoz ise farklı ilerler.");
  });

  it("bayraksız: bütün kartlar yerinde, hap yok (bugünkü gibi)", () => {
    const { container } = render(<TeacherV3Reply content={THREE_CARDS} streaming={false} animate={false} interactiveCheck={false} />);
    expect(container.querySelector("details.cx-v3-cards-more")).toBeNull();
    expect(container.textContent).toContain("İkisini aynı sanmak");
    expect(container.textContent).toContain("MİTO iki");
  });

  it("tek kartlı yanıtta hap çıkmaz", () => {
    const { container } = render(
      <TeacherV3Reply content={"Kısa anlatım.\n\n> 📌 Sınav ipucu: Tek kart."} streaming={false} animate={false} interactiveCheck={false} oneCard />,
    );
    expect(container.querySelector("details.cx-v3-cards-more")).toBeNull();
    expect(container.textContent).toContain("Tek kart.");
  });
});

describe("öğretmenin yüzü", () => {
  const base = {
    loading: false,
    waitStartedAt: null,
    replyStyle: "step_by_step" as const,
    feedbackEnabled: false,
    speakingIndex: null,
    onSend: vi.fn(),
    onRunSequence: vi.fn(),
    onSequenceToChat: vi.fn(),
    onRegenerate: vi.fn(),
    onRate: vi.fn(),
    onToggleSpeak: vi.fn(),
  };
  const messages = [
    { role: "user" as const, content: "Mitoz ne?" },
    { role: "assistant" as const, content: "Hücre bölünmesidir." },
  ];

  it("yüz verilince öğretmen yanıtının başında; harfli yuvarlak, süs (aria-hidden)", () => {
    const duru = teacherCharacter("duru");
    const { container } = render(<TeacherV3Messages {...base} messages={messages} face={<TeacherFace character={duru} />} />);
    const face = container.querySelector(".cx-v3-turn--teacher .cx-tface");
    expect(face?.textContent).toBe("D");
    expect(face?.getAttribute("aria-hidden")).toBe("true");
    expect(container.querySelector(".cx-v3-turn--student .cx-tface")).toBeNull();
  });

  it("yüz verilmezse yok (bayrak kapalı)", () => {
    const { container } = render(<TeacherV3Messages {...base} messages={messages} />);
    expect(container.querySelector(".cx-tface")).toBeNull();
    expect(container.textContent).toContain("Hücre bölünmesidir.");
  });
});

function renderPanel(props: Partial<ComponentProps<typeof ChatPanel>> = {}) {
  return render(
    <ChatPanel
      variant="parity"
      composerMode="parity"
      hasDocuments={false}
      showSubjectPicker={false}
      placeholder="Sor, konuş veya dosya gönder"
      initialTutorStyle="step_by_step"
      {...props}
    />,
  );
}

describe("sohbet paneli", () => {
  const prepChat = {
    prepId: "p1",
    greetingLine: "Sınavına 12 gün var; nereden başlayalım?",
    showEmptyStarter: false,
    starterPrompts: [{ label: "Konuyu özetle", prompt: "Bu konuyu kısaca özetle." }],
  };

  it("hazırlık sohbeti: bayrak kapalıyken eski görünüm (teacher.v2 açık olsa da)", () => {
    const { container } = renderPanel({ ...prepChat, teacherV2: true });
    expect(container.querySelector(".cx-v3")).toBeNull();
    expect(container.querySelector(".cx-tface")).toBeNull();
  });

  it("hazırlık sohbeti: bayrak ve teacher.v2 açıkken v3 görünümü, yüz ve ad, karşılama ve hazır sorular", () => {
    const { container } = renderPanel({ ...prepChat, teacherV2: true, teacherFace: true, teacherCharacterId: "duru" });
    expect(container.querySelector(".cx-v3")).toBeTruthy();
    const identity = container.querySelector(".cx-v3-identity");
    expect(identity?.textContent).toContain("Duru");
    expect(identity?.textContent).toContain("Canlı ve neşeli");
    expect(screen.getByText(prepChat.greetingLine)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Konuyu özetle/ })).toBeTruthy();
  });

  it("hazırlık sohbeti v3'te anlatım tarzı seçicisi yok (istek hazırlık sohbetinin bugünkü kuralıyla)", () => {
    renderPanel({ ...prepChat, teacherV2: true, teacherFace: true });
    fireEvent.click(screen.getByRole("button", { name: /Ekle ve araçlar|Ekle/ }));
    expect(screen.queryByRole("menuitemradio", { name: new RegExp(TUTOR_STYLE_NAMES.direct_solve) })).toBeNull();
  });

  it("ana sohbet: bayrak kapalıyken yüz yok; açıkken varsayılan öğretmenin (Bilge) yüzü ve adı", () => {
    const off = renderPanel({
      teacherV2: true,
      initialConversationId: "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b",
      initialMessages: [
        { role: "user", content: "Mitoz ne?" },
        { role: "assistant", content: "Hücre bölünmesidir." },
      ],
    });
    expect(off.container.querySelector(".cx-v3")).toBeTruthy();
    expect(off.container.querySelector(".cx-v3-identity, .cx-tface")).toBeNull();
    cleanup();
    const on = renderPanel({
      teacherV2: true,
      teacherFace: true,
      initialConversationId: "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b",
      initialMessages: [
        { role: "user", content: "Mitoz ne?" },
        { role: "assistant", content: "Hücre bölünmesidir." },
      ],
    });
    expect(on.container.querySelector(".cx-v3-turn--teacher .cx-tface")?.textContent).toBe("B");
    expect(on.container.querySelector(".cx-v3-identity")?.textContent).toContain("Bilge");
  });
});

describe("stil adı tek sabitten; istem metni değişmez", () => {
  it("üç ad her listede aynı", () => {
    expect(TUTOR_STYLE_NAMES).toEqual({ hints_first: "Sokratik", step_by_step: "Adım Adım", direct_solve: "Doğrudan Çöz" });
    expect(LIVE_TUTOR_STYLE_OPTIONS.map((option) => [option.label, option.short])).toEqual([
      ["Sokratik", "Sokratik"],
      ["Adım Adım", "Adım Adım"],
      // Telefonda hapın görünen kısaltması (375 px'te iki sıra; e2e ana-ekran kurucu turu).
      ["Doğrudan Çöz", "Çöz"],
    ]);
    expect(TEACH_MODE_V2_OPTIONS.map((option) => option.label)).toEqual(["Adım Adım", "Doğrudan Çöz"]);
    expect(TUTOR_STYLE_OPTIONS.map((option) => option.title)).toEqual(["Adım Adım", "Sokratik", "Doğrudan Çöz"]);
    expect(tutorStyleLabel("direct_solve")).toBe("Doğrudan Çöz");
  });

  it("istemdeki 'Anlatım tercihi' bugünkü ifadeyle (bayt bayt)", () => {
    expect(["step_by_step", "hints_first", "direct_solve"].map((style) => tutorStylePromptLabel(style as never))).toEqual([
      "Adım adım anlat",
      "Önce ipucu ver",
      "Doğrudan çöz",
    ]);
    expect(read("src/lib/learning/student-pedagogy.ts")).toContain("Anlatım tercihi: ${tutorStylePromptLabel(context.tutorStyle)}");
    expect(read("src/lib/learning/node/source.ts")).toContain("tutorStylePromptLabel(parseTutorStyle(");
  });

  it("ekranda eski adlar yazılı değil (soru çözücü ve seçiciler sabitten okur)", () => {
    for (const path of ["src/components/learning/question-solver.tsx", "src/lib/learning/tutor-style.ts"]) {
      const code = read(path)
        .split("\n")
        .filter((line) => !/^\s*(\*|\/\/|\/\*)/.test(line))
        .join("\n");
      expect(code, path).not.toMatch(/label: "(Adım Adım Öğret|Hızlı Özet|Sokratik \(Önce İpucu\))"|Kendim Deneyeyim|Adım Adım Çözüm/);
    }
  });
});

describe("Bilge'nin üslup satırı ve bayrağın yolu", () => {
  it("varsayılanda istem boş; bayrakla Bilge'nin satırı (yalnız üslup)", () => {
    expect(characterPromptLine("bilge")).toBe("");
    const line = characterPromptLine("bilge", { withDefault: true });
    expect(line).toContain("ÜSLUP (Bilge, sakin ve sabırlı)");
    expect(line.length).toBeLessThanOrEqual(400);
    expect(line).not.toMatch(/kaynak|belge|kredi|sınav|doğru|yanlış|puan|kural|\d/i);
  });

  it("sohbet ucu bayrağı okur; sayfalar bayrağı geçirir; hazırlık sohbetine teacher.v2 yalnız bayrakla gider", () => {
    const route = read("src/app/api/ai/chat/route.ts");
    expect(route).toContain("isFeatureEnabled(service, TEACHER_FACE_FLAG, userId)");
    expect(route).toContain("characterPromptLine(characterId, { withDefault: await teacherFaceEarly })");
    expect(read("src/app/ogretmen/page.tsx")).toContain("teacherFace={teacherFace}");
    const prep = read("src/app/deneme-sinavlari/[prepId]/sohbet/page.tsx");
    expect(prep).toContain("teacherV2={teacherFace && teacherV2On}");
    expect(read("src/app/admin/feature-flags/page.tsx")).toContain('key: "teacher_face"');
  });

  it("P5 eki: mesaj listesi ayrı bileşende; Sor çubuğu ve tahta bileşenlerine dokunulmadı", () => {
    const panel = read("src/components/chat/chat-panel.tsx");
    expect(panel).toContain("<TeacherV3Messages");
    expect(panel).not.toContain("messages.map((message, index) => {\n                  if (message.local) return null;");
    expect(read("src/components/mobile/ask-bar.tsx")).not.toContain("teacher-face");
  });
});
