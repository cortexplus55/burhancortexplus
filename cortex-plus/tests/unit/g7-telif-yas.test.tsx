// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

/* G7 (17 Aralık 2026): telif, KVKK ve yaş. */

const flags = vi.hoisted(() => ({ on: false }));
vi.mock("@/lib/admin/feature-flags", () => ({ isFeatureEnabled: vi.fn(async () => flags.on) }));
const docs = vi.hoisted(() => ({ ids: [] as string[], fail: false }));
vi.mock("@/lib/documents/teacher-analysis-run", () => ({
  loadPrepDocumentIds: vi.fn(async () => {
    if (docs.fail) throw new Error("read");
    return docs.ids;
  }),
}));

afterEach(() => {
  cleanup();
  flags.on = false;
  docs.ids = [];
  docs.fail = false;
});

describe("13 yaş altı", () => {
  it("ageProblem 13 yaş altını her zaman reddeder; şema alanı düşürmez", async () => {
    const { ageProblem, UNDER13_MESSAGE } = await import("@/lib/legal/consent-age");
    const { ageDeclarationSchema } = await import("@/lib/legal/consent-evidence");
    expect(ageProblem({ minor: true, guardianAck: true, under13: true })).toBe(UNDER13_MESSAGE);
    expect(ageProblem({ minor: true, guardianAck: true })).toBeNull();
    expect(ageProblem({ minor: false, guardianAck: false })).toBeNull();
    expect(ageDeclarationSchema.parse({ minor: true, guardianAck: false, under13: true }).under13).toBe(true);
  });

  it("kapı kapalıyken iki seçenek (bugünkü gibi); açıkken üç seçenek ve 13 altında veli kutusu yerine not", async () => {
    const { AgeDeclarationField, ageDeclarationOf, EMPTY_AGE } = await import("@/components/legal/age-declaration");
    const onChange = vi.fn();
    const { rerender } = render(<AgeDeclarationField value={EMPTY_AGE} onChange={onChange} />);
    expect(screen.queryByText("13 yaşından küçüğüm")).toBeNull();
    expect(screen.getByText("18 yaşından küçüğüm")).toBeTruthy();
    rerender(<AgeDeclarationField value={EMPTY_AGE} onChange={onChange} under13Gate />);
    fireEvent.click(screen.getByText("13 yaşından küçüğüm"));
    expect(onChange).toHaveBeenLastCalledWith({ minor: true, guardianAck: false, under13: true });
    rerender(<AgeDeclarationField value={{ minor: true, guardianAck: false, under13: true }} onChange={onChange} under13Gate />);
    expect(document.querySelector("[data-age-under13]")).toBeTruthy();
    expect(screen.queryByLabelText(/Velim bu metinleri okudu/)).toBeNull();
    expect(ageDeclarationOf({ minor: true, guardianAck: true, under13: true })).toEqual({ minor: true, guardianAck: false, under13: true });
    fireEvent.click(screen.getByText("13–17 yaşındayım"));
    expect(onChange).toHaveBeenLastCalledWith({ minor: true, guardianAck: false, under13: false });
  });

  it("kayıt sayfası ve uygulama kapıyı ortamdan alır (varsayılan kapalı)", async () => {
    const { socialSignInConfig } = await import("@/lib/auth/sign-in-surface");
    const { buildMobileConfig } = await import("@/lib/platform/mobile-config");
    expect((await socialSignInConfig({})).under13Gate).toBe(false);
    expect((await socialSignInConfig({ AGE_UNDER13_GATE: "on" })).under13Gate).toBe(true);
    expect(buildMobileConfig("ios", "1.0.0", {}).ageUnder13Gate).toBe(false);
    expect(buildMobileConfig("android", "1.0.0", { AGE_UNDER13_GATE: "on" }).ageUnder13Gate).toBe(true);
  });
});

