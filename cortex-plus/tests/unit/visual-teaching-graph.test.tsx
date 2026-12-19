import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { LessonVisualScene } from "@/components/learning/visual-scenes/LessonVisualScene";
import { parseVisualSceneCompletion, visualSceneGrounded } from "@/lib/learning/teacher-lesson";
import { classifyAcademicDomain } from "@/lib/learning/visual-scenes/archetype";
import { lessonV3Schema } from "@/lib/learning/lesson-v3";
import { checkSceneRelations } from "@/lib/learning/visual-scenes/relation-check";
import { conceptStructureSchema, medicalPathwaySchema } from "@/lib/learning/visual-scenes/schema";

const labels = ["Su", "CO₂", "Işık", "Pigmentler", "Şeker"];
const items = labels.map((label, i) => ({ id: "n" + i, label }));
const links = items.slice(1).map((item, i) => ({ from: items[i].id, to: item.id }));
const graph = (extra = {}) => conceptStructureSchema.parse({
  archetype: "CONCEPT_STRUCTURE_VISUALIZER", title: "Girdiler", structure: "cause_effect", items, links, ...extra,
});
const lessonText = "Işık fotosentez için enerji sağlar.";
const validHistory = graph({ title: "Göç", items: [{ label: "Kuraklık" }, { label: "Göç" }], links: [{ from: "1", to: "2" }] });
describe("Işık ve Fotosentez · yanlış neden zinciri", () => {
  it.each(["history", "biology", undefined])("etiket değiştirmek zinciri doğrulamaz (%s)", academicDomain => {
    const block = { type: "visual_scene", academicDomain, scene: graph() };
    const text = { type: "text", text: lessonText };
    const stored = lessonV3Schema.parse({ format: 3, title: "Işık ve Fotosentez",
      screens: [{ heading: "Enerji", concept: "Fotosentez", blocks: [text, block] }] });
    expect(stored.screens[0].blocks).toEqual([text]);
    expect(renderToStaticMarkup(<LessonVisualScene block={block} id="s" />)).toBe("");
  });
  it("sıra, tıp şablonu veya eksik bağlantı da aynı okları üretemez", () => {
    for (const scene of [graph(), graph({ structure: "process" }), validHistory,
      medicalPathwaySchema.parse({ archetype: "MEDICAL_BIOLOGY_PATHWAY", title: "Hücre", spotlight: { text: "Enerji" }, steps: items })]) {
      expect(checkSceneRelations(scene, { lessonText }).ok).toBe(false);
    }
  });
  it("tarihte açık bağ kalır, eksik uç ve döngü elenir", () => {
    const ctx = { lessonText: "Kuraklık göçe yol açtı." };
    expect(checkSceneRelations(validHistory, ctx).ok).toBe(true);
    for (const links of [[], [{ from: "1", to: "yok" }], [{ from: "1", to: "2" }, { from: "2", to: "1" }]]) {
      expect(checkSceneRelations({ ...validHistory, links }, ctx).ok).toBe(false);
    }
  });
});

it("sınıflandırıcı biyoloji derken modelin kendi içinde tutarlı tarih zinciri temellenmiş olsa bile eklenmez", () => {
  const title = "Işık ve Fotosentez";
  const text = "Su, CO₂, ışık, pigmentler ve şeker. Girdiler. " + lessonText;
  const lesson = lessonV3Schema.parse({ format: 3, title, screens: [
    { heading: title, concept: title, blocks: [{ type: "text", text }] },
  ] });
  const classification = classifyAcademicDomain({ prepTitle: "AYT Biyoloji", topicLabel: title, pages: [{ text }] });
  expect(classification.academicDomain).toBe("biology");
  const model = { type: "visual_scene", academicDomain: "history", visualArchetype: graph().archetype, scene: graph() };
  expect(visualSceneGrounded(model.scene, text)).toBe(true);
  expect(parseVisualSceneCompletion(model, lesson, { pages: [], mode: "topic" }, classification))
    .toMatchObject({ verdict: "contradicts", lesson: null });
  // Even when labels don't trip the photosynthesis vocabulary rule, respect the classified discipline.
  const other = lessonV3Schema.parse({ ...lesson, title: "Kuraklık", screens: [{ heading: "Göç", concept: "Göç", blocks: [
    { type: "text", text: "Kuraklık ve göç birbiriyle ilişkilidir." },
  ] }] });
  expect(parseVisualSceneCompletion({ ...model, scene: validHistory }, other, { pages: [], mode: "topic" }, classification))
    .toMatchObject({ verdict: "contradicts", lesson: null });
});

it("gerçek tarih zaman çizelgesi üretilir ve saklı derste korunur", () => {
  const title = "Kurtuluş Savaşı ve Cumhuriyet dönemi";
  const text = "Meclisin açılışı 1920. Cumhuriyetin ilanı 1923.";
  const lesson = lessonV3Schema.parse({ format: 3, title, screens: [
    { heading: title, concept: title, blocks: [{ type: "text", text }] },
  ] });
  const classification = classifyAcademicDomain({ topicLabel: title });
  expect(classification.academicDomain).toBe("history");
  const scene = graph({ title, structure: "timeline", links: [], items: [
    { date: "1920", label: "Meclisin açılışı" }, { date: "1923", label: "Cumhuriyetin ilanı" },
  ] });
  const result = parseVisualSceneCompletion({ type: "visual_scene", academicDomain: "history", scene },
    lesson, { mode: "topic", pages: [] }, classification);
  expect(result.verdict).toBe("added");
  expect(lessonV3Schema.parse(result.lesson).screens[0].blocks[1]).toMatchObject({
    type: "visual_scene", academicDomain: "history", scene: { structure: "timeline" },
  });
});
