import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

import {
  TEACHER_SYSTEM,
  TOPIC_TEACHER_SYSTEM,
  VERIFY_SYSTEM,
  coverageCompletionUserPrompt,
  fixPartUserPrompt,
  lessonLevelStructureIssues,
  rewritePartUserPrompt,
  teacherSystem,
  teacherUserPrompt,
  verifyPartUserPrompt,
  verifyUserPrompt,
  type TeacherLessonInput,
} from "@/lib/learning/teacher-lesson";
import { SOURCE_NUMBER_PRIORITY } from "@/lib/learning/teaching-rubric";
import { parseLearningPreferences } from "@/lib/learning/exam-prep-ui-path";
import { decideNext, type DecideInput, type DecideNode, type DecideState } from "@/lib/learning/decide-next";
import {
  EXPRESS_COPY,
  EXPRESS_HOURS,
  EXPRESS_MODE_FLAG,
  expressBadge,
  expressCoveredUnits,
  expressLessonLine,
  expressNextStep,
  expressNodeTitle,
  expressVerifyLine,
  expressWindow,
  isExpressNodeMeta,
  parseExpressPreference,
  readExpressMeta,
  type ExpressNodeRef,
} from "@/lib/learning/express-mode";
import { expressInsertPlace } from "@/lib/learning/express-path";
import type { LessonV3 } from "@/lib/learning/lesson-v3";
import { DOCUMENT_INPUT, LEARNING_PREFERENCES, LESSON, PARTS, TOPIC_INPUT, UNIT_INPUT } from "./helpers/express-prompt-fixtures";

/*
  K5 Ekspres mod (18 Aralık 2026, bayrak `express_mode`, kapalı). Son 24 saatte hazırlık sayfasında
  kart; her konu için yaklaşık 5 dakikalık kısa ders, A6 durumuna göre en zayıf konulardan soru seti, en sonda Sınav
  Sabahı Kağıdı; sırayı A7 `decideNext` belirler. Bayrak kapalıyken istemler BAYT BAYT aynı: aşağıdaki özetler
  değişiklikten ÖNCEKİ koddan (aynı girdilerle, `helpers/express-prompt-fixtures.ts`) alındı.
*/

const sha = (text: string) => createHash("sha256").update(text).digest("hex");

/** Değişiklikten önceki kodun çıktısı (origin/main 46ddec47). Girdiler değişirse yeniden alınır. */
const BEFORE_HASHES: Record<string, string> = {
  "teacher:document": "0149d3710770bd391fe15b78efe757d448f3ccc5d96cce507a491e3a4061079a",
  "verify:document": "aafec27c364aabb88620046ffb33b550fda24e864bfac4a15f0e2a3054a2e468",
  "verifyPart:document:0": "1d76d62ac2ca30501e28238f7019de4b1f744ce035e2b5d8f9c8d789bf5dc19b",
  "fixPart:document:0": "4e0a497b1f5743ae1dc5f4b5d364a56b70969eb3c6a514303d82e72de361b63b",
  "rewritePart:document:0": "146aadfdd03f662a40a6480794cefb046a654aeedcab28072200bfa3185f10a8",
  "verifyPart:document:1": "657aa0f46d5672ae57da725da3f5fdcff72d40a9b7b7478443e78cb33612728d",
  "fixPart:document:1": "fd078ce1a29bdad657f593261868cece750fad80c8b67c7e15ff0aeb89eef914",
  "rewritePart:document:1": "f3c1d3bda37faec092d0d215246c1c0b183de7f3efc8eadfe46254493272775f",
  "coverage:document": "2cdf1cc8b127ba56246d5e04519f85377bf9b508d5e9ba38c1597c48ae7801a3",
  "teacher:unit": "4614a7273d11891adc3d9119eb3cb0c563061698d61ce5ea6381d91d85f1e59e",
  "verify:unit": "aafec27c364aabb88620046ffb33b550fda24e864bfac4a15f0e2a3054a2e468",
  "verifyPart:unit:0": "c3bf4a8077ff42a39fad1a6342e6763fcc4f017a3951d5c654129f9d73086d37",
  "fixPart:unit:0": "0aa7099bb61180adcc34c3e1765a9363729b4baa2c7cac41fe5b2c1e47c887bb",
  "rewritePart:unit:0": "fd4796d4dc98120bff59ee2312b5b0fdff9f163bcc942fa5ee9bf1542a39649a",
  "verifyPart:unit:1": "0d71d583e76c8e13f52fb19c20c1c915c0e50df7b49a941d4db4754f72eeb1b2",
  "fixPart:unit:1": "0d41d7c70db1556f8ff849453ab30b1e5a521702d5619fe1550f2106e5f0e13d",
  "rewritePart:unit:1": "f5366767ff9fddd9b6affd6b2557473224282c9f62e4ee05c8dda5cbdd8248f1",
  "coverage:unit": "ca7abafcc8c1be673bfb94e5d8e2d30c486d0a184e15e881510492d01c41ab78",
  "teacher:topic": "464b58b970d18a886ca3ac0dda74c02682464dadcc18f9059a64f9ff034a4019",
  "verify:topic": "259dce7e19ce75501c0801aa646dd6b6389117f0604116ffda8fbf9011249271",
  "verifyPart:topic:0": "541ceba67cb1fce6a319580a4a505e1ca9ee52290be9b7573a3a42600514bd40",
  "fixPart:topic:0": "b3e3b1a27851610841ecb6c49a7f0d9a0e1ea77d29a9d6297430a73e7c810966",
  "rewritePart:topic:0": "bf4633a8f7ac336c98daa987b5baf2f57d5fbf039ca5c5abb0ed85ec5dff04a1",
  "verifyPart:topic:1": "f1f7ca47f4b40e78ce7224d3e80417c3b5c5a77992713d764ad1019c2118afb3",
  "fixPart:topic:1": "a561cba60e55d2e2caddcf2b947979f1f62f7ebe06b09998401f870d302a0034",
  "rewritePart:topic:1": "7b57c297b091b2400adbe55912b3b446b2b4a2ac2b2c572d995175ad62ef6afe",
  "coverage:topic": "0f09a5a6d44ae9668a71c1f32e81898c4502afa69a6031270bd2da9b2fbc3603",
};

