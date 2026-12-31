// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ExamLessonSteps } from "@/components/parity/exam-lesson-steps";
import { LessonRevisit } from "@/components/parity/lesson-revisit";
import { lessonRevisit, markRevisit, readyLessonAfter, suggestSavedLesson, type RevisitMarks } from "@/lib/learning/lesson-revisit";
import type { PublicLessonV3 } from "@/lib/learning/lesson-play-v3";

afterEach(() => { cleanup(); sessionStorage.clear(); });

const prompt = "Dört eş parçadan biri boyanırsa payda kaçtır?";
const question = { type: "check", check: { type: "mcq", prompt, options: ["Dört", "Bir"] } } as const;
const text = "Payda, bütünün kaç eş parçaya bölündüğünü gösterir.";
const answer = "Bütün dört eş parçaya bölündüğü için payda dörttür.";
const example = { prompt: "İki eş parçada payda kaçtır?", solution: "İki eş parça olduğundan payda ikidir." };
const group = { heading: "Eş parçalar", concept: "Payda", source: { file: "not.pdf", page: 1 } };
const lesson: PublicLessonV3 = { format: 3, title: "Kesirler", screens: [
  { ...group, blocks: [{ type: "text", text }] },
  { ...group, blocks: [{ type: "example", example }] },
  { ...group, blocks: [{ type: "check", check: { ...question.check, options: [...question.check.options] } }] },
] };
const initial: RevisitMarks = markRevisit({}, 2, prompt, { correct: true, explanation: answer }, false);

it("K016 · yalnız yolun gerçekten açık ve sıradaki dersi tanınır", () => {
  const done = { id: "current", kind: "lesson", sortOrder: 2, status: "done" };
  const later = { id: "later", kind: "lesson", sortOrder: 4, status: "ready" };
  const test = { id: "test", kind: "quiz", sortOrder: 3, status: "ready" };
  expect(readyLessonAfter([later, done], done.id)).toBe("later");
  expect(readyLessonAfter([later, { ...test, status: "skipped" }, done], done.id)).toBe("later");
  expect(readyLessonAfter([later, done, test], done.id)).toBeNull();
  expect(readyLessonAfter([later, done], "other")).toBeNull();
  for (const change of [{ status: "hidden" }, { status: "locked" }, { status: "skipped" }, { status: "done" },
    { planLocked: true }, { kind: "quiz" }, { sortOrder: 1 }]) {
    expect(readyLessonAfter([done, { ...later, ...change }], done.id)).toBeNull();
  }
});

