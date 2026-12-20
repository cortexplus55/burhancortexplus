import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { lessonCheckResults, scoreLessonFromAnswers } from "@/lib/learning/lesson-play";
import { meaningEnabled, tryMeaning, withVerifiedMeanings } from "@/lib/learning/node/meaning";
import type { SectionCheck } from "@/lib/learning/teaching-standards";

const provider = vi.hoisted(() => ({ reserveMeaning: vi.fn(), readMeaning: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/learning/meaning-reader", () => provider);

const first = "Yazar metni kaleme alır";
const check: SectionCheck = { type: "explain", prompt: "Yazarın görevi nedir?", expectedPoints: [first],
  explanation: "Metni oluşturan kişi yazardır." };
const text = "O hikâyeyi yazan kişidir.";
const answer = { lessonAnswers: { 0: { text, correct: true } }, __lessonMeaningV1: { 0: true } };
const lesson = { sections: [{ check }] };
const scope = { userId: "user", attemptId: "session", generationId: "version" };
const item = { relation: "same", studentQuote: text, referenceQuote: first };

function setup() {
  const db = {
    from: vi.fn().mockReturnThis(), update: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: { id: scope.attemptId }, error: null }),
  };
  const req = {
    ...scope, check, text, prepId: "prep", nodeId: "node", index: 0, variant: "primary" as const,
    service: db as unknown as SupabaseClient,
    attempt: { status: "active", generation_id: scope.generationId, updated_at: "stamp", answer_meta: { cursor: 3 } },
  };
  return { db, req };
}

describe("Sunucu kararı ve ders kaydı", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("CP_SEMANTIC_TEACHER_USERS", "user, other");
    provider.reserveMeaning.mockResolvedValue(true);
    provider.readMeaning.mockResolvedValue({ clean: true, items: [item] });
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  it("izin listesi kapalıyken, ipucunda ve eski oturumda model çağırmaz", async () => {
    const { db, req } = setup();
    expect(meaningEnabled("other")).toBe(true);
    expect(meaningEnabled("oth")).toBe(false);
    expect(await tryMeaning({ ...req, text: "Bilmiyorum." })).toBeNull();
    expect(await tryMeaning({ ...req, generationId: "old" })).toBeNull();
    expect(await tryMeaning({ ...req, attempt: { ...req.attempt, status: "completed" } })).toBeNull();
    for (const value of ["", "*", "user-two"]) {
      vi.stubEnv("CP_SEMANTIC_TEACHER_USERS", value);
      expect(await tryMeaning(req)).toBeNull();
    }
    expect(provider.reserveMeaning).not.toHaveBeenCalled();
    expect(db.update).not.toHaveBeenCalled();
  });

  it("başarıyı kayıt sonrasında gösterir, aynı cevap ve bitiş için modeli yinelemez", async () => {
    const { db, req } = setup();
    expect(await tryMeaning(req)).toMatchObject({ correct: true, pointMatches: [true] });
    const meta = db.update.mock.calls[0][0].answer_meta;
    expect(meta.cursor).toBe(3);
    expect(JSON.stringify(meta)).not.toContain(text);
    expect(db.eq).toHaveBeenCalledWith("updated_at", "stamp");
    expect(db.eq).toHaveBeenCalledWith("user_id", scope.userId);
    expect(db.is).toHaveBeenCalledWith("complete_request_id", null);
    const cached = { ...req, attempt: { ...req.attempt, answer_meta: meta } };
    expect(await tryMeaning(cached)).toMatchObject({ correct: true });
    expect(await tryMeaning({ ...cached, text: "Başka cümle." })).toBeNull();
    const final = withVerifiedMeanings({ ...answer, __lessonMeaningV1: { 0: false } }, lesson, scope, meta);
    expect(scoreLessonFromAnswers(lesson, final)).toMatchObject({ total: 1, score: 1 });
    expect(lessonCheckResults(lesson, final)).toEqual([{ correct: true, index: 0, prompt: check.prompt }]);
    expect(provider.readMeaning).toHaveBeenCalledOnce();
    expect(provider.reserveMeaning).toHaveBeenCalledOnce();
    for (const other of [{ userId: "x" }, { generationId: "x" }, { attemptId: "x" }]) {
      expect(withVerifiedMeanings(answer, lesson, { ...scope, ...other }, meta).__lessonMeaningV1).toBeUndefined();
    }
    const changed = { sections: [{ check: { ...check, explanation: "Metin değişti." } }] };
    expect(withVerifiedMeanings(answer, changed, scope, meta).__lessonMeaningV1).toBeUndefined();
    const edit = { lessonAnswers: { 0: { text: "Farklı" } } };
    expect(withVerifiedMeanings(edit, lesson, scope, meta).__lessonMeaningV1).toBeUndefined();
  });

  it("tarayıcıdan gelen puanı, tekrar sorusunu ve doğrulanamayan kaydı ilk cevaba taşımaz", async () => {
    const { db, req } = setup();
    expect(await tryMeaning({ ...req, variant: "retry" })).toMatchObject({ correct: true });
    for (const meta of [undefined, {}, db.update.mock.calls[0][0].answer_meta]) {
      const final = withVerifiedMeanings(answer, lesson, scope, meta);
      expect(scoreLessonFromAnswers(lesson, final)).toMatchObject({ total: 0, score: 0 });
      expect(lessonCheckResults(lesson, final)).toEqual([]);
    }
  });

  it("açık karşıtlığı ilk denemede yanlış olarak tutar", async () => {
    const { db, req } = setup();
    const opposite = "Yazar asla metin yazmaz.";
    provider.readMeaning.mockResolvedValue({ clean: true, items: [{ ...item, relation: "opposite", studentQuote: opposite }] });
    expect(await tryMeaning({ ...req, text: opposite })).toMatchObject({ correct: false, repairPoint: 0 });
    const final = withVerifiedMeanings({ lessonAnswers: { 0: { text: opposite } } }, lesson, scope, db.update.mock.calls[0][0].answer_meta);
    expect(scoreLessonFromAnswers(lesson, final)).toMatchObject({ total: 1, score: 0 });
    expect(lessonCheckResults(lesson, final)[0].correct).toBe(false);
  });

  it("eksik yanıt, kota, sağlayıcı ve eşzamanlı kayıt sorunlarında puan yazmaz", async () => {
    const { db, req } = setup();
    provider.reserveMeaning.mockResolvedValueOnce(false);
    expect(await tryMeaning(req)).toBeNull();
    expect(provider.readMeaning).not.toHaveBeenCalled();
    provider.readMeaning.mockRejectedValueOnce(new Error("offline"));
    expect(await tryMeaning(req)).toBeNull();
    provider.readMeaning.mockResolvedValueOnce({ clean: true, items: [item, { relation: "missing", studentQuote: "", referenceQuote: "" }] });
    const partial = await tryMeaning({ ...req, check: { ...check, expectedPoints: [first, "İkinci nokta"] } });
    expect(partial).toMatchObject({ unmeasured: true });
    expect(partial?.expectedPoints).toBeUndefined();
    expect(db.update).not.toHaveBeenCalled();
    db.maybeSingle.mockResolvedValueOnce({ data: null });
    expect(await tryMeaning(req)).toBeNull();
    db.maybeSingle.mockRejectedValueOnce(new Error("offline"));
    expect(await tryMeaning(req)).toBeNull();
  });
});