/** Değişiklikten önceki `parseLearningPreferences` çıktısının anahtarları ve JSON'u (aynı girdiler). */
const BEFORE_PREF_KEYS: string[][] = [
  [],
  ["style", "pace", "notes", "modality", "modalities", "language", "examTrack"],
  ["style", "pace", "notes", "modality", "modalities", "language", "examTrack"],
  ["style", "pace", "notes", "modality", "modalities", "language", "examTrack", "examTime", "examPlace", "examResult", "examResultSnoozedUntil", "examFeedbackAt"],
  ["style", "pace", "notes", "modality", "modalities", "language", "examTrack"],
];
const BEFORE_PREF_JSON = [
  "{}",
  '{"modalities":[]}',
  '{"style":"examples","pace":"fast","notes":"Örnekle anlat","modality":"practice","modalities":["practice"],"language":"tr","examTrack":"tyt"}',
  '{"modalities":["reading","listening"],"examTime":"10:00","examPlace":"Ankara","examResult":{"score":80,"at":"2026-12-01T10:00:00.000Z","baselinePct":40,"baselineSource":"level"},"examResultSnoozedUntil":"2026-12-05","examFeedbackAt":"2026-12-02T10:00:00.000Z"}',
  '{"modalities":[]}',
];

const ISSUES = [{ where: "screens[1]", severity: "high" as const, problem: "Sayı yanlış.", fix: "3 Na+" }];
const GAPS = { headings: ["Osmoz"], facts: ["Osmotik basınç = 2 × derişim"], formulas: [] };

function prompts(input: TeacherLessonInput, name: string): Record<string, string> {
  const out: Record<string, string> = {
    [`teacher:${name}`]: teacherUserPrompt(input),
    [`verify:${name}`]: verifyUserPrompt(LESSON, input),
    [`coverage:${name}`]: coverageCompletionUserPrompt(LESSON, input, GAPS),
  };
  PARTS.forEach((part, i) => {
    out[`verifyPart:${name}:${i}`] = verifyPartUserPrompt(LESSON, part, input);
    out[`fixPart:${name}:${i}`] = fixPartUserPrompt(LESSON, part, ISSUES, input);
    out[`rewritePart:${name}:${i}`] = rewritePartUserPrompt(LESSON, part, ISSUES, input);
  });
  return out;
}

const INPUTS: [string, TeacherLessonInput][] = [
  ["document", DOCUMENT_INPUT],
  ["unit", UNIT_INPUT],
  ["topic", TOPIC_INPUT],
];

describe("bayrak kapalıyken istemler bayt bayt aynı (değişiklikten önceki çıktıyla)", () => {
  it.each(INPUTS)("%s: express alanı yokken ve false iken bütün istemler önceki özetle aynı", (name, input) => {
    for (const variant of [input, { ...input, express: false }, { ...input, express: undefined }]) {
      const out = prompts(variant, name);
      for (const [key, text] of Object.entries(out)) expect(sha(text), key).toBe(BEFORE_HASHES[key]);
    }
  });

  it("satırlar kapalıyken boş: istem dizisinde süzülür, şablona hiçbir şey eklenmez", () => {
    expect(expressLessonLine()).toBe("");
    expect(expressLessonLine(false)).toBe("");
    expect(expressVerifyLine()).toBe("");
    expect(expressVerifyLine(false)).toBe("");
  });

  it("parseLearningPreferences: ekspres alanı yokken çıktı önceki nesneyle aynı (anahtarlar ve değerler)", () => {
    LEARNING_PREFERENCES.forEach((raw, index) => {
      const view = parseLearningPreferences(raw);
      expect(Object.keys(view), String(index)).toEqual(BEFORE_PREF_KEYS[index]);
      expect(JSON.stringify(view), String(index)).toBe(BEFORE_PREF_JSON[index]);
    });
  });

  it("sistem istemleri ekspresten bağımsız: hocanın kuralı yazarda ve denetçide aynen", () => {
    expect(TEACHER_SYSTEM).toContain(SOURCE_NUMBER_PRIORITY);
    expect(VERIFY_SYSTEM).toContain(SOURCE_NUMBER_PRIORITY);
    expect(teacherSystem("document")).toBe(TEACHER_SYSTEM);
    expect(teacherSystem("topic")).toBe(TOPIC_TEACHER_SYSTEM);
    // Ekspres modülü sistem istemine dokunmaz (yalnız kullanıcı istemine satır).
    const source = readFileSync("src/lib/learning/teacher-lesson.ts", "utf8");
    expect(source).not.toMatch(/TEACHER_SYSTEM\s*=[^;]*express/i);
    expect(source).not.toMatch(/VERIFY_SYSTEM\s*=[^;]*express/i);
  });
});

