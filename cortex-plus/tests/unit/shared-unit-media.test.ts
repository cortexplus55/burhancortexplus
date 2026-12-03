import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

describe("paylaşımlı ünite medyası (belgesiz hazırlık)", () => {
  const video = read("src/app/api/learning/exam-prep/video/route.ts");
  const podcast = read("src/app/api/learning/exam-prep/podcast/route.ts");
  const lib = read("src/lib/content-pool/shared-media.ts");
  const mig = read("supabase/migrations/20261102150000_shared_unit_media.sql");

  // Merkezi Kredi (3 Aralık 2026): Plus kapısı yok; paylaşımlı önbellek her pakette, ücret kredi kesintisinde.
  it("Plus kapısı yok; paylaşımlı önbellek okunur", () => {
    expect(video).not.toContain('requireFeature(entitlements, "video")');
    expect(podcast).not.toContain('requireFeature(entitlements, "podcast")');
    expect(video).toContain("sharedMediaUnit(");
    expect(podcast).toContain("sharedMediaUnit(");
  });
  it("yalnız belgesiz hazırlık; maliyet SHARED_CONTENT_MEDIA; tavan ortak", () => {
    expect(lib).toContain("data.document_id || docs");
    expect(lib).toContain('"SHARED_CONTENT_MEDIA"');
    expect(lib).toContain("sharedContentSpent");
    expect(video).toContain("sharedUsageCode: SHARED_MEDIA_CODE");
    expect(podcast).toContain("sharedUsageCode: SHARED_MEDIA_CODE");
  });
  it("göç eklemeli ve RLS kapalı-dışa", () => {
    expect(mig).toContain("create table if not exists");
    expect(mig).toContain("enable row level security");
    expect(mig).not.toMatch(/drop |alter column/i);
  });
});
