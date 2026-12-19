// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LessonStreamReader } from "@/lib/learning/lesson-stream";
import { headerStructureIssues, openerCheckLast, teacherSystem } from "@/lib/learning/teacher-lesson";
import { previewMatches, teacherLessonPipeline, type PublishedLesson } from "@/lib/learning/teacher-lesson-run";
import { ExamLessonSteps, QUESTION_PENDING_LINE } from "@/components/parity/exam-lesson-steps";
import { sealLessonV3ForPlay } from "@/lib/learning/lesson-play-v3";
import type { LessonScreen, LessonV3 } from "@/lib/learning/lesson-v3";

afterEach(cleanup);

/*
  İlk ekran erken (5 Aralık 2026, ürün sahibinin kararı: "önce dene" kalksın). Ölçüm: soğuk dersin ilk ekranı 12–29 sn;
  yazar ilk ekranın başındaki soruyu ikinci sorusu ve gerekçeleriyle bitirmeden anlatıma geçmiyordu. Ders artık kısa
  anlatımla açılır; anlatım biter bitmez, ekranın sorusu yazılırken öğrenciye gider. Örnekler farklı derslerden.
*/

const trueFalse = (prompt: string) => ({
  type: "check" as const,
  check: {
    type: "trueFalse" as const,
    prompt,
    options: ["Doğru", "Yanlış"],
    answerIndex: 1,
    explanation: "İfade kuralın yalnız bir parçasını söylüyor.",
    corrected: "Kuralın tamamı iki koşulu birlikte ister.",
  },
});

const opener = (checkFirst: boolean): LessonScreen => {
  const text = { type: "text" as const, text: "Bir hücrenin zarı maddeleri **seçerek** geçirir; bu yüzden içi dışından farklı kalır." };
  const note = { type: "note" as const, note: { title: "Genel bilgi: zar", body: "Zarın iki katlı yağ tabakası vardır.", tone: "general" as const } };
  const check = trueFalse("Hücre zarı her maddeyi aynı hızda geçirir.");
  return {
    heading: "Seçici geçirgenlik",
    concept: "Seçici geçirgenlik",
    lead: "Zar neyi neden geçirir",
    blocks: checkFirst ? [check, text, note] : [text, note, check],
  } as LessonScreen;
};

const second: LessonScreen = {
  heading: "Difüzyon",
  concept: "Difüzyon",
  blocks: [{ type: "text", text: "Madde çok olduğu yerden az olduğu yere kendiliğinden yayılır." }, trueFalse("Difüzyon enerji harcar.")],
} as LessonScreen;

const lessonOf = (checkFirst: boolean): LessonV3 =>
  ({
    format: 3,
    title: "Hücre Zarı ve Madde Geçişi",
    overview: "Bir hücre neden her şeyi içeri almaz?",
    objective: "Zarın geçişi nasıl seçtiğini açıklamak.",
    screens: [opener(checkFirst), second],
    summary: ["Zar seçici geçirgendir.", "Difüzyon enerji harcamaz."],
  }) as LessonV3;

function chunks(text: string, size = 7): string[] {
  const out: string[] = [];
  for (let index = 0; index < text.length; index += size) out.push(text.slice(index, index + size));
  return out;
}

describe("akış okuyucu: yazılmakta olan ekran", () => {
  it("yalnız biten blokları verir; blok bitmeden null, dizgi içindeki ayraç sayılmaz", () => {
    const screenJson = JSON.stringify({
      heading: "Oran {a:b}",
      concept: "Oran",
      blocks: [
        { type: "text", text: "Oran iki niceliği karşılaştırır: {a} ve [b]." },
        { type: "check", check: { type: "trueFalse", prompt: "Oran tek niceliktir.", options: ["Doğru", "Yanlış"], answerIndex: 1 } },
      ],
    });
    const head = `{"format":3,"title":"Oran ve Orantı","screens":[`;
    const reader = new LessonStreamReader();
    reader.feed(head);
    const textEnd = screenJson.indexOf("},{") + 1;
    reader.feed(screenJson.slice(0, textEnd - 3));
    expect(reader.openScreen()).toBeNull();
    reader.feed(screenJson.slice(textEnd - 3, textEnd + 20));
    const open = reader.openScreen() as { heading: string; blocks: { type: string; text?: string }[] };
    expect(open.heading).toBe("Oran {a:b}");
    expect(open.blocks.map((block) => block.type)).toEqual(["text"]);
    expect(open.blocks[0]!.text).toContain("{a} ve [b]");
    reader.feed(screenJson.slice(textEnd + 20));
    // Ekran bitti: açık ekran yok, tam ekran ayrıştı.
    expect(reader.openScreen()).toBeNull();
    expect(reader.screens).toHaveLength(1);
  });
});

