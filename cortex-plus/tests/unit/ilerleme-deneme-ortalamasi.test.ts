import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import IlerlemePage from "@/app/ilerleme/page";
import { mockResultsFromRows } from "@/lib/learning/prep-mock-results";
import { makeFakeDb } from "./helpers/fake-supabase";

const state = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/auth/session", () => ({
  requireStudentArea: async () => ({ supabase: state.client, user: { id: "u" } }),
}));
vi.mock("@/lib/supabase/server", () => ({ createServiceClient: () => state.client }));
vi.mock("@/lib/student/parity-shell-props", () => ({ loadParityShellProps: async () => ({}) }));
vi.mock("@/lib/learning/prep-insights-load", () => ({ loadNearestPrepInsights: async () => null }));
vi.mock("@/lib/mastery-map/net-load", () => ({ loadPrepNet: async () => null }));
vi.mock("@/lib/learning/mistake-notebook", () => ({ countMistakes: async () => ({ open: 0, mastered: 0 }) }));
vi.mock("@/components/parity/sor-shell", () => ({ ParitySorShell: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/components/parity/progress-freshness", () => ({ ProgressFreshness: () => null }));

function attempt(day: number, score: unknown) {
  const time = new Date(Date.UTC(2026, 0, day)).toISOString();
  return { id: String(day), user_id: "u", score, completed_at: time, created_at: time };
}

async function renderPage(attempts: Record<string, unknown>[], hasQuiz = true) {
  const { client } = makeFakeDb({
    quizzes: hasQuiz ? [{ user_id: "u" }] : [],
    practice_exam_attempts: attempts,
  });
  state.client = client;
  return renderToStaticMarkup(await IlerlemePage());
}

function grade(html: string) {
  return /Deneme ortalaması<\/p><p[^>]*>([^<]+)<\/p>/.exec(html)?.[1];
}

describe("İlerleme sayfasındaki deneme ortalaması", () => {
  it("0 ve 80 ortalaması 40'tır", async () => {
    const html = await renderPage([attempt(1, 0), attempt(2, 80)]);
    expect(grade(html)).toBe("40/100");
  });

  it("metin olarak dönen notları da alır, taslak ve başka kullanıcı hariç", async () => {
    const html = await renderPage([
      attempt(1, "0"),
      attempt(2, 80),
      { ...attempt(3, 99), user_id: "başka" },
      { ...attempt(4, 70), completed_at: null },
    ]);
    expect(grade(html)).toBe("40/100");
  });

  it("gerçek sıfır tek başına da sonuçtur", async () => {
    const html = await renderPage([attempt(1, 0)], false);
    expect(grade(html)).toBe("0/100");
    expect(html).not.toContain("Henüz ilerleme verin yok");
  });

  it("başka bir etkinlik varken not yoksa Ölçülmedi yazar", async () => {
    const html = await renderPage([null, undefined, "", " ", false, -1, 101, Number.NaN].map((s, i) => attempt(i + 1, s)));
    expect(grade(html)).toBe("Ölçülmedi");
  });

  it("notlar okunamadığında not yokmuş gibi davranmaz", async () => {
    const { client } = makeFakeDb({ quizzes: [{ user_id: "u" }] });
    const from = client.from;
    state.client = {
      from(table: string) {
        const query = from(table);
        if (table === "practice_exam_attempts") {
          const result = Promise.resolve({ data: null, error: { message: "offline" } });
          query.then = result.then.bind(result);
        }
        return query;
      },
    };
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      expect(grade(renderToStaticMarkup(await IlerlemePage()))).toBe("Yüklenemedi");
    } finally {
      log.mockRestore();
    }
  });

  it("hiç etkinlik yokken ilk deneme çağrısını korur ve sıfır not göstermez", async () => {
    const html = await renderPage([], false);
    expect(html).toContain("Deneme çöz");
    expect(html).toContain("henüz ölçülmedi");
    expect(html).not.toContain("0/100");
  });

  it("önce notlu bitişleri ayırır, oluşturma sırasından bağımsız son 10 bitişi alır", async () => {
    const html = await renderPage([
      attempt(1, 100),
      ...Array.from({ length: 9 }, (_, i) => attempt(i + 2, 50)),
      { ...attempt(11, 0), created_at: attempt(0, 0).created_at },
      ...Array.from({ length: 12 }, (_, i) => attempt(i + 12, null)),
      ...Array.from({ length: 12 }, (_, i) => ({ ...attempt(i + 24, 99), completed_at: null })),
    ]);
    expect(grade(html)).toBe("45/100");
  });

  it("hazırlık özetinde notsuz son kayıt gerçek notu değiştirmez", () => {
    const results = mockResultsFromRows({
      prepId: "p",
      exams: [{ id: "a", title: "A" }, { id: "b", title: "B" }],
      attempts: [
        { exam_id: "a", score: 80, completed_at: "2026-12-01" },
        { exam_id: "a", score: null, completed_at: "2026-12-02" },
        { exam_id: "b", score: 0, completed_at: "2026-12-03" },
      ],
    });
    expect(results.map(row => [row.examId, row.pct])).toEqual([["b", 0], ["a", 80]]);
  });
});