describe("bayrak açıkken kısa ders istemi", () => {
  it.each(INPUTS)("%s: yazar istemi = önceki istem + ekspres satırı (başka değişiklik yok)", (_name, input) => {
    const before = teacherUserPrompt(input);
    const after = teacherUserPrompt({ ...input, express: true });
    expect(after).not.toBe(before);
    expect(after).toContain(expressLessonLine(true));
    expect(after.replace(`\n\n${expressLessonLine(true)}`, "")).toBe(before);
    // Satır kaynak bloğundan hemen önce (son talimat): ardından yalnız kaynak gelir.
    const tail = after.slice(after.indexOf(expressLessonLine(true)) + expressLessonLine(true).length);
    expect(tail.startsWith("\n\n")).toBe(true);
    expect(before.endsWith(tail.slice(2))).toBe(true);
    expect(after.indexOf(expressLessonLine(true))).toBeGreaterThan(after.indexOf("SIRADAKİ KONULAR"));
  });

  // Canlı ders hattında bu istem çağrılmıyor (26 Ekim "tek geçiş"; ikinci aşama lesson-sanity, aşağıdaki "ders hattı"
  // testi asıl kanıt). Bu test yalnız istem yeniden devreye girerse satırın orada olduğunu ve kapalıyken iz bırakmadığını
  // tutar.
  it.each(INPUTS)("%s: (çağrılmayan) denetçi istemi = önceki istem + ekspres denetim satırı; kapalıyken aynı", (_name, input) => {
    const before = verifyUserPrompt(LESSON, input);
    const after = verifyUserPrompt(LESSON, { ...input, express: true });
    expect(after).toBe(`${before}\n\n${expressVerifyLine(true)}`);
    const part = verifyPartUserPrompt(LESSON, PARTS[1]!, { ...input, express: true });
    expect(part).toContain(expressVerifyLine(true));
    expect(part.replace(`\n\n${expressVerifyLine(true)}`, "")).toBe(verifyPartUserPrompt(LESSON, PARTS[1]!, input));
  });

  it("denetçi istemi canlı ders hattında çağrılmıyor (yorum ve iddia buna göre)", () => {
    const run = readFileSync("src/lib/learning/teacher-lesson-run.ts", "utf8");
    expect(run).not.toMatch(/verifyUserPrompt|verifyPartUserPrompt/);
    const mode = readFileSync("src/lib/learning/express-mode.ts", "utf8");
    expect(mode).toContain("yalnız denetçi istemi yeniden devreye girerse okunur");
  });

  it("kısa ders satırı: en çok 2 kavram, 3-4 ekran; dört parça zorunlu; hocanın kuralı aynen; denetim zayıflamaz", () => {
    const line = expressLessonLine(true);
    expect(line).toContain("en çok 2 kavram");
    expect(line).toContain("3-4");
    expect(line).toContain("kaynak kuralı ve sayı önceliği aynen geçerli");
    expect(line).toContain("her ekran bir soruyla biter");
    // fourPartGaps'in aradığı dört parça satırda da var (onarım turu kısa dersi uzatmasın diye).
    for (const part of ["(text)", "(formula", "(example)", "(check)"]) expect(line).toContain(part);
    expect(line).not.toContain("bir çözümlü örneği seç");
    const verify = expressVerifyLine(true);
    expect(verify).toContain("kaynak kuralı, sayı önceliği, cevap anahtarı");
    // Doğruluk maddeleri gevşetilmez: satır yalnız kapsam eksikliğini serbest bırakır.
    expect(verify).not.toMatch(/'low'|düşük önem|sorun sayma/);
  });

  it("yapı ölçüsü: ekspres derste tavan 4 ekran ve 2 kavram; kapalıyken bugünkü tavan", () => {
    const screens = Array.from({ length: 6 }, (_, i) => ({
      heading: `Ekran ${i + 1}`,
      concept: `Kavram ${Math.floor(i / 2) + 1}`,
      blocks: [{ type: "text", text: `Kısa anlatım ${i + 1}.` }],
    }));
    const lesson = { format: 3, title: "Hücre", screens, summary: ["a", "b", "c"] } as unknown as LessonV3;
    const off = lessonLevelStructureIssues(lesson, { runningHeaders: [], mode: "topic", topicLabel: "Hücre" });
    const on = lessonLevelStructureIssues(lesson, { runningHeaders: [], mode: "topic", topicLabel: "Hücre", express: true });
    expect(off.some((issue) => issue.problem.startsWith("En fazla"))).toBe(false);
    expect(on.some((issue) => issue.problem === "En fazla 4 ekran; kavramı daha az ekrana sığdır.")).toBe(true);
    expect(on.some((issue) => issue.problem.startsWith("En fazla 2 kavram"))).toBe(true);
  });
});