describe("ilk ekranın sorusu sonda", () => {
  it("soru başa yazıldıysa sona alınır; metne dokunulmaz", () => {
    const moved = openerCheckLast(opener(true));
    expect(moved.blocks.map((block) => block.type)).toEqual(["text", "note", "check"]);
    expect(openerCheckLast(opener(false))).toEqual(opener(false));
    const onlyCheck = { ...opener(true), blocks: [trueFalse("Tek blok.")] } as LessonScreen;
    expect(openerCheckLast(onlyCheck)).toBe(onlyCheck);
  });

  it("yazar istemi 'önce dene' istemez; ilk ekran kısa anlatımla açılır, soru sonda", () => {
    for (const mode of ["document", "topic"] as const) {
      const system = teacherSystem(mode);
      expect(system).not.toMatch(/İLK bloğu bir 'check'/);
      expect(system).toMatch(/İlk ekran doğrudan kısa bir anlatımla açılır; soru başta DEĞİL/);
      expect(system).toContain("Her ekran tek bir 'check' bloğuyla biter (ilk ekran dahil)");
      // Şema örneğinin ilk ekranında metin önce, soru sonra.
      const firstScreen = system.slice(system.indexOf('"screens": ['), system.indexOf('"heading": "ikinci kavramın adı"'));
      expect(firstScreen.indexOf('"type": "text"')).toBeLessThan(firstScreen.indexOf('"type": "check"'));
    }
  });

  it("yapı denetimi: soruyla açılan ilk ekran düşük önemle işaretlenir, metinle açılan temiz", () => {
    const flagged = headerStructureIssues(lessonOf(true), {});
    expect(flagged).toEqual([expect.objectContaining({ where: "screens[0].blocks[0]", severity: "low" })]);
    expect(headerStructureIssues(lessonOf(false), {})).toEqual([]);
  });
});

describe("ön yayım büyür, düzeltme sayılmaz", () => {
  it("gösterilen bloklar denetlenmiş ekranın başıysa eşleşir; değişen blok düzeltmedir", () => {
    const settled = opener(false);
    const firstBlock = { ...settled, blocks: [settled.blocks[0]!] } as LessonScreen;
    expect(previewMatches(firstBlock, settled)).toBe(true);
    const changed = { ...settled, blocks: [{ type: "text", text: "Başka bir metin." }] } as LessonScreen;
    expect(previewMatches(changed, settled)).toBe(false);
    expect(previewMatches({ ...firstBlock, heading: "Başka başlık" }, settled)).toBe(false);
  });
});

