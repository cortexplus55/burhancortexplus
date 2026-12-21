import { describe, expect, it } from "vitest";
import { preselectLevel, resolveLevelChoice } from "@/lib/platform/native-onboarding";
import { firstStepPlan } from "@/lib/student/first-step";
import { GOAL_OPTIONS, isGeneralLearning } from "@/lib/parity/signup";
import {
  DETAILS, EMPTY_ANSWERS, FIRST_RUN_SHORT_STEPS, GOALS, STEP, examDateOf, firstRunExamLeadDays, firstRunSteps,
  missingSignupField, nextBlocked, nextStep, parseAnswers, previousStep, profileLine, segmentFill, shortNextStep,
  shortSegmentFill, signupAsksGrade, signupPresetFrom, sourceOf, subjectsFor, withGoal, type FirstRunAnswers,
} from "@/lib/platform/first-run";
import { firstRunEmailSignupBody, firstRunSignupPayload } from "@/lib/platform/first-run-signup";

const exam: FirstRunAnswers = {
  ...EMPTY_ANSWERS, name: " Ece ", goal: "yks", detail: "tyt", grade: "12. sınıf", examDate: "ay",
  subjects: ["Fizik"], demoAnswer: "B", source: "hazir", minutes: 90, startHour: 21, character: "aras",
};
const general = withGoal(exam, "genel");