describe("pencere, tercih ve metin", () => {
  it("K034 · İstanbul saatiyle 25 saat kala kapalı, 24 ve 23 saat kala açık, sınav başlayınca kapalı", () => {
    expect(EXPRESS_HOURS).toBe(24);
    expect(EXPRESS_MODE_FLAG).toBe("express_mode");
    const check = (iso: string) => expressWindow("2027-01-01", new Date(iso), { examTime: "10:30" });
    expect(check("2026-12-31T06:30:00Z")).toBeNull();
    expect(check("2026-12-31T07:29:59.999Z")).toBeNull();
    expect(check("2026-12-31T07:30:00Z")).toEqual({ days: 1, examDay: false });
    expect(check("2026-12-31T08:30:00Z")).toEqual({ days: 1, examDay: false });
    expect(check("2026-12-31T21:00:00Z")).toEqual({ days: 0, examDay: true });
    expect(check("2027-01-01T07:29:59.999Z")).toEqual({ days: 0, examDay: true });
    expect(check("2027-01-01T07:30:00Z")).toBeNull();
    expect(check("2027-01-01T07:30:01Z")).toBeNull();
  });

  it("sınav saati girilmemişse yalnız bugün ve yarın, geçersiz tarih kapalı", () => {
    const now = new Date("2026-12-17T21:00:00Z");
    expect(expressWindow("2026-12-20", now)).toBeNull();
    expect(expressWindow("2026-12-19", now)).toEqual({ days: 1, examDay: false });
    expect(expressWindow("2026-12-18", now)).toEqual({ days: 0, examDay: true });
    expect(expressWindow("2026-12-17", now)).toBeNull();
    expect(expressWindow(null, now)).toBeNull();
    expect(expressWindow("yarın", now)).toBeNull();
    expect(expressWindow("2027-02-29", new Date("2027-02-28T18:00:00Z"))).toBeNull();
    expect(expressWindow("2026-12-19", new Date("bad"))).toBeNull();
  });

  it("tercih: yalnız { on: true, at } tanınır", () => {
    expect(parseExpressPreference({ on: true, at: "2026-12-18T08:00:00.000Z" })).toEqual({ on: true, at: "2026-12-18T08:00:00.000Z" });
    expect(parseExpressPreference({ on: false, at: "2026-12-18T08:00:00.000Z" })).toBeNull();
    expect(parseExpressPreference({ on: true })).toBeNull();
    expect(parseExpressPreference("on")).toBeNull();
    const view = parseLearningPreferences({ style: "mixed", expressMode: { on: true, at: "2026-12-18T08:00:00.000Z" } });
    expect(view.expressMode).toEqual({ on: true, at: "2026-12-18T08:00:00.000Z" });
    expect(parseLearningPreferences({ expressMode: { on: "evet" } })).not.toHaveProperty("expressMode");
  });

  it("düğüm işareti: session_meta.express ve expressUnitId", () => {
    expect(readExpressMeta({ express: true, expressUnitId: "u1" })).toEqual({ express: true, unitId: "u1" });
    expect(readExpressMeta({ express: "true" })).toEqual({ express: false, unitId: null });
    expect(readExpressMeta(null)).toEqual({ express: false, unitId: null });
    expect(isExpressNodeMeta({ express: true })).toBe(true);
    expect(isExpressNodeMeta({ topicTitle: "Hücre" })).toBe(false);
  });

  it("metinler kısa ve sade: yapay zekâ yok, tutulamayan söz yok", () => {
    const texts = [...Object.values(EXPRESS_COPY), expressLessonLine(true), expressVerifyLine(true)];
    for (const text of texts) {
      expect(text).not.toMatch(/\bAI\b|yapay zek|kesin(likle)? geç|garanti/i);
    }
    expect(EXPRESS_COPY.note).toContain("Sınav Sabahı Kağıdı");
    expect(EXPRESS_COPY.note).toContain("normal kredisiyle");
    // A6 puanı olsa da olmasa da doğru kalan söz: hazır olan konu tura girmez; "en zayıf" ve "son durum" puan yokken
    // tutulamazdı (puan yoksa sırayı plan belirler).
    for (const text of [EXPRESS_COPY.note, EXPRESS_COPY.activeNote]) {
      expect(text).toContain("hazır olmadığın konular");
      expect(text).not.toMatch(/en zayıf|son durum|her konu için/i);
    }
    expect(expressBadge({ days: 1, examDay: false })).toBe("Sınav yarın");
    expect(expressBadge({ days: 0, examDay: true })).toBe("Sınav bugün");
    expect(expressNodeTitle("lesson", " Hücre Zarı ")).toBe("Ekspres ders · Hücre Zarı");
    expect(expressNodeTitle("quiz", "Hücre Zarı")).toBe("Ekspres test · Hücre Zarı");
  });
});

/* ───────────── Sıra: A7 decideNext + ekspres adım ───────────── */

const node = (id: string, kind: string, sortOrder: number, topicId: string | null, status = "locked"): DecideNode => ({
  id,
  kind,
  title: `${kind} ${id}`,
  status,
  sortOrder,
  topicId,
});

const state = (score: number): DecideState => ({
  score,
  status: score >= 75 ? "ready" : score > 0 ? "studying" : "not_started",
  openWeakSpotCount: 0,
  firstWeakSpot: null,
});

function facts(extra: Partial<DecideInput> = {}): Omit<DecideInput, "lastTestUnitId"> {
  return {
    today: "2026-12-18",
    examDate: "2026-12-20",
    paidPlan: true,
    nodes: [node("n1", "lesson", 1, "u1", "done"), node("n2", "quiz", 2, "u2", "ready"), node("n3", "written_exam", 9, null)],
    units: [
      { id: "u1", label: "Hücre", sortOrder: 1, prerequisiteIds: [] },
      { id: "u2", label: "Bölünme", sortOrder: 2, prerequisiteIds: [] },
      { id: "u3", label: "Kalıtım", sortOrder: 3, prerequisiteIds: [] },
    ],
    states: new Map([
      ["u1", state(60)],
      ["u2", state(20)],
      ["u3", state(90)],
    ]),
    reviewsDue: 0,
    ...extra,
  };
}

/** Uçtaki çağrının aynısı: biten üniteler karara verilmez, yazılı deneme ve son test önerilmez. */
function nextStep(base: Omit<DecideInput, "lastTestUnitId">, refs: ExpressNodeRef[]) {
  const covered = expressCoveredUnits(refs);
  const decision = decideNext({ ...base, units: base.units.filter((unit) => !covered.has(unit.id)), paidPlan: false, lastTestUnitId: null });
  return expressNextStep({ decision, nodes: refs });
}

const exp = (id: string, kind: string, unitId: string, status: string, sortOrder = 50): ExpressNodeRef => ({
  id,
  kind,
  status,
  sortOrder,
  express: true,
  unitId,
});

