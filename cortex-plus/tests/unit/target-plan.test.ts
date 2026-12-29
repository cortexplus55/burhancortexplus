import { buildSetupTree } from "@/lib/curriculum/official-setup";
import { programTestWeight } from "@/lib/curriculum/yks-alan";
import { parseLearningPreferences } from "@/lib/learning/exam-prep-ui-path";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  readExamGoal,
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
      expect(row.id).toMatch(/^[a-z0-9-]{1,64}$/);
      expect(row.rank).toBeGreaterThan(0);
      expect(row.url).toMatch(/^https:\/\/(?:w3\.bilkent|aday\.hku|uludag)\.edu\.tr\//u);
      expect(readProgramGoal({ ...prefs, examTrack: row.area === "tyt" ? "tyt" : "yks", officialPlan: { ...officialPlan, alan: row.area },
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
  it("TYT hedefi AYT dersi veya lisans alanı seçmez, ilk 13 programın kayıtları korunur", () => {
    const tyt = { ...prefs, examTrack: "tyt", officialPlan: { ...officialPlan, alan: "tyt" },
      programGoal: { programId: "buu-2026-anestezi", targetRank: 200000 } };
    expect(readProgramGoal(tyt)).toMatchObject({ year: 2026, rank: 237491 });
    expect(readProgramGoal({ ...tyt, examTrack: "yks" })).toBeNull();
    expect(readProgramGoal({ ...tyt, programGoal })).toBeNull();
    expect(readProgramGoal({ ...prefs, programGoal: tyt.programGoal })).toBeNull();
    expect(programTestWeight("tyt", "yks-2026-matematik", "TYT")).toBe(0.33);
    expect(programTestWeight("tyt", "yks-2026-tarih", "TYT")).toBe(0.17);
    expect(programTestWeight("tyt", "yks-2026-matematik", "AYT")).toBeNull();
    expect(YKS_PROGRAMS.find(p => p.id === "bilkent-2026-hukuk-tam")).toMatchObject({ rank: 318 });
    expect(YKS_PROGRAMS.find(p => p.id === "hku-2026-ozel-egitim-tam")).toMatchObject({ area: "soz", rank: 4841 });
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
    for (const [flag, type, value] of [["0", "LGS", 450], ["1", "LGS", 501], ["1", "TUS", 450]] as const) {
      vi.stubEnv("NEXT_PUBLIC_YKS_PROGRAM_GOAL", flag);
      const response = await POST(new Request("https://cortexplus.test/api/learning/exam-prep/create", {
        method: "POST", body: JSON.stringify({
          title: "Plan", examType: type, topics: ["Üslü sayılar"], examDate: "2027-06-20",
          learningPreferences: { examTrack: "lgs", examGoal: { exam: "lgs", value },
            officialPlan: { exam: "lgs", alan: null, singleSubject: false, units: [{
              topic: "Üslü sayılar", programId: "test", unitId: "test#1", codes: ["A1"], rating: null, part: null,
            }] },
          },
        }),
      }));
      expect(response.status).toBe(400);
      expect((await response.json()).error).toMatch(/Sınav hedefi/);
    }
    // Gerçek kayıt defterinden seçilmiş bir ünite başka sınavın planına giremez.
    vi.stubEnv("NEXT_PUBLIC_YKS_PROGRAM_GOAL", "1");
    for (const [exam, source] of [["lgs", "tus"], ["yks", "lgs"], ["yks", "yks"]] as const) {
      const subject = buildSetupTree(source).subjects.find(s => source !== "yks" || s.part === "AYT")!;
      const unit = subject.units[0]!;
      const goal = exam === "yks"
        ? { examTrack: "tyt", programGoal: { programId: "buu-2026-anestezi", targetRank: 200000 } }
        : { examTrack: exam, examGoal: { exam, value: 450 } };
      const response = await POST(new Request("https://cortexplus.test/api/learning/exam-prep/create", {
        method: "POST", body: JSON.stringify({
          title: "Plan", examType: exam.toUpperCase(), topics: [unit.title], examDate: "2027-06-20",
          learningPreferences: { ...goal,
            officialPlan: { exam, alan: exam === "yks" ? "tyt" : null, singleSubject: false, units: [{
              topic: unit.title, programId: unit.programId, unitId: unit.id, part: subject.part,
              codes: [unit.outcomes[0]!.code], rating: null,
            }] },
          },
        }),
      }));
      expect(response.status).toBe(400);
      expect((await response.json()).error).toMatch(/hedefi/);
    }
    expect(writes).not.toHaveBeenCalled();
  } finally {
    vi.doUnmock("@/lib/api/guards");
    vi.unstubAllEnvs();
  }
});

describe("K039 · diğer sınavlar için kişisel puan ve sıra", () => {
  const prefs = (exam: string, value: unknown) => ({
    examTrack: exam, officialPlan: { exam, alan: null, singleSubject: false },
    examGoal: { exam, value, kind: "istemciden gelen yanlış tür" },
  });
  it.each(["ales", "kpss", "yds", "lgs"])("%s puan hedefinde ölçek ve ondalık hassasiyet", exam => {
    const max = exam === "lgs" ? 500 : 100;
    expect(readExamGoal(prefs(exam, max))).toEqual({ exam, kind: "puan", value: max });
    expect(readExamGoal(prefs(exam, max - 0.25))?.value).toBe(max - 0.25);
    for (const value of [0, max - 0.001, max + 1, String(max), null, NaN, Infinity]) {
      expect(readExamGoal(prefs(exam, value))).toBeNull();
    }
  });
  it.each(["dgs", "tus", "dus"])("%s yalnız pozitif tam sıralama alır", exam => {
    expect(readExamGoal(prefs(exam, 250))).toEqual({ exam, kind: "sıralama", value: 250 });
    for (const value of [0, -1, 3.5, 10_000_000]) expect(readExamGoal(prefs(exam, value))).toBeNull();
  });
  it("alan, tek ders, yanlış sınav veya çakışan hedefleri reddeder", () => {
    const base = prefs("lgs", 410);
    for (const value of [null, {}, prefs("toString", 20), prefs("yks", 200), prefs("lgs", 99),
      { ...base, programGoal: { programId: "buu-2026-tip", targetRank: 1234 } },
      { ...base, examTrack: "tus" }, { ...base, examGoal: prefs("tus", 220).examGoal },
      ...[{ alan: "ea" }, { singleSubject: true }, { exam: "kpss" }].map(change => ({
        ...base, officialPlan: { ...base.officialPlan, ...change },
      })),
    ]) expect(readExamGoal(value)).toBeNull();
  });
});
