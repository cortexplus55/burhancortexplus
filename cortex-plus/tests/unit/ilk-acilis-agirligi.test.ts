import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/*
  İlk açılış ağırlığı (4 Aralık 2026). Ölçüm: ana ekran ilk açılışta 27 CSS (~625 KB) ve 54 JavaScript dosyası
  (~3,1 MB, sıkıştırılmamış) indiriyordu; hiçbir dosya önbellekte değilken ilk görüntü 6,1 sn. En büyük kalemlerden
  üçü ilk ekranda hiç gerekmiyordu: her sayfanın kökündeki zod, hiç kullanılmayan performans izleme kodu ve yalnız
  "Konuş"a basınca gereken sesli öğretmen parçaları (ders stilleri dahil).
*/
const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const code = (path: string) =>
  read(path)
    .split("\n")
    .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
    .join("\n");

describe("ilk açılış ağırlığı", () => {
  it("zod her sayfanın kökünde değil: tarayıcı ayarı zod içe aktarılmadan yazılır", () => {
    expect(code("src/lib/zod-browser.ts")).not.toMatch(/from "zod"/);
    expect(code("src/lib/zod-browser.ts")).toContain("holder.__zod_globalConfig.jitless = true;");
    expect(code("src/instrumentation-client.ts")).not.toMatch(/from "zod"/);
  });

  it("performans izleme kodu ayıklanır (her yerde örnekleme 0); hata yakalama yerinde", () => {
    expect(read("next.config.ts")).toContain("treeshake: { removeDebugLogging: true, removeTracing: true }");
    for (const file of ["src/instrumentation-client.ts", "src/sentry.server.config.ts", "src/sentry.edge.config.ts"]) {
      expect(read(file)).toContain("tracesSampleRate: 0");
    }
    expect(read("src/instrumentation-client.ts")).toContain("Sentry.init(");
  });

  it("sesli öğretmen parçaları ana ekranın paketinde değil: tek giriş, tembel yükleme, boşta ve dokunuşta", () => {
    const panel = code("src/components/chat/chat-panel.tsx");
    expect(panel).not.toMatch(/from "@\/components\/chat\/realtime\/realtime-voice-bar"/);
    expect(panel).not.toMatch(/from "@\/components\/chat\/realtime\/realtime-board-card"/);
    expect(panel).toContain("useEffect(() => (v3 ? preloadRealtimeParts() : undefined), [v3]);");
    expect(panel).toContain("void loadRealtimeParts().catch(() => undefined);");
    expect(panel).toContain("<realtimeParts.RealtimeVoiceBar");
    const lazy = code("src/components/chat/realtime/realtime-lazy.ts");
    expect(lazy).toContain('import("@/components/chat/realtime/realtime-parts")');
    expect(lazy).not.toMatch(/next\/dynamic|React\.lazy|<Suspense/);
    const parts = read("src/components/chat/realtime/realtime-parts.ts");
    expect(parts).toContain('export { RealtimeVoiceBar } from "@/components/chat/realtime/realtime-voice-bar";');
    expect(parts).toContain('export { RealtimeBoardCard } from "@/components/chat/realtime/realtime-board-card";');
  });

  it("paket ölçüm betiği var (derlemeden sonra sayfa başına CSS ve JS)", () => {
    expect(read("scripts/paket-olcumu.mjs")).toContain("app-build-manifest.json");
  });
});