describe("ekspres sıra (decideNext belirler)", () => {
  it("en zayıf hazır olmayan ünite: önce kısa ders, sonra soru seti; sonra sıradaki ünite; en sonda kâğıt", () => {
    const base = facts();
    const refs: ExpressNodeRef[] = [];
    // u2 (%20) en zayıf; u3 hazır (%90): hiç gelmez.
    expect(nextStep(base, refs)).toEqual({ kind: "lesson", unitId: "u2", reuseNodeId: null });
    refs.push(exp("e1", "lesson", "u2", "ready"));
    // Açık ekspres ders yeniden kullanılır (yenisi eklenmez).
    expect(nextStep(base, refs)).toEqual({ kind: "lesson", unitId: "u2", reuseNodeId: "e1" });
    refs[0] = { ...refs[0]!, status: "done" };
    expect(nextStep(base, refs)).toEqual({ kind: "quiz", unitId: "u2", reuseNodeId: null });
    refs.push(exp("e2", "quiz", "u2", "done"));
    expect(nextStep(base, refs)).toEqual({ kind: "lesson", unitId: "u1", reuseNodeId: null });
    refs.push(exp("e3", "lesson", "u1", "skipped"), exp("e4", "quiz", "u1", "done"));
    expect(nextStep(base, refs)).toEqual({ kind: "cram" });
  });

  it("A6 puanı yokken (bayrak kapalı) üniteler yol sırasıyla gelir; ücretli planda da yazılı deneme önerilmez", () => {
    const base = facts({ states: new Map() });
    expect(nextStep(base, [])).toEqual({ kind: "lesson", unitId: "u1", reuseNodeId: null });
    const done = [exp("a", "lesson", "u1", "done"), exp("b", "quiz", "u1", "done")];
    expect(nextStep(base, done)).toMatchObject({ kind: "lesson", unitId: "u2" });
  });

  it("ünite yoksa ya da hepsi hazırsa kâğıt; karar başka kural dediyse kâğıt", () => {
    expect(nextStep(facts({ units: [] }), [])).toEqual({ kind: "cram" });
    expect(nextStep(facts({ states: new Map([["u1", state(80)], ["u2", state(90)], ["u3", state(95)]]) }), [])).toEqual({ kind: "cram" });
    expect(expressNextStep({ decision: { rule: "plan", topicId: "u1" }, nodes: [] })).toEqual({ kind: "cram" });
    expect(expressNextStep({ decision: { rule: "exam_close", topicId: null }, nodes: [] })).toEqual({ kind: "cram" });
  });

  it("işaretsiz yol düğümleri (expressUnitId yok) ve gizli düğüm ekspres sayılmaz", () => {
    // Uçta `unitId` yalnız `session_meta.expressUnitId`'den okunur; planın düğümlerinde yoktur.
    const refs: ExpressNodeRef[] = [
      { id: "p1", kind: "lesson", status: "done", sortOrder: 1, express: false, unitId: null },
      { id: "p2", kind: "quiz", status: "done", sortOrder: 2, express: false, unitId: null },
      { ...exp("h", "lesson", "u2", "hidden") },
    ];
    expect(expressCoveredUnits(refs).size).toBe(0);
    expect(nextStep(facts(), refs)).toEqual({ kind: "lesson", unitId: "u2", reuseNodeId: null });
  });

  it("tura alınan plan testi (express yok, expressUnitId var) geçilince ünite biter; açıkken yeniden kullanılır", () => {
    const lessonDone = exp("e1", "lesson", "u2", "done");
    const adoptedOpen: ExpressNodeRef = { id: "n2", kind: "quiz", status: "ready", sortOrder: 2, express: false, unitId: "u2" };
    expect(nextStep(facts(), [lessonDone, adoptedOpen])).toEqual({ kind: "quiz", unitId: "u2", reuseNodeId: "n2" });
    const adoptedDone = { ...adoptedOpen, status: "done" };
    expect([...expressCoveredUnits([lessonDone, adoptedDone])]).toEqual(["u2"]);
    // Plan testinin tura alınması ders sayılmaz: ünitenin ekspres dersi yine istenir.
    expect(nextStep(facts(), [adoptedDone].map((n) => ({ ...n, status: "ready" })))).toMatchObject({ kind: "lesson", unitId: "u2" });
  });
});

/* ───────────── Planın kendi testi etkin adımsa yenisi eklenmez (bulgu 2) ───────────── */

describe("soru setinde planın konu testi kullanılır", () => {
  const quizNode = (id: string, status: string, sortOrder: number, express = false, unitId: string | null = null): ExpressNodeRef => ({
    id,
    kind: "quiz",
    status,
    sortOrder,
    express,
    unitId,
  });
  const decision = (nodeId: string | null) => ({ rule: "exam_close" as const, topicId: "u2", nodeId });

  it("decideNext'in önerdiği ünite testi etkin adımsa: yeni düğüm yok, o tura alınır (adopt)", () => {
    const nodes = [exp("e1", "lesson", "u2", "done", 1), quizNode("n2", "ready", 2), quizNode("n3", "locked", 3)];
    expect(expressNextStep({ decision: decision("n2"), nodes })).toEqual({ kind: "quiz", unitId: "u2", reuseNodeId: "n2", adopt: true });
  });

  it("önerilen test etkin adım değilse, geçilmişse ya da test değilse yeni ekspres test eklenir", () => {
    const blocked = [exp("e1", "lesson", "u2", "done", 1), quizNode("n1", "ready", 2), quizNode("n2", "locked", 3)];
    expect(expressNextStep({ decision: decision("n2"), nodes: blocked })).toEqual({ kind: "quiz", unitId: "u2", reuseNodeId: null });
    const passed = [exp("e1", "lesson", "u2", "done", 1), quizNode("n2", "done", 2)];
    expect(expressNextStep({ decision: decision("n2"), nodes: passed })).toEqual({ kind: "quiz", unitId: "u2", reuseNodeId: null });
    const focused: ExpressNodeRef[] = [exp("e1", "lesson", "u2", "done", 1), { ...quizNode("f2", "ready", 2), kind: "focused" }];
    expect(expressNextStep({ decision: decision("f2"), nodes: focused })).toEqual({ kind: "quiz", unitId: "u2", reuseNodeId: null });
    expect(expressNextStep({ decision: decision(null), nodes: [exp("e1", "lesson", "u2", "done", 1)] })).toEqual({
      kind: "quiz",
      unitId: "u2",
      reuseNodeId: null,
    });
  });

  it("ünitenin açık ekspres testi önce gelir (adopt yok)", () => {
    const nodes = [exp("e1", "lesson", "u2", "done", 1), exp("e2", "quiz", "u2", "ready", 2), quizNode("n2", "locked", 3)];
    expect(expressNextStep({ decision: decision("n2"), nodes })).toEqual({ kind: "quiz", unitId: "u2", reuseNodeId: "e2" });
  });
});