describe("mobil ilk açılış · sınavsız genel öğrenme", () => {
  it.each([true, false])("hedef ekranından doğrudan kayda geçer (kısa sürüm %s)", short => {
    const steps = firstRunSteps(short, general.goal);
    expect(steps).toEqual([STEP.welcome, STEP.name, STEP.goal]);
    for (const [index, step] of steps.entries()) {
      expect(nextStep(step, general.goal, short)).toBe(steps[index + 1] ?? null);
      expect(previousStep(step, general.goal)).toBe(steps[index - 1] ?? null);
      expect(nextBlocked(step, general)).toBe(false);
    }
    expect(nextBlocked(STEP.name, { ...general, name: "" })).toBe(true);
    expect(nextBlocked(STEP.goal, EMPTY_ANSWERS)).toBe(true);
    expect((short ? shortSegmentFill : segmentFill)(STEP.goal, general.goal)).toMatchObject({
      name: "Hedef", fills: [100, 100, 100],
    });
    expect(shortNextStep(STEP.goal, general.goal)).toBeNull();
  });

  it("sınav hedeflerinde mevcut beş ve on iki adımı, sınıf sorusunu ve gezinmeyi korur", () => {
    for (const goal of ["okul", "yks", "uni", "akad"] as const) {
      expect(firstRunSteps(true, goal)).toEqual(FIRST_RUN_SHORT_STEPS);
      expect(firstRunSteps(false, goal)).toEqual(Object.values(STEP));
      expect(nextStep(STEP.goal, goal, true)).toBe(STEP.detail);
      expect(nextStep(STEP.focus, goal, true)).toBeNull();
      expect(nextStep(STEP.focus, goal, false)).toBe(STEP.demo);
      expect(previousStep(STEP.focus, goal)).toBe(STEP.detail);
    }
    expect(missingSignupField({ ...exam, grade: "" })).toBe("grade");
    expect(firstRunExamLeadDays(exam)).toBe(21);
    expect(signupPresetFrom(exam)).toMatchObject({ gradeLevel: "12. sınıf", learningGoal: "YKS · TYT" });
  });

  it.each([
    ["yds", "İngilizce", "Genel Yetenek"],
    ["dgs", "Sayısal", "Klinik Bilimler"],
    ["dus", "Klinik Bilimler", "İngilizce"],
    ["tus", "Anatomi", "Eğitim Bilimleri"],
  ])("odak listesinde yalnızca %s dersleri vardır", (detail, expected, foreign) => {
    const names = subjectsFor("akad", detail).map(item => item.title);
    expect(names).toContain(expected);
    expect(names).not.toContain(foreign);
  });

  it("DUS, DGS ve YDS kendi kurulumuna, genel öğrenme öğretmene gider", () => {
    const free = signupPresetFrom(general);
    expect(isGeneralLearning(free.gradeLevel, free.learningGoal)).toBe(true);
    expect(firstStepPlan({ gradeLevel: free.gradeLevel, goalText: free.learningGoal }).curriculumHref).toBe("/ogretmen?gonder=yaz");
    for (const detail of ["dus", "dgs", "yds"]) {
      const preset = signupPresetFrom({ ...EMPTY_ANSWERS, goal: "akad", detail });
      expect(preset.learningGoal).toBe(`${detail.toUpperCase()} hazırlık`);
      expect(GOAL_OPTIONS.map(goal => goal.label)).toContain(preset.learningGoal);
      expect(preselectLevel(preset.gradeLevel, preset.learningGoal)).toEqual({ groupId: "uzmanlik", choiceId: detail });
      expect(resolveLevelChoice("uzmanlik", detail)?.learningGoal).toBe(preset.learningGoal);
      const plan = firstStepPlan({ gradeLevel: preset.gradeLevel, goalText: preset.learningGoal });
      expect(plan.curriculumHref).toBe(`/deneme-sinavlari/resmi/kurulum?sinav=${detail}`);
      expect(plan.targetLabel).toBe(detail.toUpperCase());
      expect(plan.chips.length).toBeGreaterThan(0);
      expect(preset.gradeLevel).toBe("Mezun");
      expect(isGeneralLearning(preset.gradeLevel, preset.learningGoal)).toBe(false);
    }
  });

  it("hedef değiştirilirken eski tarih, ders, öğretmen ve iş aktarılmaz", () => {
    expect(GOALS.find(goal => goal.id === "genel")?.title).toBe("Bir konu öğrenmek istiyorum");
    expect(DETAILS.genel).toEqual([]);
    expect(subjectsFor("genel")).toEqual([]);
    expect(profileLine(general)).toBe("Genel öğrenme");
    expect(general).toEqual({ ...EMPTY_ANSWERS, name: exam.name, goal: "genel" });
    const stale = { ...exam, goal: "genel" as const };
    expect(parseAnswers(JSON.stringify(stale))).toEqual(general);
    expect(examDateOf(stale)).toBeNull();
    expect(firstRunExamLeadDays(stale)).toBeNull();
    expect(sourceOf(stale)).toBeNull();
    expect(signupPresetFrom(stale)).toEqual(signupPresetFrom(general));
    const back = withGoal(general, "yks");
    expect(nextBlocked(STEP.detail, back)).toBe(true);
    expect(nextBlocked(STEP.focus, back)).toBe(true);
    expect(missingSignupField(back)).toBe("grade");
  });

  it("e-posta ve sosyal kayıtta hayalî sınıf veya sınav göndermez, onayları atlamaz", () => {
    expect(missingSignupField(general)).toBeNull();
    expect(signupAsksGrade(general)).toBe(false);
    const unread = { checked: false, evidence: null };
    const payload = firstRunSignupPayload(general, { age: null, kvkk: unread, terms: unread });
    const email = firstRunEmailSignupBody(payload, "ece@example.invalid", "test");
    for (const body of [payload, email]) {
      expect(body).toMatchObject({ fullName: "Ece", learningGoal: "Diğer / konu pekiştirme" });
      expect(GOAL_OPTIONS.map(option => option.label)).toContain(body.learningGoal);
      const wire = JSON.parse(JSON.stringify(body));
      for (const field of ["examDate", "gradeLevel", "focusSubject"]) expect(wire).not.toHaveProperty(field);
      for (const key of ["ageConfirmed", "kvkkAccepted", "termsAccepted"]) expect(wire[key]).not.toBe(true);
    }
  });
});
