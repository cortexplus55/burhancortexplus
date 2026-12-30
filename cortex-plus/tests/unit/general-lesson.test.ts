import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import lesson from "../fixtures/general-lesson.json";
import { resolveExamCountdown } from "@/lib/learning/exam-countdown";
import { pickReminder } from "@/lib/learning/study-reminder";
import { buildLocalReminderPlan } from "@/lib/notifications/local-reminders";
import { DAY, advance, initialCheckpoint, practiceSchema, view, type Checkpoint } from "@/lib/learning/local-practice/contract";

const sample = practiceSchema.parse({ ...lesson.definition, userId: randomUUID(), prepId: randomUUID(), topicId: randomUUID(),
  attemptId: randomUUID(), documentId: randomUUID(), generationId: randomUUID(), nodeId: randomUUID() });
const t = Date.parse("2026-12-18T09:00:00Z");
function act(state: Checkpoint, text?: string, now = t) {
  const step = advance(sample, state, { action: text === undefined ? "next" : "submit", text,
    revision: state.revision, requestId: randomUUID() }, now);
  if (typeof step === "string") throw Error(step);
  return step;
}
const example = act(initialCheckpoint);
const question = act(example);

describe("Genel çalışma • kaynaklı, tarihsiz yerel ders", () => {
  it("öğretmen konuyla birlikte tahta açılışını belirler, isteğe bağlı tahta açık kalır", () => {
    expect(view(sample, initialCheckpoint, t)).toMatchObject({ board: true, openBoard: true });
    expect(view({ ...sample, general: { teacherBoard: false } }, initialCheckpoint, t))
      .toMatchObject({ board: true, openBoard: false });
    expect(view(sample, example, t)).toMatchObject({ board: true, openBoard: false });
    expect(view(sample, question, t)).toMatchObject({ board: true, openBoard: false });
    expect(JSON.stringify([lesson.intro, lesson.problem, lesson.solution, sample.board, sample.repairs,
      sample.apply, sample.retry])).not.toMatch(/su bitki|örtü|oksijen üretilir|yansı|yeşil/i);
    expect(JSON.stringify(sample.board)).toContain("enerji");
  });
  it.each(["Işık enerji sağlar.", "Işık enerji kaynağıdır.", "Fotosentez için gereken enerjiyi sağlar."])(
    "yalnız sorulan enerji bağıntısı yeterlidir (%s)", (answer) => {
      const done = act(question, answer);
      expect(view(sample, done, t)).toMatchObject({ phase: "result", evidence: "initial", dueAt: t + DAY });
      expect(done.answers.apply?.correct).toBe(true);
    });
  it("yanlışta kısa dönüş ve yeni örnek, ertesi güne kadar bağımsız soruyu saklar", () => {
    const repair = act(question, "Işık sadece ısıtır.");
    expect(view(sample, repair, t)).toMatchObject({ phase: "repair", board: true });
    const retry = act(repair);
    expect(view(sample, retry, t).prompt).toBe(sample.retry.check.prompt);
    const done = act(retry, "Lamba enerji sağlar.");
    const early = view(sample, done, t + DAY - 1);
    expect(early).toMatchObject({ phase: "result", board: true, evidence: "after_repair" });
    expect(early.prompt).toBeUndefined();
    const delayed = view(sample, done, t + DAY);
    expect(delayed).toMatchObject({ phase: "transfer", board: true, prompt: sample.transfer.check.prompt });
    expect(delayed.prompt).toMatch(/özdeş su bitkisi/);
    expect(delayed.feedback).toBeUndefined();
    expect(done.answers.transfer).toBeUndefined();
    expect(advance(sample, done, { action: "submit", text: "", requestId: randomUUID(), revision: done.revision }, t + DAY)).toBe("unclear");
    expect(advance(sample, done, { action: "next", requestId: randomUUID(), revision: done.revision }, t + DAY)).toBe("conflict");
    const missed = act(done, "B bitkisinde.", t + DAY);
    expect(view(sample, missed, t + DAY).evidence).toBe("review");
    const transfer = act(done, "A bitkisinde, ışık enerji sağlar.", t + DAY);
    expect(view(sample, transfer, t + DAY).evidence).toBe("delayed");
    expect(transfer.answers.transfer?.at).toBe(t + DAY);
  });
  it.each([null, "2026-12-25"])("geri sayım ve iki hatırlatma planlayıcısı • gönderim yok (%s)", (date) => {
    const now = new Date(t);
    const countdown = resolveExamCountdown({ prepExamDate: date, from: now });
    const plan = buildLocalReminderPlan({ now, inAppNotifications: true, studyHour: 19, studiedToday: false,
      prep: { id: sample.prepId, title: "Fotosentez", examDate: date } });
    const reminder = pickReminder({ daysUntilExam: countdown.daysLeft, hasUnfinishedPath: true, streakDays: 0,
      streakBreaksToday: false, hoursSinceActivity: 72, alreadyNotifiedToday: false });
    expect(plan.items.length).toBeGreaterThan(0);
    if (date) {
      expect(countdown.daysLeft).toBe(7);
      expect(reminder?.kind).toBe("countdown");
      expect(plan.items.some(item => /sınav/i.test(item.title))).toBe(true);
    } else {
      expect(countdown.state).toBe("missing");
      expect(countdown.daysLeft).toBeNull();
      expect(["exam_soon", "countdown"]).not.toContain(reminder?.kind);
      expect(JSON.stringify([reminder, plan.items])).not.toMatch(/sınav|gün kaldı|tahmini puan|deneme sınavı/i);
    }
  });
});

