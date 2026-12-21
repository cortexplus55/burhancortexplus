import { describe, expect, it } from "vitest";
import { subjectKeysForAlan } from "@/lib/curriculum/yks-alan";
import { examTrackForGoal, officialSetupHrefForTrack } from "@/lib/learning/exam-wizard-copy";
import { detectTargetExam } from "@/lib/learning/student-pedagogy";
import { GOAL_OPTIONS, WEB_GOAL_OPTIONS } from "@/lib/parity/signup";
import { EMPTY_ANSWERS, signupPresetFrom } from "@/lib/platform/first-run";
import { firstRunEmailSignupBody, firstRunSignupPayload } from "@/lib/platform/first-run-signup";
import { firstStepPlan } from "@/lib/student/first-step";

const read = { checked: false, evidence: null };
const base = { ...EMPTY_ANSWERS, name: "Ece", goal: "yks" as const, grade: "12. sınıf" };
const setup = "/deneme-sinavlari/resmi/kurulum?sinav=yks";

describe("mobil kayıttan resmî kuruluma AYT alanı", () => {
  it.each([
    { detail: "say", title: "AYT Sayısal", count: 4, first: "Matematik" },
    { detail: "ea", title: "AYT Eşit Ağırlık", count: 4, first: "Matematik" },
    { detail: "soz", title: "AYT Sözel", count: 5, first: "Türk Dili ve Edebiyatı" },
  ] as const)("$title seçimi e-posta ve sosyal kayıtta korunur", ({ detail, title, count, first }) => {
    const payload = firstRunSignupPayload({ ...base, detail }, { age: null, terms: read, kvkk: read });
    const body = firstRunEmailSignupBody(payload, "test@example.invalid", "test");
    expect(body.learningGoal).toBe(payload.learningGoal);
    const goal = body.learningGoal;
    const plan = firstStepPlan({ gradeLevel: body.gradeLevel, goalText: goal });
    expect(plan.curriculumHref).toBe(`${setup}&alan=${detail}`);
    expect(plan.targetLabel).toBe(title);
    expect(subjectKeysForAlan(detail).filter(key => key.startsWith("ayt-"))).toHaveLength(count);
    expect(plan.chips[0]?.label).toBe(first);
    for (const chip of plan.chips) {
      const params = new URL(chip.href, "https://example.invalid").searchParams;
      expect(params.get("ders")).toBe(`AYT ${chip.label}`);
      expect(params.get("istem")).toContain(`AYT ${chip.label}`);
    }
    expect(goal?.length).toBeLessThanOrEqual(120);
    expect(GOAL_OPTIONS.map(item => item.label)).toContain(goal);
    expect(WEB_GOAL_OPTIONS.map(item => item.label)).not.toContain(goal);
    expect(detectTargetExam(goal)).toBe("YKS");
    const track = examTrackForGoal(goal);
    expect(track).toBe("ayt");
    expect(officialSetupHrefForTrack(track, goal)).toBe(plan.curriculumHref);
    expect(officialSetupHrefForTrack("tyt", goal)).toBe(`${setup}&alan=tyt`);
    expect(officialSetupHrefForTrack("yks", goal)).toBe(setup);
  });

  it("mobilde seçilen TYT hem ilk derste hem sihirbazda hazır gelir", () => {
    const answers = { ...base, detail: "tyt" };
    const payload = firstRunSignupPayload(answers, { age: null, terms: read, kvkk: read });
    const { learningGoal } = signupPresetFrom(answers);
    expect(learningGoal).toBe("YKS · TYT");
    expect(firstRunEmailSignupBody(payload, "test@example.invalid", "test").learningGoal).toBe(learningGoal);
    expect(GOAL_OPTIONS.map(item => item.label)).toContain(learningGoal);
    expect(WEB_GOAL_OPTIONS.map(item => item.label)).not.toContain(learningGoal);
    expect(examTrackForGoal(learningGoal)).toBe("tyt");
    expect(detectTargetExam(learningGoal)).toBe("YKS");
    const plan = firstStepPlan({ goalText: learningGoal });
    expect(plan.targetLabel).toBe("TYT");
    expect(plan.curriculumHref).toBe(`${setup}&alan=tyt`);
    expect(officialSetupHrefForTrack(examTrackForGoal(learningGoal), learningGoal)).toBe(plan.curriculumHref);
  });

  it("eski YKS kaydı ve alanı bilinmeyen AYT için varsayılanlar korunur", () => {
    const learningGoal = "YKS hazırlık";
    expect(examTrackForGoal(learningGoal)).toBe("yks");
    expect(officialSetupHrefForTrack(examTrackForGoal(learningGoal), learningGoal)).toBe(setup);
    expect(WEB_GOAL_OPTIONS.map(item => item.label)).toContain(learningGoal);
    expect(firstStepPlan({ goalText: learningGoal }).curriculumHref).toBe(`${setup}&alan=tyt`);
    expect(officialSetupHrefForTrack("ayt", "YKS · AYT bilinmiyor")).toBe(setup);
    expect(officialSetupHrefForTrack("ayt")).toBe(setup);
  });
});
