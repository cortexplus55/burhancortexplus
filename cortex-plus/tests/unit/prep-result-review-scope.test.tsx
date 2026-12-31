import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { makeFakeDb } from "./helpers/fake-supabase";
import ResultPage from "@/app/deneme-sinavlari/[prepId]/sonuc/page";
import ReviewPage from "@/app/deneme-sinavlari/[prepId]/tekrar/page";

const session = vi.hoisted(() => ({ auth: vi.fn(), service: vi.fn(), ui: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ requireStudentArea: session.auth }));
vi.mock("@/lib/supabase/server", () => ({ createServiceClient: session.service }));
vi.mock("@/lib/student/parity-shell-props", () => ({ loadParityShellProps: async () => ({}) }));
vi.mock("@/lib/ui-v2/flags", () => ({ uiV2: session.ui }));
vi.mock("@/lib/admin/feature-flags", () => ({ isFeatureEnabled: async () => true, SPACED_REVIEW_FLAG: "review" }));
vi.mock("@/components/parity/sor-shell", () => ({ ParitySorShell: ({ children }: { children: ReactNode }) => children }));
vi.mock("next/navigation", () => ({ useRouter: () => ({}), notFound: () => { throw new Error("404"); } }));

const owner = "ogrenci";
const other = "baska";
const exams = [
  { id: "a1", exam_prep_id: "a", user_id: owner, started_at: "2026-12-20T10:00:00Z" },
  { id: "a2", exam_prep_id: "a", user_id: owner, started_at: "2026-12-20T10:02:00Z" },
  { id: "b1", exam_prep_id: "b", user_id: owner },
  { id: "x1", exam_prep_id: "a", user_id: other },
];

function attempt(examId: string, score: number | null, time: string | null, userId = owner) {
  const exam = exams.find((e) => e.id === examId)!;
  // Bellek istemcisi ilişki adlarını düz anahtarlardan okur.
  return {
    id: examId + score, exam_id: examId, user_id: userId, score,
    completed_at: time, created_at: time, practice_exams: exam,
    "practice_exams.exam_prep_id": exam.exam_prep_id, "practice_exams.user_id": exam.user_id,
  };
}

function review(prep: string, student: string, front: string) {
  return {
    id: front, user_id: student, exam_prep_id: prep, topic_label: "Mitoz",
    status: "active", source_kind: "card", interval_step: 0, due_on: "2020-01-01",
    item: { mode: "recall", front, back: "Kartın arka yüzü" },
  };
}

function setup(v2 = false) {
  const { db, client } = makeFakeDb({
    exam_preps: [{ id: "a", user_id: owner, title: "Biyoloji" }, { id: "b", user_id: owner, title: "Genetik" }],
    practice_exams: exams,
    practice_exam_attempts: [
      attempt("a1", 0, "2026-12-20T10:01:30Z"),
      attempt("a2", 60, "2026-12-20T10:05:37Z"),
      attempt("a2", 80, null),
      attempt("a2", 87, "2026-12-20T10:06:00Z", other),
      attempt("x1", 96, "2026-12-20T10:07:00Z"),
      attempt("b1", 92, "2026-12-20T10:08:00Z"),
    ],
    exam_prep_topics: [{ exam_prep_id: "a", label: "Mitoz" }],
    exam_prep_topic_mastery: [{
      user_id: owner, exam_prep_id: "a", topic_key: "mitoz", evidence_count: 3, measured_level: "weak",
      first_attempt_correct: 0, first_attempt_total: 3,
    }],
    exam_prep_review_items: [
      review("b", owner, "B hazırlığının sorusu"),
      review("a", other, "Başka öğrencinin sorusu"),
      review("a", owner, "A hazırlığının sorusu"),
    ],
    // Genel defterde hazırlık kimliği yok. Aynı başlık eşleşme kanıtı olamaz.
    mistake_entries: [{
      id: "b-mistake", user_id: owner, source: "quiz", topic_label: "Mitoz",
      source_ref: "b-denemesi:q:0", question_text: "B defteri", mastered_at: null,
    }],
  });
  const from = client.from;
  const select = vi.fn();
  client.from = (table: string) => {
    const builder = from(table);
    if (table === "practice_exam_attempts") {
      const original = builder.select;
      builder.select = (columns: string) => { select(columns); return original(columns); };
    }
    return builder;
  };
  session.auth.mockResolvedValue({ supabase: client, user: { id: owner } });
  session.service.mockReturnValue(client);
  session.ui.mockResolvedValue(v2);
  return { db, select };
}

async function result(prepId: string, examId?: string) {
  return renderToStaticMarkup(await ResultPage({
    params: Promise.resolve({ prepId }), searchParams: Promise.resolve({ examId, score: "99" }),
  }));
}

async function repeat(hedef?: string) {
  return renderToStaticMarkup(await ReviewPage({
    params: Promise.resolve({ prepId: "a" }), searchParams: Promise.resolve({ hedef }),
  }));
}