describe("Sınıfla Paylaş: belgeden üretilen ders kopyalanmaz", () => {
  const service = {} as never;
  it("bayrak kapalıyken bugünkü gibi kopyalanır", async () => {
    const { lessonShareAllowed } = await import("@/lib/learning/viral-clone");
    docs.ids = ["doc-1"];
    expect(await lessonShareAllowed(service, "prep", "owner")).toBe(true);
  });
  it("bayrak açıkken belgesiz hazırlıkta evet, belgelide ve okunamayanda hayır", async () => {
    const { lessonShareAllowed } = await import("@/lib/learning/viral-clone");
    flags.on = true;
    expect(await lessonShareAllowed(service, "prep", "owner")).toBe(true);
    docs.ids = ["doc-1"];
    expect(await lessonShareAllowed(service, "prep", "owner")).toBe(false);
    docs.ids = [];
    docs.fail = true;
    expect(await lessonShareAllowed(service, "prep", "owner")).toBe(false);
  });
});

describe("telif bildirimi", () => {
  it("doğrulama, kayıt metni ve bağlantıdan paylaşım kodu", async () => {
    const { copyrightReportProblem, copyrightReportRecord, shareCodeFromUrl, COPYRIGHT_SUBJECT_PREFIX } = await import(
      "@/lib/legal/copyright-report"
    );
    const ok = { name: "Ayşe Yılmaz", email: "a@b.co", contentUrl: "https://cortexplus.app/davet/ab12cd", work: "Kitap", details: "", statement: true };
    expect(copyrightReportProblem(ok)).toBeNull();
    expect(copyrightReportProblem({ ...ok, statement: false })).toMatch(/Beyan/);
    expect(copyrightReportProblem({ ...ok, email: "x" })).toMatch(/e-posta/);
    const record = copyrightReportRecord(ok);
    expect(record.subject.startsWith(COPYRIGHT_SUBJECT_PREFIX)).toBe(true);
    expect(record.message).toContain("İçerik: https://cortexplus.app/davet/ab12cd");
    expect(shareCodeFromUrl("İçerik: https://cortexplus.app/davet/nosuchcode!!")).toBeNull();
    expect(shareCodeFromUrl("bağlantı yok")).toBeNull();
  });

  it("sayfa ve uç bayrak kapalıyken yok; yönetim kapattığı paylaşım yeniden açılmaz", () => {
    expect(readFileSync("src/app/telif-bildirimi/page.tsx", "utf8")).toContain("notFound()");
    expect(readFileSync("src/app/api/telif-bildirimi/route.ts", "utf8")).toContain('status: 404');
    const share = readFileSync("src/lib/learning/prep-share-code.ts", "utf8");
    expect(share).toContain("if (await shareHiddenByAdmin(service, input.prepId))");
    expect(readFileSync("src/app/admin/support-actions.ts", "utf8")).toContain('action: "prep.share_hidden"');
    expect(readFileSync("src/components/legal/consent-gate.tsx", "utf8")).toContain('"/telif-bildirimi"');
  });
});

describe("hesap silme: video dosyaları", () => {
  it("kullanıcının video klasörünü iki düzeyde boşaltır", async () => {
    const { removeUserVideoFiles } = await import("@/lib/privacy/account-deletion");
    const removed: string[][] = [];
    let round = 0;
    const bucket = {
      list: vi.fn(async (path: string) => {
        if (path === "video/u1") return { data: round++ === 0 ? [{ name: "v1", id: null }, { name: "v2", id: null }] : [], error: null };
        return { data: [{ name: "scene-0.wav", id: "f" }, { name: "scene-1.wav", id: "g" }], error: null };
      }),
      remove: vi.fn(async (paths: string[]) => {
        removed.push(paths);
        return { error: null };
      }),
    };
    const service = { storage: { from: (name: string) => (name === "lesson-audio" ? bucket : null) } } as never;
    expect(await removeUserVideoFiles(service, "u1")).toBe(true);
    expect(removed[0]).toEqual(["video/u1/v1/scene-0.wav", "video/u1/v1/scene-1.wav", "video/u1/v2/scene-0.wav", "video/u1/v2/scene-1.wav"]);
  });

  it("silme düşerse adım başarısız (yeniden denenir)", async () => {
    const { removeUserVideoFiles } = await import("@/lib/privacy/account-deletion");
    const bucket = {
      list: vi.fn(async (path: string) => ({ data: path === "video/u1" ? [{ name: "v1", id: null }] : [{ name: "a.wav", id: "x" }], error: null })),
      remove: vi.fn(async () => ({ error: { message: "boom" } })),
    };
    expect(await removeUserVideoFiles({ storage: { from: () => bucket } } as never, "u1")).toBe(false);
  });
});

