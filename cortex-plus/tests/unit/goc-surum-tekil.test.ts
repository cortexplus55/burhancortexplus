import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/*
  Göç sürüm numarası tekil (11 Aralık 2026): aynı gün iki dal `20261211120000` ile göç yazdı (G-4 ve T-3); kayıt
  tablosu (`supabase_migrations.schema_migrations`) sürüme göre tutulduğu için ikincisinin kayıt satırı yazılamaz ve
  hangi dosyanın uygulandığı belirsizleşir. Yeni göç, var olan bir sürümü alamaz. 3 Kasım 2026'daki eski çift yeniden
  adlandırılmaz (yazılmış bir göçün adı değişmez).
*/
const KNOWN_PAIRS = new Set(["20261103180000"]);

describe("göç sürümleri", () => {
  it("her sürüm numarası tek dosyada", () => {
    const dir = path.join(__dirname, "..", "..", "supabase", "migrations");
    const counts = new Map<string, number>();
    for (const file of readdirSync(dir)) {
      if (!file.endsWith(".sql")) continue;
      const version = file.split("_")[0]!;
      counts.set(version, (counts.get(version) ?? 0) + 1);
    }
    const duplicates = [...counts].filter(([version, count]) => count > 1 && !KNOWN_PAIRS.has(version)).map(([version]) => version);
    expect(duplicates).toEqual([]);
  });
});
