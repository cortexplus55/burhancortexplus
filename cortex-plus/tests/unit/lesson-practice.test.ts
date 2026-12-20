import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import data from "../fixtures/lesson-practice.json";
import { DAY, advance, initialCheckpoint, practiceSchema, view, type Checkpoint } from "@/lib/learning/local-practice/contract";
import { current, persist, practiceRoot } from "@/lib/learning/local-practice/store";

const ids = { userId: randomUUID(), prepId: randomUUID(), nodeId: randomUUID(), attemptId: randomUUID(),
  topicId: randomUUID(), generationId: randomUUID(), documentId: randomUUID() };
const [p, math, history] = data.map((lesson) => practiceSchema.parse({ ...lesson, ...ids }));
const now = 1800000000000;
const command = (revision: number, text?: string) => ({ action: text == null ? "next" as const : "submit" as const,
  revision, requestId: randomUUID(), text });
const apply: Checkpoint = { ...initialCheckpoint, revision: 2, phase: "apply" };
const correct = "Klorofil kırmızı ışığı soğurur ve göze az ışık ulaşır.";
let folder: string | undefined;
afterEach(async () => {
  if (folder) await rm(folder, { recursive: true, force: true });
  folder = undefined;
});

describe("Dersin kendi açık uygulaması", () => {
  it("sunucu yalıtılmadıysa kapanır", () => {
    const env = { CORTEX_LOCAL_PRACTICE: randomUUID(), NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:3177",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "local-test-only", SUPABASE_SECRET_KEY: "local-test-only" };
    expect(practiceRoot(env)).toBeTruthy();
    for (const other of [{}, { CORTEX_LOCAL_PRACTICE: "1" }, { ...env, VERCEL_ENV: "production" },
      { ...env, NEXT_PUBLIC_SUPABASE_URL: "https://example.test" }, { ...env, SUPABASE_SECRET_KEY: "unexpected" }]) {
      expect(practiceRoot(other)).toBeNull();
    }
  });

  it("doğru cevap sadece ilk uygulamanın kanıtıdır, yeni soru tam 24 saatte açılır", () => {
    const result = advance(p, apply, command(2, correct), now) as Checkpoint;
    expect(view(p, result, now + DAY - 1)).toMatchObject({ phase: "result", evidence: "initial" });
    expect(advance(p, result, command(3, correct), now + DAY - 1)).toBe("conflict");
    expect(view(p, result, now + DAY).prompt).toBe(p.transfer.check.prompt);
    const report = advance(p, result, command(3, "Yeşil filtre çünkü yeşil daha çok yansır."), now + DAY) as Checkpoint;
    expect(view(p, report, now + DAY)).toMatchObject({ phase: "report", evidence: "delayed" });
    expect(advance(p, report, command(4, correct), now + DAY)).toBe("conflict");
  });

  it("yalnız karışan ölçüte döner ve farklı soruyu ipucusuz açar", () => {
    for (const [text, point] of [["Kırmızı ışık yansır", 0], ["Kırmızı ışık soğurulur ve çok ışık döner", 1]] as const) {
      const repair = advance(p, apply, command(2, text), now) as Checkpoint;
      expect(view(p, repair, now).feedback).toBe(p.repairs[point].text);
      const retry = advance(p, repair, command(3), now) as Checkpoint;
      expect(view(p, retry, now).feedback).toBeUndefined();
      expect(view(p, retry, now).prompt).not.toBe(p.apply.check.prompt);
      expect(view(p, advance(p, retry, command(4, "Mavi soğurulur, az yansır."), now) as Checkpoint, now).evidence).toBe("after_repair");
    }
  });

  it.each(["Bilmiyorum", "Kırmızı ışık soğurulmaz, az ışık yansır.", "Kırmızı ışık soğurulur ve çok ışık döner, az ışık yansır."])(
    "belirsiz veya çelişkili ifadeyi ödüllendirmez (%s)", (text) => {
      expect(advance(p, apply, command(2, text), now)).toBe("unclear");
    });

  it("sayısal ve metin sorularında aynı notlandırmayı kullanır", () => {
    expect(advance(math, apply, command(2, "5"), now)).toMatchObject({ phase: "result" });
    expect(advance(math, apply, command(2, "2"), now)).toMatchObject({ phase: "repair" });
    expect(view(history, initialCheckpoint, now).board).toBe(false);
    expect(advance(history, apply, command(2, "Olay sırasında yazılmıştır."), now)).toMatchObject({ phase: "result" });
    expect(practiceSchema.safeParse({ ...p, transfer: p.retry }).success).toBe(false);
    expect(JSON.stringify(view(p, apply, now))).not.toContain(p.transfer.check.prompt);
  });

  it("yanlış gecikmeli yanıtı başarı saymaz ve yeni bir tarih açmaz", () => {
    const result = advance(math, apply, command(2, "5"), now) as Checkpoint;
    const report = advance(math, result, command(3, "6"), now + DAY) as Checkpoint;
    expect(view(math, report, now + DAY)).toMatchObject({ phase: "report", evidence: "review" });
    expect(report.dueAt).toBe(result.dueAt);
  });

  it("iki yazar, kayıp yanıt, yeniden okuma ve öğrenci/kaynak ayrımı", async () => {
    const root = folder = await mkdtemp(join(tmpdir(), "cp-practice-test-"));
    await persist(root, p, command(0), now);
    await persist(root, p, command(1), now);
    const save = command(2, correct);
    const writes = await Promise.all([persist(root, p, save, now), persist(root, p, save, now)]);
    expect(writes[0]).toEqual(writes[1]);
    expect(await persist(root, p, save, now + 500)).toMatchObject({ dueAt: now + DAY });
    expect(await persist(root, p, { ...save, text: "Kırmızı yansır" }, now)).toBe("conflict");
    expect(await persist(root, p, command(2, "Kırmızı yansır"), now)).toBe("conflict");
    for (const key of [...Object.keys(ids), "conceptId"]) {
      expect((await current(root, { ...p, [key]: randomUUID() })).state).toEqual(initialCheckpoint);
    }
    expect((await current(root, p)).state).toMatchObject({ revision: 3, dueAt: now + DAY });
    const racing = await Promise.all([persist(root, math, command(0), now), persist(root, math, command(0), now)]);
    expect(racing.filter((r) => r === "conflict")).toHaveLength(1);
    expect((await current(root, math)).state.revision).toBe(1);
  });
});