/* ───────────── Ekleme yeri: bölüm bölünmez (bulgu 1) ───────────── */

describe("ekleme yeri etkin adımın bölümünün başı", () => {
  type PathNode = { id: string; kind: string; status: string; sortOrder: number; dayIndex: number; sessionMeta?: Record<string, unknown> | null };
  const pn = (id: string, kind: string, sortOrder: number, status: string, topic: string | null, dayIndex = 1): PathNode => ({
    id,
    kind,
    status,
    sortOrder,
    dayIndex,
    sessionMeta: topic ? { topicTitle: topic } : {},
  });

  it("konu bloğunun ortasında etkin adım: bloğun başına (önceki adımdan sonra); yeni düğüm yine ilk geçilmemiş adım", () => {
    const path = [
      pn("a", "lesson", 1, "done", "Hücre"),
      pn("w1", "lesson", 2, "done", "Bölünme", 2),
      pn("w2", "quiz", 3, "ready", "Bölünme", 2),
      pn("w3", "true_false", 4, "locked", "Bölünme", 3),
      pn("u1", "lesson", 5, "locked", "Kalıtım", 4),
    ];
    // Bölünme bloğu w1'de başlar: önceki düğüm a (sıra 1) → yeni düğüm 2'ye girer, w1 ve sonrası kayar.
    expect(expressInsertPlace(path)).toEqual({ afterSort: 1, dayIndex: 2 });
  });

  it("yol baştan etkin bloksa: ilk düğümün önüne (sıra 0 da korunur)", () => {
    const path = [pn("w1", "lesson", 0, "done", "Bölünme"), pn("w2", "quiz", 1, "ready", "Bölünme", 2)];
    expect(expressInsertPlace(path)).toEqual({ afterSort: -1, dayIndex: 2 });
  });

  it("etkin adım sınav finalindeyse: finalin başına (bitmiş final adımları son bölümde kalır)", () => {
    const path = [
      pn("a", "lesson", 1, "done", "Hücre"),
      pn("b", "quiz", 2, "done", "Hücre"),
      pn("f1", "flashcards", 3, "done", null, 5),
      pn("f2", "final_check", 4, "ready", null, 6),
      pn("f3", "readiness", 5, "locked", null, 6),
    ];
    expect(expressInsertPlace(path)).toEqual({ afterSort: 2, dayIndex: 6 });
  });

  it("art arda ekspres düğümler birleşir: yeni düğüm önceki ekspres düğümün hemen arkasına", () => {
    const path = [
      { ...pn("e1", "lesson", 1, "done", "Hücre"), sessionMeta: { topicTitle: "Hücre", express: true, expressUnitId: "t1" } },
      pn("w1", "lesson", 2, "done", "Bölünme"),
      pn("w2", "quiz", 3, "ready", "Bölünme", 2),
    ];
    expect(expressInsertPlace(path)).toEqual({ afterSort: 1, dayIndex: 2 });
  });

  it("yol bittiyse sona; boş yolda 0", () => {
    const path = [pn("a", "lesson", 1, "done", "Hücre"), pn("b", "quiz", 6, "skipped", "Hücre", 4)];
    expect(expressInsertPlace(path)).toEqual({ afterSort: 6, dayIndex: 4 });
    expect(expressInsertPlace([])).toEqual({ afterSort: 0, dayIndex: null });
  });
});

/* ───────────── Ders hattı: kısa derste kapsam tamamlaması yok ───────────── */