it("kayıtlı dersin enerjiyi maddeyle karıştıran cümlesini de açıklayıp yeni uygulamaya geçer", () => {
  const repair = act(question, "Bence enerjiyi su veriyor.");
  const saved = JSON.parse(JSON.stringify(repair));
  expect(view(sample, saved, t).feedback).toMatch(/Su.*ışık.*fırında/iu);
  expect(JSON.stringify(saved)).not.toContain("enerjiyi");
  expect(view(sample, act(saved), t).feedback).toBeUndefined();
  const again = act(repair);
  const done = act(again, "Bitki enerjisini ışıktan alıyor.");
  expect(view(sample, done, t)).toMatchObject({ phase: "result", evidence: "after_repair" });
  expect(done.answers.apply?.correct).toBe(false);
  expect(done.answers.retry?.correct).toBe(true);
});

it("farklı veya eksik kaynakta ışıkla ilgili varsayım yapmaz", () => {
  const submit = { action: "submit" as const, text: "Enerjiyi su veriyor.", requestId: randomUUID(), revision: question.revision };
  const check = sample.apply.check;
  for (const variant of [
    { ...check, explanation: "Bu bilgi notlarda yer almıyor." },
    { ...check, prompt: "Suyun fotosentezdeki rolü nedir?" },
    { ...check, expectedPoints: ["ısı sağlar"] },
  ]) {
    expect(advance({ ...sample, apply: { ...sample.apply, check: variant } }, question, submit, t)).toBe("unclear");
  }
  expect(advance({ ...sample, repairs: [{ text: "Işık gerekli." }] }, question, submit, t)).toBe("unclear");
  for (const text of ["Bence enerjiyi su veriyor ama emin değilim.", "Su enerji verir demedim.", "Bugün hava güzel."]) {
    expect(advance(sample, question, { ...submit, text }, t)).toBe("unclear");
  }
});

it("K013 • kayıtlı dersin sorusu ve notu ışığın görevini doğruluyorsa eş anlamlı yanıtı tanır", () => {
  const text = "Bitki ışığı enerji kaynağı olarak kullanır.";
  expect(act(question, text).answers.apply?.correct).toBe(true);
  const submit = { action: "submit" as const, text, requestId: randomUUID(), revision: question.revision };
  for (const variant of [{ prompt: "Suyun fotosentezdeki rolü nedir?" }, { explanation: "Bu bilgi notlarda yer almıyor." }]) {
    const apply = { ...sample.apply, check: { ...sample.apply.check, ...variant } };
    expect(advance({ ...sample, apply }, question, submit, t)).toBe("unclear");
  }
});