it("K016 · karışık ölçümler tek başlıkta kalır, uzun tekrara kısa süre yazılmaz", () => {
  const [right] = lessonRevisit(lesson, initial);
  const retry = { ...right, status: "partial" as const, sectionIndex: 5, text: text.repeat(60) };
  render(<LessonRevisit result items={[right, retry, { ...right, title: "Pay", sectionIndex: 7, status: "recovered" }]} />);
  const summary = screen.getByLabelText("Bu dersteki yanıtların");
  expect(summary.textContent?.match(/Payda/g)).toHaveLength(1);
  expect(screen.getByText("Tekrar önerisi").nextElementSibling?.textContent).toBe("Payda");
  expect(screen.getByText("Tekrarda doğru yanıtladın").nextElementSibling?.textContent).toBe("Pay");
  expect(screen.queryByText("Doğru yanıtladın")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Eksiklerimi pekiştir" }));
  expect(screen.getByText(/Yanıtının bir kısmı doğru/)).toBeTruthy();
  expect(screen.queryByText(/2 dk/)).toBeNull();
});

it("K016 · gerekçe yoksa kendi kendine kontrol sözü vermez, eski açıklama yine açılır", () => {
  const missed = markRevisit({}, 2, prompt, { correct: false }, false);
  render(<LessonRevisit result items={lessonRevisit(lesson, missed)} />);
  expect(screen.queryByText(/Eksiklerimi pekiştir/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Zorlandığım yere dön" }));
  expect(screen.getByText(text)).toBeTruthy();
});

it("yalnız ölçülmüş kavramın önce gördüğü aynı kaynaklı anlatımını bulur", () => {
  expect(lessonRevisit(lesson, initial)).toEqual([{ title: "Payda", sectionIndex: 2, prompt, status: "correct", text, example, reason: answer }]);
  expect(lessonRevisit(lesson, {})).toEqual([]);
  expect(lessonRevisit(lesson, markRevisit({}, 2, "Farklı bir soru", { correct: true }, false))).toEqual([]);
  for (const other of [{ concept: "Başka kavram" }, { source: { file: "başka.pdf", page: 1 } }, { source: { file: "not.pdf", page: 2 } }]) {
    const screens = [...lesson.screens];
    screens[1] = { ...screens[1], ...other };
    expect(lessonRevisit({ ...lesson, screens }, initial)[0]).toMatchObject({ text: "", example: undefined });
  }
});

it("henüz açılmayan sorunun ardındaki metni ve sonraki örneği çekmez", () => {
  const screens = [...lesson.screens];
  screens[1] = { ...screens[1], blocks: [...screens[2].blocks, { type: "text", text: "Kapalı anlatım" }] };
  screens.push(lesson.screens[1]);
  expect(lessonRevisit({ ...lesson, screens }, initial)[0]).toMatchObject({ text, example: undefined });
});

it("örneğin tahta adımları ve gerekçeleri özgün sırasını korur", () => {
  const screens = [...lesson.screens];
  const board = { ...example, steps: ["Eş parçaları say.", "Paydaya iki yaz."], reasons: ["Bütünün kaç parçadan oluştuğunu arıyoruz.", "İki eş parça var."] };
  screens[1] = { ...group, blocks: [{ type: "example", example: board }] };
  render(<LessonRevisit items={lessonRevisit({ ...lesson, screens }, initial)} />);
  fireEvent.click(screen.getByText("Doğru yaptım ama emin değilim"));
  const rows = screen.getAllByRole("listitem");
  expect(rows).toHaveLength(2);
  rows.forEach((row, i) => {
    expect(row.textContent).toContain(board.steps[i]);
    expect(row.textContent).toContain(board.reasons[i]);
  });
  expect(screen.queryByText(example.solution)).toBeNull();
});

it("ölçülmemiş cevap puan veya öneri üretmez, tekrarda ilk sorunun gerekçesi korunur", () => {
  const missed = markRevisit({}, 2, prompt, { correct: false, explanation: answer }, false);
  expect(markRevisit(missed, 2, prompt, { correct: false, unmeasured: true }, false)).toBe(missed);
  expect(markRevisit({}, 2, prompt, { correct: true }, true)).toEqual({});
  const repaired = markRevisit(missed, 2, "Tekrar sorusu", { correct: true, explanation: "Tekrar açıklaması" }, true);
  expect(lessonRevisit(lesson, repaired)[0]).toMatchObject({ status: "recovered", reason: answer, prompt });
});

it("zorlanılan kavram ilk sıradadır, doğru yanıta da aynı yerden dönülebilir", () => {
  const screens = [...lesson.screens, { ...lesson.screens[2], concept: "Pay" }];
  const data = markRevisit(initial, 3, prompt, { correct: false, explanation: "İki kavramı ayır." }, false);
  render(<LessonRevisit items={lessonRevisit({ ...lesson, screens }, data)} />);
  fireEvent.click(screen.getByText("Zorlandığım yere dön"));
  expect(screen.getByText(/Bu noktada zorlandın/)).toBeTruthy();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Yalnız bu ekranda" } });
  fireEvent.change(screen.getByRole("combobox"), { target: { value: 1 } });
  expect(screen.getByText(/Emin değilsen/)).toBeTruthy();
  expect(screen.queryByDisplayValue("Yalnız bu ekranda")).toBeNull();
  expect(sessionStorage.length).toBe(0);
  expect(screen.getByText(example.solution)).toBeTruthy();
  fireEvent.click(screen.getByText("Tekrarı kapat"));
  expect(screen.queryByText(example.solution)).toBeNull();
});

function mount(correct: boolean, repairExample?: typeof example) {
  const onFinish = vi.fn();
  const onRevisit = vi.fn();
  const grade = vi.fn().mockResolvedValue({ correct, explanation: answer, repairExample });
  const props = { lesson, onFinish, onRevisit, gradeCheck: grade, positionKey: "lesson:active" };
  const { unmount } = render(<ExamLessonSteps {...props} />);
  fireEvent.click(screen.getByRole("button", { name: /Devam et/ }));
  fireEvent.click(screen.getByRole("button", { name: /Devam et/ }));
  expect(screen.queryByText(/emin değilim/i)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: correct ? /Dört/ : /Bir/ }));
  return { onFinish, onRevisit, grade, props, unmount };
}

it("doğru ama emin değilim akışı tekrar notlandırma ve yeni kredi isteği yapmaz", async () => {
  const { grade, onRevisit, onFinish, props, unmount } = mount(true);
  await screen.findByText(/Harika/);
  unmount();
  render(<ExamLessonSteps {...props} />);
  fireEvent.click(screen.getByRole("button", { name: /Devam et/ }));
  await waitFor(() => expect(onRevisit).toHaveBeenCalledWith(lessonRevisit(lesson, initial)));
  expect(onFinish).toHaveBeenCalledWith([], { 2: { pick: 0 } }, {});
  render(<LessonRevisit items={onRevisit.mock.calls[0][0]} />);
  fireEvent.click(screen.getByText("Doğru yaptım ama emin değilim"));
  expect(screen.getByText(text)).toBeTruthy();
  expect(screen.getByText(example.solution)).toBeTruthy();
  expect(grade).toHaveBeenCalledTimes(1);
});

it("tekrar kapısında anlatımı seçmek ilk yanlışı silmez ve tekrar yanıtı uydurmaz", async () => {
  const { grade, onFinish } = mount(false);
  await screen.findByText(/Yanlış/);
  fireEvent.click(screen.getByRole("button", { name: /Devam et/ }));
  fireEvent.click(screen.getByText("Zorlandığım yere dön"));
  expect(screen.getByText(example.solution)).toBeTruthy();
  expect(screen.getByRole("button", { name: /Başla/ })).toBeTruthy();
  fireEvent.click(screen.getByText("Tekrar sorularını çözmeden bitir"));
  await waitFor(() => expect(onFinish).toHaveBeenCalledWith([2], { 2: { pick: 1 } }, {}));
  expect(grade).toHaveBeenCalledTimes(1);
});

it("yeni test öncesi aynı konudan bitirilmiş son dersi seçer, ölçümsüz veya kilitli dersi önermez", () => {
  const sessionMeta = { topicId: "kesirler" };
  const intro = { id: "i", kind: "lesson", sortOrder: 1, status: "done", sessionMeta };
  const more = { ...intro, id: "m", sortOrder: 2 };
  const prior = { ...intro, id: "p", kind: "quiz", sortOrder: 3 };
  const next = { ...prior, id: "n", sortOrder: 4, status: "ready" };
  const nodes = [more, intro, prior, next];
  const last = { nodeId: "p", pct: 60 };
  expect(suggestSavedLesson(nodes, next, last)).toBe("m");
  expect(suggestSavedLesson(nodes, next, { ...last, pct: 0 })).toBe("m");
  for (const pct of [null, 75, 100, -1, NaN]) {
    expect(suggestSavedLesson(nodes, next, { ...last, pct })).toBeNull();
  }
  for (const partial of [{ planLocked: true }, { status: "skipped" }, { status: "locked" }, { sessionMeta: { topicId: "farklı" } }]) {
    expect(suggestSavedLesson([{ ...intro, ...partial }, prior], next, last)).toBeNull();
  }
  expect(suggestSavedLesson(nodes, { ...next, kind: "lesson" }, last)).toBeNull();
  expect(suggestSavedLesson(nodes, { ...next, sessionMeta: { topicId: "" } }, last)).toBeNull();
  expect(suggestSavedLesson(nodes, { ...next, planLocked: true }, last)).toBeNull();
});

it("tereddüt işaretini ders bitmeden puanlama isteğine katmaz, sonuçta yalnız adım kimliğini gönderir", async () => {
  const save = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
  vi.stubGlobal("fetch", save);
  try {
    const onUncertain = vi.fn();
    const items = lessonRevisit(lesson, initial);
    const { rerender } = render(<LessonRevisit items={items} onUncertain={onUncertain} />);
    fireEvent.click(screen.getByText("Doğru yaptım ama emin değilim"));
    expect(onUncertain).toHaveBeenCalledWith(2);
    expect(save).not.toHaveBeenCalled();
    const marked = lessonRevisit(lesson, { 2: { ...initial[2], uncertain: true } });
    const completed = { prepId: "p", attemptId: "a" };
    rerender(<LessonRevisit items={marked} completed={completed} />);
    await screen.findByText(/Yarın farklı bir örnekle/);
    expect(screen.getByText("Doğru, tekrar gerekli")).toBeTruthy();
    rerender(<LessonRevisit items={[...marked]} completed={{ ...completed }} />);
    expect(save).toHaveBeenCalledTimes(1);
    expect(JSON.parse(save.mock.calls[0][1].body)).toEqual({ ...completed, sectionIndex: 2 });
  } finally { vi.unstubAllGlobals(); }
});

it("farklı örnek yoksa tereddüt için takvim kaydı sözü vermez", async () => {
  const save = vi.fn().mockResolvedValue({ ok: false, json: async () => ({ code: "different_example_unavailable" }) });
  vi.stubGlobal("fetch", save);
  try {
    render(<LessonRevisit items={lessonRevisit(lesson, initial)} completed={{ prepId: "p", attemptId: "a" }} />);
    fireEvent.click(screen.getByText("Doğru yaptım ama emin değilim"));
    await screen.findByText(/Yarına eklenmedi/);
    expect(screen.queryByText(/Yarın farklı bir örnekle/)).toBeNull();
  } finally { vi.unstubAllGlobals(); }
});

it("K014 • tek örnekli eski derste ipucunu gösterir, önceki çözümü yeni diye tekrarlamaz", async () => {
  mount(false);
  await screen.findByText(/Yanlış/);
  expect(screen.getByText(answer)).toBeTruthy();
  expect(screen.queryByLabelText("Farklı örnek")).toBeNull();
  expect(screen.queryByText(example.solution)).toBeNull();
});

it("K014 • öğrenci kavramayı geçince doğru, yanlış, tekrar veya değerlendirme yazılmaz", async () => {
  const grade = vi.fn(), onFinish = vi.fn(), onRevisit = vi.fn();
  render(<ExamLessonSteps lesson={lesson} gradeCheck={grade} onFinish={onFinish} onRevisit={onRevisit} onClose={vi.fn()} />);
  for (let i = 0; i < 2; i++) fireEvent.click(screen.getByRole("button", { name: /Devam et/ }));
  fireEvent.click(screen.getByRole("button", { name: "Dersi kapat" }));
  fireEvent.click(screen.getByRole("button", { name: /Soruyu geç.*ölçülmez/ }));
  await waitFor(() => expect(onFinish).toHaveBeenCalledWith([], {}, {}));
  expect(grade).not.toHaveBeenCalled();
  expect(onRevisit).toHaveBeenCalledWith([]);
});

it("K014 • gerekçeli örnekten sonraki ikinci yanlış dersi kilitlemez ve ilk yanıtı değiştirmez", async () => {
  const fresh = { prompt: "Bir saat altı eş zaman aralığına bölündü. Tek aralığın paydası nedir?",
    solution: "Saatteki aralıkları say. Altı eş aralık, bir saatin altıda birini gösterir." };
  const { onFinish, grade } = mount(false, fresh);
  await screen.findByText(/Yanlış/);
  expect(screen.getByLabelText("Farklı örnek").textContent).toContain(fresh.solution);
  expect(screen.queryByText(example.solution)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Devam et/ }));
  fireEvent.click(screen.getByRole("button", { name: /Başla/ }));
  fireEvent.click(screen.getByRole("button", { name: /Bir/ }));
  await screen.findByText(/Yanlış/);
  expect(screen.queryByLabelText("Farklı örnek")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Devam et/ }));
  await waitFor(() => expect(onFinish).toHaveBeenCalledWith([2], { 2: { pick: 1 } }, { 2: { pick: 1 } }));
  expect(grade).toHaveBeenCalledTimes(2);
});

it.each(["Devam et", "Sadece dinlemek istiyorum."])(
  "K013 • kayıtlı LessonV3 yazılı isteği de puansız geçer • %s", async request => {
    const onFinish = vi.fn(), onRevisit = vi.fn(), grade = vi.fn();
    const written: PublicLessonV3 = { ...lesson, screens: [...lesson.screens.slice(0, 2),
      { ...group, blocks: [{ type: "check", check: { type: "explain", prompt } }] }] };
    render(<ExamLessonSteps lesson={written} gradeCheck={grade} onFinish={onFinish} onRevisit={onRevisit} onClose={vi.fn()} />);
    for (let i = 0; i < 2; i++) fireEvent.click(screen.getByRole("button", { name: /Devam et/ }));
    fireEvent.change(screen.getByLabelText("Kendi cümlen"), { target: { value: request } });
    fireEvent.click(screen.getByText("Yanıtı kontrol et"));
    await waitFor(() => expect(onFinish).toHaveBeenCalledWith([], {}, {}));
    expect(grade).not.toHaveBeenCalled();
    expect(onRevisit).toHaveBeenCalledWith([]);
  },
);