describe("ders hattı (yazar + hafif doğrulayıcı aynen)", () => {
  // Kaynakta derste işlenmeyen kilit terim var (DNA): kapalıyken kapsam tamamlaması koşar, ekspreste koşmaz.
  const source =
    "Hücre zarı seçici geçirgendir. Aktif taşımada enerji harcanır; enerjiyi ATP (Adenozin Tri Fosfat) sağlar. " +
    "Kalıtım bilgisini DNA (Deoksiribo Nükleik Asit) taşır.";
  const lesson = {
    title: "Hücre zarı",
    screens: [
      {
        heading: "Hücre zarı",
        concept: "Hücre zarı",
        // Dört parça tam (tanım, kural, çözümlü örnek, soru): ikinci çağrı "EKSİK PARÇALAR" olamaz, kapalıyken
        // kapsam tamamlamasının çağrıldığı görülür (ikinci çağrı gizlenmesin).
        blocks: [
          { type: "text", text: "**Hücre zarı** seçici geçirgendir." },
          { type: "formula", formula: { title: "Aktif taşıma", expression: "Aktif taşıma = ATP harcanır" } },
          {
            type: "example",
            example: {
              prompt: "Bir hücre maddeyi az yoğun ortamdan çok yoğun ortama taşıyor. Enerji harcanır mı?",
              solution: "Yoğunluğa karşı taşıma aktif taşımadır; ATP harcanır.",
            },
          },
          {
            type: "check",
            check: {
              type: "mcq",
              prompt: "Aktif taşımada ne harcanır?",
              options: ["ATP", "Su", "Oksijen", "Glikoz", "Tuz"],
              answerIndex: 0,
              explanation: "Aktif taşımada ATP harcanır.",
            },
          },
        ],
      },
    ],
    summary: ["Zar seçici geçirgendir.", "Aktif taşımada ATP harcanır.", "Pompa 3 Na+ dışarı taşır."],
  };
  const base = {
    topicLabel: "Hücre zarı",
    prepTitle: "YKS Biyoloji",
    pages: [{ page: 1, text: source }],
    upcomingTopics: [],
    sanity: false,
    visualScene: false,
    rhythm: false,
  };

  async function run(input: TeacherLessonInput) {
    const { teacherLessonPipeline } = await import("@/lib/learning/teacher-lesson-run");
    const writes: { system: string; user: string }[] = [];
    const result = await teacherLessonPipeline(
      {
        write: async (system, user, onDelta) => {
          writes.push({ system, user });
          const body = writes.length === 1 ? JSON.stringify(lesson) : "{}";
          onDelta(body);
          return { text: body, finish: "stop" };
        },
      },
      input,
    );
    return { result, writes };
  }

  it("ekspres: yazar aynı sistem istemiyle kısa ders satırını okur; kapsam tamamlaması çağrılmaz", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const { result, writes } = await run({ ...base, express: true });
    expect(writes[0]!.system).toBe(TEACHER_SYSTEM);
    expect(writes[0]!.user).toContain(expressLessonLine(true));
    expect(writes.some((write) => write.user.includes("KAPSAM TAMAMLAMASI"))).toBe(false);
    expect(info).not.toHaveBeenCalledWith("teacher_lesson_coverage", expect.anything());
    expect(result.lesson?.screens.length).toBeGreaterThan(0);
    expect(result.done).toBe(true);
    info.mockRestore();
  });

  it("ekspres: ikinci öğretmen (hafif doğrulayıcı) kısa derste de çalışır, sistem istemi aynı", async () => {
    const { lessonSanitySystem } = await import("@/lib/learning/lesson-sanity");
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const { writes } = await run({ ...base, sanity: true, express: true });
    expect(writes[0]!.system).toBe(TEACHER_SYSTEM);
    expect(writes.some((write) => write.system === lessonSanitySystem("document"))).toBe(true);
    info.mockRestore();
  });

  it("kapalı: yazar istemi ekspres satırı taşımaz", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const { writes } = await run(base);
    expect(writes[0]!.user).not.toContain("EKSPRES DERS");
    expect(writes[0]!.user).toBe(teacherUserPrompt(base));
    // Ders dört parçası tam: ikinci çağrı dört parça onarımı değil.
    expect(writes.some((write) => write.user.includes("EKSİK PARÇALAR"))).toBe(false);
    // Aynı derste kapsam açığı var: kapalıyken tamamlama çağrısı bugünkü gibi yapılır (ekspreste yapılmaması anlamlı).
    expect(writes.some((write) => write.user.includes("KAPSAM TAMAMLAMASI"))).toBe(true);
    info.mockRestore();
  });
});

/* ───────────── Dört parça onarımı kısa dersi uzatmaz (bulgu 7) ───────────── */