describe("verilerimi indir", () => {
  it("dahili alanlar çıkarılır, okunamayan bölüm işaretlenir", async () => {
    const { buildDataExport, stripInternalFields } = await import("@/lib/privacy/data-export");
    expect(stripInternalFields({ id: 1, ip_hash: "x", device_hash: "y", storage_path: "z", title: "t" })).toEqual({ id: 1, title: "t" });
    const chain = (rows: unknown[] | null, error: unknown = null) => {
      const result = { data: rows, error };
      const q: Record<string, unknown> = {};
      for (const name of ["select", "eq", "in", "limit"]) q[name] = () => q;
      q.then = (resolve: (value: unknown) => void) => resolve(result);
      return q;
    };
    const service = {
      from: (table: string) => {
        if (table === "exam_preps") return chain([{ id: "p1", title: "TYT", share_ip_hash: "h" }]);
        if (table === "credit_ledger") return chain(null, { message: "relation does not exist" });
        return chain([{ id: "r", user_id: "u1", token_hash: "secret" }]);
      },
    } as never;
    const out = await buildDataExport(service, "u1", new Date("2026-12-17T10:00:00Z"));
    expect(out.olusturulma).toBe("2026-12-17T10:00:00.000Z");
    expect(out.bolumler.krediHareketleri).toEqual({ okunamadi: true });
    expect(out.bolumler.hazirliklar).toEqual([{ id: "p1", title: "TYT" }]);
    expect(JSON.stringify(out)).not.toMatch(/secret|token_hash|share_ip_hash/);
  });

  it("uç bayrak kapalıyken 404; Ayarlar kartı yoklar", () => {
    const route = readFileSync("src/app/api/privacy/export/route.ts", "utf8");
    expect(route).toContain('errorResponse(404, "not_found")');
    expect(route).toContain('attachment; filename="cortex-plus-verilerim-');
    expect(readFileSync("src/components/settings/data-export-card.tsx", "utf8")).toContain("/api/privacy/export?yokla=1");
  });
});

describe("saklama turu", () => {
  it("bayrak kapalıyken hiçbir şey silinmez; açıkken iki tablo 180 günden eski satırlar", async () => {
    const { runRetentionSweep, RETENTION_DAYS } = await import("@/lib/privacy/retention");
    const calls: { table: string; cutoff: string }[] = [];
    const service = {
      from: (table: string) => ({
        delete: () => ({
          lt: async (_column: string, cutoff: string) => {
            calls.push({ table, cutoff });
            return { count: 3, error: null };
          },
        }),
      }),
    } as never;
    expect(await runRetentionSweep(service)).toEqual({ ran: false, deleted: {} });
    flags.on = true;
    const now = new Date("2026-12-17T00:00:00Z");
    const out = await runRetentionSweep(service, now);
    expect(out.deleted).toEqual({ abuse_events: 3, lesson_generation_failures: 3 });
    expect(RETENTION_DAYS.abuseEvents).toBe(180);
    expect(calls[0]!.cutoff).toBe(new Date(now.getTime() - 180 * 86_400_000).toISOString());
    expect(readFileSync("src/app/api/cron/subscription-renewal/route.ts", "utf8")).toContain("runRetentionSweep(service, now)");
  });
});

describe("hukuki metinler", () => {
  it("koşullar paylaşımı, telif yolunu ve 13 yaşı; KVKK saklama süresini ve indirmeyi yazar", async () => {
    const terms = JSON.stringify((await import("@/lib/legal/terms-text")).TERMS_SECTIONS);
    expect(terms).toContain("yüklediğin belgeler ve onlardan üretilen dersler kopyalanmaz");
    expect(terms).toContain("cortexplus.app/telif-bildirimi");
    expect(terms).toContain("13 yaşından küçüksen hesabı kendin açamazsın");
    const kvkk = JSON.stringify((await import("@/lib/legal/kvkk-text")).KVKK_SECTIONS);
    expect(kvkk).toContain("180 gün sonra silinir");
    expect(kvkk).toContain("«Verilerimi indir»");
  });
});