async function runPipeline(lesson: LessonV3) {
  const text = JSON.stringify(lesson);
  let fed = 0;
  const events: { blocks: string[]; fed: number; previewPending: boolean; screens: number }[] = [];
  let firstCall = true;
  const result = await teacherLessonPipeline(
    {
      write: async (_system, _user, onDelta) => {
        if (!firstCall) return { text: "{}", finish: "stop" };
        firstCall = false;
        // Ağdan gelen akış gibi: parçalar arasında bekler (yayım sözü arada kayda düşer).
        for (const piece of chunks(text)) {
          fed += piece.length;
          onDelta(piece);
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
        return { text, finish: "stop" };
      },
    },
    { mode: "topic", topicLabel: "Hücre zarı", prepTitle: "TYT Biyoloji", pages: [], upcomingTopics: [], sanity: false } as Parameters<typeof teacherLessonPipeline>[1],
    {
      onPublish: (item: PublishedLesson) =>
        void events.push({
          blocks: item.lesson.screens[0]!.blocks.map((block) => block.type),
          fed,
          previewPending: item.previewPending === true,
          screens: item.lesson.screens.length,
        }),
    },
  );
  return { text, events, result };
}

describe("yayın sırası", () => {
  it("ilk ekranın anlatımı, ekranın sorusu yazılırken yayımlanır; soru denetlenmiş ekranla ve sonda gelir", async () => {
    const lesson = lessonOf(false);
    const { text, events, result } = await runPipeline(lesson);
    const checkStart = text.indexOf('{"type":"check"');
    expect(events[0]!.blocks).toEqual(["text"]);
    expect(events[0]!.previewPending).toBe(true);
    // Soru henüz yazılmamışken ilk yayım çıktı.
    expect(events[0]!.fed).toBeLessThan(checkStart);
    const settled = events.findIndex((event) => event.blocks.includes("check"));
    expect(settled).toBeGreaterThan(0);
    expect(events.slice(0, settled).every((event) => event.previewPending && !event.blocks.includes("check"))).toBe(true);
    expect(events[settled]!.previewPending).toBe(false);
    expect(events[settled]!.blocks).toEqual(["text", "note", "check"]);
    expect(result.lesson?.screens[0]!.blocks.at(-1)?.type).toBe("check");
    expect(result.timing.previewMs!).toBeLessThanOrEqual(result.timing.firstScreenMs!);
  });

  it("soru tamamlanmadan çözümlü örnek de yayına girer", async () => {
    const lesson = lessonOf(false);
    lesson.screens[0]!.blocks.splice(1, 0, { type: "example", example: {
      prompt: "Bir molekül zardan nasıl geçer?", solution: "Uygun bir kanal kullanır.",
    } } as LessonScreen["blocks"][number]);
    const { events, text } = await runPipeline(lesson);
    const example = events.find(e => e.blocks.includes("example"));
    expect(example?.previewPending).toBe(true);
    expect(example?.fed).toBeLessThan(text.indexOf('{"type":"check"'));
    expect(example?.blocks).toEqual(["text", "example"]);
  });

  it("yazar soruyu başa yazsa da ilk ekran anlatımla açılır ve soru sona alınır", async () => {
    const { events, result } = await runPipeline(lessonOf(true));
    expect(events.every((event, index) => index > 0 || !event.blocks.includes("check"))).toBe(true);
    expect(events[0]!.blocks[0]).toBe("text");
    expect(result.lesson?.screens[0]!.blocks.map((block) => block.type)).toEqual(["text", "note", "check"]);
  });
});

describe("ders ekranı: ilk ekranın sorusu hazırlanırken", () => {
  const previewLesson = (): LessonV3 =>
    ({
      ...lessonOf(false),
      screens: [{ ...opener(false), blocks: [opener(false).blocks[0]!] }],
      summary: undefined,
    }) as LessonV3;

  it("anlatımdan örneğe geçer, geciken asıl soruyu atlamaz", () => {
    const { rerender } = render(
      <ExamLessonSteps lesson={sealLessonV3ForPlay(previewLesson())} building previewPending upcoming={["Difüzyon"]} closeHref="/deneme-sinavlari/p" />,
    );
    // Giriş kartından ilk ekrana geç.
    const start = screen.getAllByRole("button").find((button) => /Derse başla|Devam et/.test(button.textContent ?? ""));
    expect(start).toBeTruthy();
    fireEvent.click(start!);
    expect(screen.getByText(QUESTION_PENDING_LINE)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Devam et/ }));
    expect(screen.queryByRole("button", { name: /Dersi bitir/ })).toBeNull();
    const extended = previewLesson();
    extended.screens[0]!.blocks.push({ type: "example", example: {
      prompt: "Bir molekül zardan nasıl geçer?", solution: "Uygun bir kanal kullanır.",
    } } as LessonScreen["blocks"][number]);
    rerender(<ExamLessonSteps lesson={sealLessonV3ForPlay(extended)} building previewPending closeHref="/" />);
    expect(screen.getByText(/Uygun bir kanal kullanır/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Dersi bitir/ })).toBeNull();
    rerender(
      <ExamLessonSteps
        lesson={sealLessonV3ForPlay({ ...lessonOf(false), screens: [opener(false)], summary: undefined } as LessonV3)}
        building
        upcoming={["Difüzyon"]}
        closeHref="/deneme-sinavlari/p"
      />,
    );
    expect(screen.queryByText(QUESTION_PENDING_LINE)).toBeNull();
    expect(screen.getByText(/Hücre zarı her maddeyi/)).toBeTruthy();
    expect(screen.queryByText(/Uygun bir kanal kullanır/)).toBeNull();
    expect(screen.queryByRole("button", { name: /Devam et/ })).toBeNull();
  });

  it("başka kavramı ya da kontrol sonrasındaki gizli çözümü öne taşımaz", () => {
    const data = previewLesson();
    const example = { type: "example", example: { prompt: "Gizli soru", solution: "Gizli işlem" } } as LessonScreen["blocks"][number];
    data.screens.push({ ...opener(true), blocks:[trueFalse("Önce dene"), example] });
    const { rerender } = render(<ExamLessonSteps lesson={sealLessonV3ForPlay(data)} building previewPending closeHref="/" />);
    fireEvent.click(screen.getByRole("button", { name: /Devam et|Derse başla/ }));
    fireEvent.click(screen.getByRole("button", { name: /Devam et/ }));
    expect(screen.queryByText(/Gizli/)).toBeNull();
    data.screens[1] = { ...second, blocks: [example] };
    rerender(<ExamLessonSteps lesson={sealLessonV3ForPlay(data)} building previewPending closeHref="/" />);
    expect(screen.queryByText(/Gizli/)).toBeNull();
    data.screens[1] = { ...opener(false), source: { file: "başka.pdf", page: 3 }, blocks: [example] };
    rerender(<ExamLessonSteps lesson={sealLessonV3ForPlay(data)} building previewPending closeHref="/" />);
    expect(screen.queryByText(/Gizli/)).toBeNull();
    data.screens[1] = { ...opener(false), blocks: [example] };
    rerender(<ExamLessonSteps lesson={sealLessonV3ForPlay(data)} building previewPending closeHref="/" />);
    expect(screen.getByText(/Gizli işlem/)).toBeTruthy();
  });
});