describe("Deneme sonucu ve tekrar yalnız ilgili öğrenci ile hazırlığa aittir", () => {
  it.each([false, true])("K026 · dört sonuç türü, iki yol ve kapalı ayrıntılar (v2=%s)", async v2 => {
    const { db } = setup(v2);
    const verdicts = ["dogru", "kismen", "yanlis", "bos"];
    db.tables.practice_exam_questions = verdicts.map((id, sort_order) => ({ id, exam_id: "a2", question_type: "open", sort_order }));
    db.tables.practice_exam_item_reviews = verdicts.map(verdict => ({
      question_id: verdict, attempt_id: "a260", verdict, is_correct: verdict === "dogru", user_answer: verdict === "bos" ? "" : "Örnek",
    }));
    const html = await result("a", "a2");
    expect(html).toContain('href="/deneme-sinavlari/a/deneme/a2/incele"');
    expect(html).toContain('href="/deneme-sinavlari/a/deneme/a2/incele?filtre=yanlis"');
    expect(html).toContain("Sonuç ayrıntıları");
    expect(html).not.toContain("<details open");
    if (v2) {
      expect(html).toContain('aria-valuenow="60"');
      expect(html).toContain("1 doğru, 1 kısmen, 1 yanlış, 1 boş");
    } else {
      expect(html.match(/class="exam-result-stat-value[^>]*>1</g)).toHaveLength(4);
    }
  });

  it.each([false, true])("B daha yeni olsa da A'nın son tamamlanan denemesini bulur (v2=%s)", async (v2) => {
    const { select } = setup(v2);
    const a = await result("a");
    expect(a).toContain(">60<");
    expect(a).toContain("3 dk 37 sn");
    expect(a).toContain("/deneme-sinavlari/a/deneme/a2/incele");
    expect(select).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("practice_exams!inner("));
    expect(await result("b")).toContain(">92<");
  });

  it("belirtilen sınavın sıfır puanını gösterir, URL puanını ve daha yeni sınavı kullanmaz", async () => {
    setup();
    const a = await result("a", "a1");
    expect(a).toContain(">0<");
    expect(a).toContain("1 dk 30 sn");
    expect(a).toContain("/deneme-sinavlari/a/deneme/a1/incele");
  });

  it.each(["b1", "x1", "silinmis"])("başka hazırlık, başka öğrenci veya kayıp sınav için başka sonuç getirmez (%s)", async (examId) => {
    const { db } = setup();
    if (examId === "silinmis") db.tables.practice_exam_attempts = [attempt("a1", 82, "2026-12-20T10:05:00Z")];
    expect(await result("a", examId)).toContain("Bu deneme bulunamadı.");
    expect(db.log.filter((q) => q.table === "practice_exam_attempts")).toHaveLength(1);
    expect(db.log.some((q) => q.table === "practice_exam_item_reviews")).toBe(false);
  });

  it("son notlanmış denemeyi tamamlanma zamanına göre seçer", async () => {
    const { db } = setup();
    db.tables.practice_exam_attempts = [
      { ...attempt("a2", 60, "2026-12-20T10:05:37Z"), created_at: "2026-12-20T10:00:00Z" },
      attempt("a1", 70, "2026-12-20T10:04:00Z"),
      attempt("a1", null, "2026-12-20T10:07:00Z"),
      attempt("a1", 120, "2026-12-20T10:08:00Z"),
    ];
    expect(await result("a")).toContain(">60<");
  });

  it.each([true, false])("notu olmayan denemeyi sıfır gibi değerlendirmez (v2=%s)", async (v2) => {
    const { db } = setup(v2);
    db.tables.exam_preps[0]!.target_score = 80;
    db.tables.practice_exam_attempts = [attempt("a1", null, "2026-12-20T10:07:00Z")];
    const explicit = await result("a", "a1");
    expect(explicit).toContain("Ölçülmedi");
    expect(explicit).not.toContain("Temel konulara dönmen iyi olur");
    expect(await result("a")).toContain("Ölçülmedi");
    expect(db.log.some((q) => q.table === "practice_exam_item_reviews")).toBe(false);
  });

  it("hazırlığa erişilemiyorsa deneme sorgulanmaz", async () => {
    const { db } = setup();
    await expect(result("yabanci")).rejects.toThrow("404");
    expect(db.log.some((q) => q.table === "practice_exam_attempts")).toBe(false);
  });

  it.each([true, false])("hedefli tekrara genel defteri katmaz, bağımsız bağlantı verir (kart var=%s)", async (hasCards) => {
    const { db } = setup();
    if (!hasCards) db.tables.exam_prep_review_items = [];
    const html = await repeat("1");
    if (hasCards) expect(html).toContain("A hazırlığının sorusu");
    expect(html).not.toContain("B hazırlığının sorusu");
    expect(html).not.toContain("Başka öğrencinin sorusu");
    expect(db.log.some((q) => q.table === "mistake_entries")).toBe(false);
    expect(html).toContain('href="/yanlislarim"');
  });

  it("günlük tekrarda genel defter yüklenmez", async () => {
    const { db } = setup();
    const html = await repeat();
    expect(html).toContain("A hazırlığının sorusu");
    expect(html).not.toContain("/yanlislarim");
    expect(db.log.some((q) => q.table === "mistake_entries")).toBe(false);
  });
});
