import { parseLearningPreferences } from "@/lib/learning/exam-prep-ui-path";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  readProgramGoal,
  YKS_PROGRAMS,
  clampTargetScore,
  extraPracticeForTarget,
  masteryBarForTarget,
  reviewPassesForTarget,
  targetPlanHint,
  targetPlanMode,
  targetTempoFactor,
} from "@/lib/learning/target-plan";

describe("hedef puana göre plan kipi", () => {
  it("splits 50–100 into pass / solid / peak", () => {
    expect(targetPlanMode(null)).toBe("solid");
    expect(targetPlanMode(69)).toBe("pass");
    expect(targetPlanMode(70)).toBe("solid");
    expect(targetPlanMode(84)).toBe("solid");
    expect(targetPlanMode(85)).toBe("peak");
    expect(clampTargetScore(380)).toBe(100);
    expect(masteryBarForTarget(90)).toBe(90);
    expect(masteryBarForTarget(60)).toBe(60);
    expect(targetTempoFactor(90)).toBeGreaterThan(1);
    expect(targetTempoFactor(55)).toBeLessThan(1);
  });

  it("writes a live badge for the wizard slider", () => {
    expect(targetPlanHint(90).badge).toMatch(/daha çok soru/);
    expect(targetPlanHint(75).badge).toMatch(/dengeli/);
    expect(targetPlanHint(55).badge).toMatch(/en çok çıkan konular/);
  });

  it("adds extra quizzes on peak and keeps pass compact", () => {
    expect(extraPracticeForTarget(0, 90)).toBe(2);
    expect(extraPracticeForTarget(1, 75)).toBe(1);
    expect(extraPracticeForTarget(2, 55)).toBe(0);
    expect(reviewPassesForTarget(90, { examHeavy: true })).toBe(2);
    expect(reviewPassesForTarget(55, {})).toBe(0);
    expect(reviewPassesForTarget(55, { measuredLevel: "weak" })).toBe(1);
  });

  it("wizard slider shows the live badge", () => {
    const wizard = readFileSync("src/components/parity/exam-create-wizard.tsx", "utf8");
    expect(wizard).toContain("targetPlanHint(target).badge");
    expect(wizard).toContain("apw-target-hint");
  });
});

describe("K039 · program hedefinin kaynağı", () => {
  const programGoal = { programId: "buu-2026-tip", targetRank: 8000 };
  const officialPlan = { exam: "yks", alan: "say", singleSubject: false };
  const prefs = { examTrack: "yks", programGoal, officialPlan };
  it("öğrencinin istediği sıra ile geçmiş yerleşme sırasını ve kaynağını ayırır", () => {
    const goal = readProgramGoal({ ...prefs, programGoal: { ...programGoal, year: 2099, rank: 42, url: "https://example.invalid" } });
    expect(goal).toMatchObject({ year: 2026, label: "Bursa Uludağ Üniversitesi · Tıp", rank: 8920, targetRank: 8000 });
    expect(goal?.url).toMatch(/^https:\/\/uludag\.edu\.tr\//);
    expect(new Set(YKS_PROGRAMS.map(row => row.id)).size).toBe(YKS_PROGRAMS.length);
    for (const row of YKS_PROGRAMS) {
      expect(readProgramGoal({ ...prefs, officialPlan: { ...officialPlan, alan: row.area },
        programGoal: { programId: row.id, targetRank: 1 } })).toMatchObject({ id: row.id, rank: row.rank, targetRank: 1 });
    }
  });
  it("alan veya sınav değişince, tek derste ve hatalı sırada eski hedefi göstermez", () => {
    for (const value of [null, {}, { ...prefs, examTrack: "kpss" }, { ...prefs, officialPlan: null },
      ...[{ exam: "tus" }, { alan: "ea" }, { singleSubject: true }].map(change => ({ ...prefs, officialPlan: { ...officialPlan, ...change } })),
      { ...prefs, programGoal: { ...programGoal, programId: "buu-2027-tip" } },
      ...[0, -1, 10_000_000, 5.5, "7", null].map(targetRank => ({ ...prefs, programGoal: { ...programGoal, targetRank } })),
    ]) expect(readProgramGoal(value)).toBeNull();
  });
  it("DGS, YDS ve DUS seçimini tercihleri okurken kaybetmez", () => {
    for (const examTrack of ["dgs", "yds", "dus"]) expect(parseLearningPreferences({ examTrack }).examTrack).toBe(examTrack);
  });
});

it("K039 · kapalı veya uyuşmayan bölüm hedefinde kurulum ve kredi işlemi başlamaz", async () => {
  const writes = vi.fn();
  vi.doMock("@/lib/api/guards", async importOriginal => ({
    ...(await importOriginal<typeof import("@/lib/api/guards")>()),
    withUser: async () => ({ ok: true, ctx: { userId: "test", service: { from: writes, rpc: writes } } }),
  }));
  try {
    const { POST } = await import("@/app/api/learning/exam-prep/create/route");
    for (const [flag, id] of [["0", "buu-2026-tip"], ["1", "buu-2026-hukuk"], ["1", "unknown"]]) {
      vi.stubEnv("NEXT_PUBLIC_YKS_PROGRAM_GOAL", flag);
      const response = await POST(new Request("https://cortexplus.test/api/learning/exam-prep/create", {
        method: "POST", body: JSON.stringify({
          title: "Plan", topics: ["Üslü sayılar"], examDate: "2027-06-20",
          learningPreferences: { examTrack: "yks", programGoal: { programId: id, targetRank: 6500 },
            officialPlan: { exam: "yks", alan: "say", singleSubject: false, units: [{
              topic: "Üslü sayılar", programId: "test", unitId: "test#1", codes: ["A1"], rating: null, part: "TYT",
            }] },
          },
        }),
      }));
      expect(response.status).toBe(400);
      expect((await response.json()).error).toMatch(/Bölüm hedefi/);
    }
    expect(writes).not.toHaveBeenCalled();
  } finally {
    vi.doUnmock("@/lib/api/guards");
    vi.unstubAllEnvs();
  }
});