describe("dört parça onarımı ekspres ekran tavanında", () => {
  const source =
    "Hücre zarı seçici geçirgendir. Aktif taşımada ATP harcanır. Pasif taşımada enerji harcanmaz; difüzyon pasiftir.";
  const check = (prompt: string, answer: string, wrong: string[]) => ({
    type: "check",
    check: { type: "mcq", prompt, options: [answer, ...wrong], answerIndex: 0, explanation: `${answer} doğrudur.` },
  });
  const wrongs = ["Su", "Oksijen", "Glikoz", "Tuz"];
  const screenA1 = {
    heading: "Aktif taşıma",
    concept: "Aktif taşıma",
    blocks: [
      { type: "text", text: "**Aktif taşıma** enerji ister." },
      { type: "formula", formula: { title: "Aktif taşıma", expression: "Aktif taşıma = ATP harcanır" } },
      check("Aktif taşımada ne harcanır?", "ATP", wrongs),
    ],
  };
  const screenA2 = {
    heading: "Aktif taşıma örneği",
    concept: "Aktif taşıma",
    blocks: [
      {
        type: "example",
        example: {
          prompt: "Bir hücre maddeyi az yoğun ortamdan çok yoğun ortama taşıyor. Enerji harcanır mı?",
          solution: "Yoğunluğa karşı taşıma aktif taşımadır; ATP harcanır.",
        },
      },
      check("Yoğunluğa karşı taşımada ne gerekir?", "Enerji", ["Işık", "Isı", "Ses", "Basınç"]),
    ],
  };
  const screenB = (n: number) => ({
    heading: `Pasif taşıma ${n}`,
    concept: "Pasif taşıma",
    blocks: [
      { type: "text", text: `**Pasif taşıma** ${n}. ekranda: enerji harcanmaz.` },
      check(`Pasif taşımanın ${n}. örneği hangisidir?`, n % 2 ? "Difüzyon" : "Osmoz", ["Pompa", "Endositoz", "Ekzositoz", "Fagositoz"]),
    ],
  });
  const pasifRule = {
    heading: "Pasif taşıma kuralı",
    concept: "Pasif taşıma",
    blocks: [
      { type: "formula", formula: { title: "Pasif taşıma", expression: "Pasif taşıma = enerji harcanmaz" } },
      check("Pasif taşımada enerji harcanır mı?", "Hayır", ["Evet", "Bazen", "Yalnız ışıkta", "Yalnız ısıda"]),
    ],
  };
  const pasifExample = {
    heading: "Pasif taşıma örneği",
    concept: "Pasif taşıma",
    blocks: [
      {
        type: "example",
        example: {
          prompt: "Oksijen akciğerde kana çok yoğundan az yoğuna geçiyor. Enerji harcanır mı?",
          solution: "Yoğunluk farkıyla geçiş difüzyondur, pasif taşımadır; enerji harcanmaz.",
        },
      },
      check("Oksijenin kana geçişi hangi taşımadır?", "Difüzyon", ["Pompa", "Endositoz", "Ekzositoz", "Fagositoz"]),
    ],
  };
  const extraScreen = (n: number) => ({
    heading: `Ek ekran ${n}`,
    concept: "Pasif taşıma",
    blocks: [
      { type: "text", text: `Ek anlatım ${n}: zar geçirgenliği ${n}. durum.` },
      check(`Ek soru ${n}: zar neyi seçer?`, `Madde ${n}`, ["Işık", "Isı", "Ses", "Basınç"]),
    ],
  });
  const summary = ["Aktif taşımada ATP harcanır.", "Pasif taşımada enerji harcanmaz.", "Difüzyon pasiftir."];
  const base = {
    topicLabel: "Hücre zarı",
    prepTitle: "YKS Biyoloji",
    pages: [{ page: 1, text: source }],
    upcomingTopics: [],
    sanity: false,
    visualScene: false,
    rhythm: false,
  };

  async function run(input: TeacherLessonInput, first: unknown, repair: unknown) {
    const { teacherLessonPipeline } = await import("@/lib/learning/teacher-lesson-run");
    const writes: string[] = [];
    const result = await teacherLessonPipeline(
      {
        write: async (_system, user, onDelta) => {
          writes.push(user);
          const body = writes.length === 1 ? JSON.stringify(first) : user.includes("EKSİK PARÇALAR") ? JSON.stringify(repair) : "{}";
          onDelta(body);
          return { text: body, finish: "stop" };
        },
      },
      input,
    );
    return { result, writes };
  }

  it("ekspres, 2 kavram, tek örnek, 4 ekran: tavan dolu, onarım çağrısı yok, ders 4 ekranda kalır", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const first = { title: "Hücre zarı", screens: [screenA1, screenA2, screenB(1), screenB(2)], summary };
    const { result, writes } = await run({ ...base, express: true }, first, first);
    expect(writes.some((user) => user.includes("EKSİK PARÇALAR"))).toBe(false);
    expect(result.lesson?.screens.length).toBeLessThanOrEqual(4);
    info.mockRestore();
  });

  it("ekspres, 2 ekran: onarım yalnız sığan kadar ekran ekler (toplam ≤ 4)", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const first = { title: "Hücre zarı", screens: [screenA1, screenB(1)], summary };
    const repair = { ...first, screens: [screenA1, screenB(1), pasifRule, pasifExample, extraScreen(1), extraScreen(2)] };
    const { result, writes } = await run({ ...base, express: true }, first, repair);
    expect(writes.some((user) => user.includes("EKSİK PARÇALAR"))).toBe(true);
    expect(result.lesson?.screens.length).toBeLessThanOrEqual(4);
    expect(result.lesson?.screens.map((screen) => screen.heading)).toContain("Pasif taşıma kuralı");
    info.mockRestore();
  });

  it("kapalı: onarımın eklediği ekranlar sınırlanmaz (bugünkü gibi)", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const first = { title: "Hücre zarı", screens: [screenA1, screenB(1)], summary };
    const repair = { ...first, screens: [screenA1, screenB(1), pasifRule, pasifExample, extraScreen(1), extraScreen(2)] };
    const { result, writes } = await run(base, first, repair);
    expect(writes.some((user) => user.includes("EKSİK PARÇALAR"))).toBe(true);
    expect(result.lesson?.screens.length).toBeGreaterThan(4);
    info.mockRestore();
  });
});

/* ───────────── Kaynak bekçileri ───────────── */

describe("bağlantılar", () => {
  const read = (path: string) => readFileSync(path, "utf8");

  it("hazırlık sayfası bayrağı yalnız pencerede okur", () => {
    const page = read("src/app/deneme-sinavlari/[prepId]/page.tsx");
    expect(page).toContain("expressWindow(prep.exam_date as string | null, resultNow, prep.learning_preferences)");
    expect(page).toContain("expressWin ? isFeatureEnabled(service, EXPRESS_MODE_FLAG, user.id).catch(() => false) : Promise.resolve(false)");
  });

  it("açılış bayrağı yalnız işaretli ders düğümünde okur; motor girdisi yalnız true iken", () => {
    const start = read("src/lib/learning/node/start.ts");
    expect(start).toMatch(/kind === "lesson" &&\s*!voiceSession &&\s*isExpressNodeMeta\(node\.session_meta\) &&\s*\(await isFeatureEnabled\(service, EXPRESS_MODE_FLAG, userId\)/);
    expect(start).toContain("!rewriteLesson && !expressLesson");
    const generation = read("src/lib/learning/node/generation.ts");
    expect(generation).toContain('...(kind === "lesson" && state.expressLesson ? { express: true } : {}),');
    const lessonNode = read("src/lib/learning/node/lesson.ts");
    expect(lessonNode).toContain("...(input.express ? { express: true } : {}),");
    expect(lessonNode).toContain("...(unitLesson && !input.express ? { subtopics: unitScope.subtopics } : {}),");
  });

  it("uç decideNext'i yalnız çağırır; karar kaydı, kredi ve fiyat yok", () => {
    const route = read("src/app/api/learning/exam-prep/express/route.ts");
    expect(route).toContain("decideNext({");
    expect(route).not.toMatch(/recordNextDecision|prep_decisions|reserveCredits|deduct_user_credits|CREDIT_COSTS/);
    expect(route).toContain('rpc("exam_path_insert_after"');
  });

  it("yönetim panelinde Türkçe satır", () => {
    const page = read("src/app/admin/feature-flags/page.tsx");
    expect(page).toContain('key: "express_mode"');
    expect(page).toMatch(/label: "Ekspres mod \(K5\)"/);
  });
});
