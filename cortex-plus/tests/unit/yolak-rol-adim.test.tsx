// @vitest-environment jsdom
/**
 * Biyoloji yolağı sahnesinde süreç adımları (1 Aralık 2026). Canlı çizimli video denetimde düştü: ekranda bir enzim
 * "Reseptör", bir DNA bölgesi "Tetikleyici" diye etiketlenmişti, çünkü arketipin yalnız sinyal yolağı rolleri vardı.
 * Şimdi sıralı bir süreç `step` alır ve "1. Adım" diye çizilir; tanınmayan rol de `step` olur (yanlış rol uydurulmaz).
 * Örnekler jenerik; gerçek ders içeriği değil.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { VisualSceneRenderer } from "@/components/learning/visual-scenes";
import { layoutMedicalPathway } from "@/components/learning/visual-scenes/MedicalPathwayScene";
import { layoutIssues, sceneFrame, type SceneChrome, type SceneMode } from "@/lib/learning/visual-scenes/layout";
import { ARCHETYPE_SPEC, visualSceneText } from "@/lib/learning/visual-scenes/prompt";
import { parseVisualScene, pathwayRoleText } from "@/lib/learning/visual-scenes/schema";

afterEach(cleanup);

const PROCESS = {
  archetype: "MEDICAL_BIOLOGY_PATHWAY",
  title: "Dört aşamalı sentez süreci",
  layer: "cell",
  steps: [
    { role: "step", label: "Başlangıç bölgesi", detail: "Süreç burada başlar" },
    { role: "step", label: "Okuyan molekül", detail: "Şablonu baştan sona okur", effect: "activate" },
    { role: "step", label: "Ara ürün", detail: "İşlenip taşınır", effect: "activate" },
    { role: "step", label: "Son ürün", detail: "Hücrede görev alır", effect: "activate" },
  ],
  spotlight: { text: "Sınavda aşamaların sırası ve her aşamanın nerede gerçekleştiği sorulur." },
};

describe("yolak sahnesinde süreç adımı", () => {
  it("rol yazısı: süreç adımı sırasıyla, sinyal rolleri adıyla", () => {
    expect(pathwayRoleText("step", 0)).toBe("1. Adım");
    expect(pathwayRoleText("step", 3)).toBe("4. Adım");
    expect(pathwayRoleText("receptor", 1)).toBe("Reseptör");
    expect(pathwayRoleText("trigger", 0)).toBe("Tetikleyici");
  });

  it("tanınmayan rol 'Enzim / Hedef' değil süreç adımı olur", () => {
    const scene = parseVisualScene({ ...PROCESS, steps: [{ role: "polymerase", label: "Bir" }, { role: "??", label: "İki" }] });
    expect(scene?.archetype).toBe("MEDICAL_BIOLOGY_PATHWAY");
    if (scene?.archetype !== "MEDICAL_BIOLOGY_PATHWAY") throw new Error("yolak");
    expect(scene.steps.map((step) => step.role)).toEqual(["step", "step"]);
  });

  it("ekranda '1. ADIM' … çizilir, sinyal rolü yazılmaz; düz metin görünümü de aynı", () => {
    const scene = parseVisualScene(PROCESS)!;
    const { container } = render(<VisualSceneRenderer scene={scene} mode="9:16" chrome="video" animate="none" />);
    const text = container.textContent ?? "";
    expect(text).toContain("1. ADIM");
    expect(text).toContain("4. ADIM");
    expect(text).not.toMatch(/RESEPTÖR|TETİKLEYİCİ|HABERCİ|HEDEF/);
    expect(container.querySelectorAll('[data-role="step"]').length).toBe(4);
    expect(visualSceneText(scene)).toContain("1. Adım: Başlangıç bölgesi");
  });

  it("süreç adımlı sahne iki modda da taşmaz ve çakışmaz", () => {
    const scene = parseVisualScene(PROCESS)!;
    const modes: SceneMode[] = ["9:16", "16:9"];
    const chromes: SceneChrome[] = ["video", "lesson"];
    for (const mode of modes) {
      for (const chrome of chromes) {
        expect(layoutIssues(layoutMedicalPathway(scene as never, sceneFrame(mode, chrome))), `${mode} ${chrome}`).toEqual([]);
      }
    }
  });

  it("yazar istemi rolün ekranda yazıldığını ve süreçte 'step' yazılacağını söyler", () => {
    const spec = ARCHETYPE_SPEC.MEDICAL_BIOLOGY_PATHWAY;
    expect(spec.json).toContain("trigger|receptor|messenger|target|finding|step");
    expect(spec.draws).toContain("role ekranda düğümün üstüne YAZILIR");
    expect(spec.draws).toContain('"step"');
    expect(spec.draws).toContain("Emin değilsen");
  });
});
