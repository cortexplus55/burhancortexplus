/**
 * @vitest-environment jsdom
 *
 * Mobil ilk açılış ve kayıt, beş düzeltme (10 Aralık 2026, ürün sahibinin istemi):
 * 1. Eski ücretsiz katman sözleri ve teknoloji etiketi mobil açılış / kayıt dosyalarında yok; karşılama çağrısı kredi
 *    modelinde ("25 Kredi Hediye · Hemen Başla"), plan hazırda "Kaydetmeden önce örnek dersi incele" → `/ornek`,
 *    denemedeki etiket "Sıradan çözümler · 49 N".
 * 2. Hesap açılmadan ve doğrulanmadan hiçbir şey yüklenmez ya da üretilmez: "İlk adım" yalnız saklanır; doğrulanmış
 *    hesapta giriş sonrası açılış o işi kendiliğinden başlatır (fotoğrafta kamera, hazır müfredatta kurulum; dosyada
 *    seçici tek dokunuşla). Seçim, seçimden önce açılmış bir hesaba uygulanmaz.
 * 3. Çalışma saati ekranı yalnız gerçekten kurulan yerel hatırlatmayı söyler (`magaza-gerceklik-farklari.test.ts`).
 * 4. Akış 12 adım (`mobil-ilk-acilis-v2.test.tsx`).
 * 5. Karşılamadaki gri satır kurdelenin üstünde okunur ton.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }) }));

const native = vi.hoisted(() => ({ on: true }));
vi.mock("@/lib/platform/native", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/platform/native")>();
  return { ...actual, isNativeApp: () => native.on, triggerHaptic: vi.fn(async () => undefined) };
});

const stored = vi.hoisted(() => new Map<string, string>());
vi.mock("@capacitor/preferences", () => ({
  Preferences: {
    get: vi.fn(async ({ key }: { key: string }) => ({ value: stored.get(key) ?? null })),
    set: vi.fn(async ({ key, value }: { key: string; value: string }) => void stored.set(key, value)),
  },
}));

const photo = new File([new Uint8Array([1, 2, 3])], "defter-1.jpg", { type: "image/jpeg" });
const takeNativePhoto = vi.fn(async () => ({ file: photo }) as { file: File } | { error: "unavailable" | "permission" });
vi.mock("@/lib/platform/native-camera", () => ({
  takeNativePhoto: () => takeNativePhoto(),
  CAMERA_PERMISSION_MESSAGE: "izin",
  CAMERA_UNAVAILABLE_MESSAGE: "yok",
}));

const permission = vi.hoisted(() => ({ state: "prompt" as "prompt" | "granted" | "denied" }));
vi.mock("@/lib/platform/native-push", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/platform/native-push")>()),
  pushPermissionState: vi.fn(async () => permission.state),
  requestPushPermission: vi.fn(async () => true),
}));

const holdGuestDocuments = vi.fn(async (files: File[]) => ({ count: files.length }));
vi.mock("@/lib/documents/guest-handoff", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/documents/guest-handoff")>();
  return { ...original, holdGuestDocuments: (files: File[]) => holdGuestDocuments(files) };
});

// Uç testi için: oturum kapısı ve profil sorguları taklit.
const guard = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/api/guards", () => {
  const single = (data: unknown) => {
    const chain = { select: () => chain, eq: () => chain, not: () => chain, order: () => chain, limit: () => chain, maybeSingle: async () => ({ data }) };
    return chain;
  };
  return {
    errorResponse: (status: number, code: string) => new Response(JSON.stringify({ code }), { status }),
    withUser: async () => ({
      ok: true,
      ctx: {
        userId: "u1",
        service: {},
        supabase: {
          from: (table: string) => (table === "profiles" ? single({ grade_level: "12. sınıf", full_name: "Elif Kaya" }) : single({ goal_text: "YKS hazırlık" })),
          auth: { getUser: async () => guard.user },
        },
      },
    }),
  };
});
vi.mock("@/lib/admin/feature-flags", () => ({ isFeatureEnabled: async () => false }));

const refreshSession = vi.fn(async () => ({}));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth: { refreshSession } }) }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { message: vi.fn(), success: vi.fn(), error: vi.fn() }) }));

import { NativeOnboarding, NativeOnboardingGate, NATIVE_ONBOARDING_KEY } from "@/components/native/native-onboarding";
import * as fr from "@/lib/platform/first-run";
import * as start from "@/lib/platform/first-run-start";
import { readFirstRunStart, saveFirstRunStart } from "@/lib/platform/first-run-storage";
import { WELCOME_CTA } from "@/lib/credits/config";
import { firstStepPlan } from "@/lib/student/first-step";

const SAVED_AT = Date.parse("2026-12-10T08:00:00Z");
const NEW_ACCOUNT = "2026-12-10T08:02:00Z";
const OLD_ACCOUNT = "2026-11-01T10:00:00Z";

type ProfileReply = { verified: boolean; createdAt: string | null };
const reply = vi.hoisted(() => ({ queue: [] as ProfileReply[], last: { verified: false, createdAt: null } as ProfileReply }));

const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
  if (url === "/api/app/onboarding" && !init?.method) {
    const next = reply.queue.shift() ?? reply.last;
    reply.last = next;
    return new Response(
      JSON.stringify({ gradeLevel: "12. sınıf", learningGoal: "YKS hazırlık", firstName: "Elif", voiceTutor: false, ...next }),
    );
  }
  return new Response(JSON.stringify({ ok: true }));
});

beforeEach(() => {
  native.on = true;
  permission.state = "prompt";
  stored.clear();
  window.localStorage.clear();
  reply.queue = [];
  reply.last = { verified: false, createdAt: NEW_ACCOUNT };
  vi.stubGlobal("fetch", fetchMock);
  vi.clearAllMocks();
  takeNativePhoto.mockImplementation(async () => ({ file: photo }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

describe("1. eski sözler ve teknoloji etiketi yok; kredi modeli çağrısı", () => {
  const files = [
    ...walk("src/app/kayit"),
    ...walk("src/components/native"),
    "src/lib/platform/first-run.ts",
    "src/lib/platform/first-run-start.ts",
    "src/lib/platform/first-run-storage.ts",
    "src/lib/platform/first-run-sync.ts",
    "src/styles/first-run.css",
  ].filter((file) => /\.(tsx?|css)$/.test(file));

  it("mobil açılış ve kayıt dosyalarında 0 eşleşme", () => {
    expect(files.length).toBeGreaterThan(8);
    const banned = /kart istemiyoruz|kart gerekmez|ilk ders(in)? ücretsiz|ilk dersi dene|yapay zek|hesap açmadan dene/i;
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      expect(text, file).not.toMatch(banned);
      // Büyük harfli kısaltma (küçük harfli sınıf adları, ör. "bub ai", serbest).
      expect(text, file).not.toMatch(/\bAI\b/);
    }
  });

  it("karşılama, plan hazır ve deneme metinleri", () => {
    expect(fr.COPY.start).toBe(WELCOME_CTA);
    expect(fr.COPY.start).toBe("25 Kredi Hediye · Hemen Başla");
    expect(`${fr.COPY.sampleLead} ${fr.COPY.sampleStrong}`).toBe("Kaydetmeden önce örnek dersi incele");
    expect(fr.COPY.demoGeneric).toBe("Sıradan çözümler · 49 N");
    expect(fr.SUBS[fr.STEP.source]).not.toMatch(/Hesap açmadan|Beğenirsen/);
    const screenFile = readFileSync("src/components/native/first-run/native-first-run.tsx", "utf8");
    expect(screenFile).toContain('finish("/ornek")');
  });
});

describe("2. ilk adım yalnız saklanır; doğrulanmış hesapta başlar", () => {
  it("kayıt: biçim, yedi gün, saat payı; bozuk kayıt düşer", () => {
    expect(start.parseFirstRunStart(JSON.stringify({ source: "foto", savedAt: SAVED_AT }), SAVED_AT + 1000)).toEqual({ source: "foto", savedAt: SAVED_AT });
    expect(start.parseFirstRunStart(JSON.stringify({ source: "uçak", savedAt: SAVED_AT }), SAVED_AT)).toBeNull();
    expect(start.parseFirstRunStart(JSON.stringify({ source: "dosya", savedAt: SAVED_AT }), SAVED_AT + start.FIRST_RUN_START_TTL_MS + 1)).toBeNull();
    expect(start.parseFirstRunStart("{", SAVED_AT)).toBeNull();
    const kept = { source: "hazir" as const, savedAt: SAVED_AT };
    expect(start.startBelongsToAccount(kept, NEW_ACCOUNT)).toBe(true);
    expect(start.startBelongsToAccount(kept, OLD_ACCOUNT)).toBe(false);
    expect(start.startBelongsToAccount(kept, null)).toBe(false);
    for (const source of ["foto", "dosya", "hazir"] as const) {
      expect(start.verifyCopy(source).body).toContain("25 Kredi Hediye");
    }
    // Depo: süresi geçen kayıt okunurken silinir.
    saveFirstRunStart("foto", SAVED_AT);
    expect(readFirstRunStart(SAVED_AT + 1000)).toMatchObject({ source: "foto" });
    expect(readFirstRunStart(SAVED_AT + start.FIRST_RUN_START_TTL_MS + 1)).toBeNull();
    expect(window.localStorage.getItem(start.FIRST_RUN_START_KEY)).toBeNull();
  });

  it("doğrulanmamış hesapta iş başlamaz: doğrulama kartı; doğrulanınca hazır müfredat kendiliğinden açılır", async () => {
    saveFirstRunStart("hazir");
    reply.queue = [{ verified: false, createdAt: new Date(Date.now() + 60_000).toISOString() }];
    render(<NativeOnboarding steps={[3, 2]} fallback={[2]} onClose={() => undefined} />);
    expect(await screen.findByRole("heading", { name: "Hazır müfredatla başlıyoruz" })).toBeTruthy();
    // Seviye ve "ilk adımı şimdi at" sorulmaz: ikisi akışta verildi.
    expect(screen.queryByText("İlk adımı şimdi at")).toBeNull();
    expect(await screen.findByText("Önce e-postanı doğrula")).toBeTruthy();
    expect(push).not.toHaveBeenCalled();

    // Hâlâ doğrulanmamış: dürüst not.
    fireEvent.click(screen.getByRole("button", { name: start.VERIFY_ACTIONS.check }));
    expect(await screen.findByText(start.VERIFY_ACTIONS.stillUnverified)).toBeTruthy();

    reply.last = { verified: true, createdAt: reply.last.createdAt };
    fireEvent.click(screen.getByRole("button", { name: start.VERIFY_ACTIONS.check }));
    // Doğrulandı: bildirim izni sorulur (uygulamada henüz verilmedi), sonra kurulum açılır.
    expect(await screen.findByText("Hatırlatmaları açalım mı?")).toBeTruthy();
    await waitFor(() => expect(refreshSession).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "Şimdi değil" }));
    const href = firstStepPlan({ gradeLevel: "12. sınıf", goalText: "YKS hazırlık" }).curriculumHref;
    await waitFor(() => expect(push).toHaveBeenCalledWith(href));
    expect(readFirstRunStart()).toBeNull();
    expect(stored.get(NATIVE_ONBOARDING_KEY)).toBe("1");
  });

  it("fotoğraf: doğrulanmış hesapta kamera kendiliğinden açılır, sayfalar kuruluma taşınır", async () => {
    permission.state = "granted";
    saveFirstRunStart("foto");
    reply.last = { verified: true, createdAt: new Date(Date.now() + 60_000).toISOString() };
    render(<NativeOnboarding steps={[3]} onClose={() => undefined} />);
    expect(await screen.findByRole("heading", { name: "Notunun fotoğrafını çekelim" })).toBeTruthy();
    await waitFor(() => expect(takeNativePhoto).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/1 sayfa hazır/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Çalışma yolumu kur" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/deneme-sinavlari/olustur"));
    expect(holdGuestDocuments).toHaveBeenCalledWith([photo]);
    expect(readFirstRunStart()).toBeNull();
    // Kamera yalnız bir kez kendiliğinden açılır.
    expect(takeNativePhoto).toHaveBeenCalledTimes(1);
  });

  it("K083 · kamera reddinden sonra yeniden açılış izin istemez, aynı adımdan PDF seçilir", async () => {
    permission.state = "granted";
    const savedAt = Date.now() - 60_000;
    saveFirstRunStart("foto", savedAt);
    reply.last = { verified: true, createdAt: new Date().toISOString() };
    takeNativePhoto.mockResolvedValue({ error: "permission" });
    const first = render(<NativeOnboarding steps={[3]} onClose={() => undefined} />);
    await waitFor(() => expect(takeNativePhoto).toHaveBeenCalledTimes(1));
    first.unmount();
    const second = render(<NativeOnboarding steps={[3]} onClose={() => undefined} />);
    await screen.findByRole("button", { name: /Galeriden ekle/ });
    expect(takeNativePhoto).toHaveBeenCalledTimes(1);
    expect(readFirstRunStart()).toMatchObject({ source: "foto", savedAt });
    expect(holdGuestDocuments).not.toHaveBeenCalled();
    const input = second.container.querySelector<HTMLInputElement>("input[data-first-run-file]")!;
    const open = vi.spyOn(input, "click");
    expect(input.accept).toContain(".pdf");
    fireEvent.click(screen.getByRole("button", { name: "Dosya seç" }));
    expect(open).toHaveBeenCalledOnce();
    const pdf = new File(["%PDF"], "notlar.pdf", { type: "application/pdf" });
    fireEvent.change(input, { target: { files: [pdf] } });
    await waitFor(() => expect(push).toHaveBeenCalledWith("/deneme-sinavlari/olustur"));
    expect(holdGuestDocuments).toHaveBeenCalledExactlyOnceWith([pdf]);
    expect(takeNativePhoto).toHaveBeenCalledTimes(1);
    expect(readFirstRunStart()).toBeNull();
  });

  it("K083 · açık kamera isteğini çoğaltmaz, izin reddinden sonra elle yeniden açılır", async () => {
    permission.state = "granted";
    saveFirstRunStart("foto");
    reply.last = { verified: true, createdAt: new Date().toISOString() };
    let deny!: () => void;
    takeNativePhoto.mockImplementationOnce(() => new Promise(resolve => {
      deny = () => resolve({ error: "permission" });
    }));
    render(<NativeOnboarding steps={[3]} onClose={() => undefined} />);
    const camera = await screen.findByRole("button", { name: /Fotoğraf çek/ });
    fireEvent.click(camera);
    expect(takeNativePhoto).toHaveBeenCalledOnce();
    await act(async () => deny());
    fireEvent.click(camera);
    expect(await screen.findByText(/1 sayfa hazır/)).toBeTruthy();
    expect(takeNativePhoto).toHaveBeenCalledTimes(2);
  });

  it("dosya: seçici dokunuşsuz açılmaz; seçilen dosya kuruluma taşınır", async () => {
    permission.state = "granted";
    saveFirstRunStart("dosya");
    reply.last = { verified: true, createdAt: new Date(Date.now() + 60_000).toISOString() };
    const { container } = render(<NativeOnboarding steps={[3]} onClose={() => undefined} />);
    expect(await screen.findByRole("heading", { name: "Notunu yükleyelim" })).toBeTruthy();
    await act(async () => undefined);
    expect(takeNativePhoto).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    const input = container.querySelector<HTMLInputElement>("input[data-first-run-file]")!;
    expect(input.accept).toContain(".pdf");
    const pdf = new File([new Uint8Array([37, 80, 68, 70])], "notlar.pdf", { type: "application/pdf" });
    fireEvent.change(input, { target: { files: [pdf] } });
    await waitFor(() => expect(push).toHaveBeenCalledWith("/deneme-sinavlari/olustur"));
    expect(holdGuestDocuments).toHaveBeenCalledWith([pdf]);
  });

  it("seçimden önce açılmış hesap (aynı telefonda başkası) bu seçimi görmez; kayıt silinir", async () => {
    saveFirstRunStart("foto");
    reply.last = { verified: true, createdAt: OLD_ACCOUNT };
    // Kapı yedek adımları hesaplar; bu hesapta profil boş olsaydı seviye sorulurdu.
    render(<NativeOnboarding steps={[3, 2]} fallback={[0, 1, 2]} onClose={() => undefined} />);
    expect(await screen.findByText("Hangi sınava hazırlanıyorsun?")).toBeTruthy();
    await waitFor(() => expect(readFirstRunStart()).toBeNull());
    expect(takeNativePhoto).not.toHaveBeenCalled();
  });

  it("'Sonra' seçimi bekletir: açılış bitmiş olsa da sonraki açılışta yalnız ilk adım açılır", async () => {
    saveFirstRunStart("hazir");
    reply.last = { verified: false, createdAt: new Date(Date.now() + 60_000).toISOString() };
    const view = render(<NativeOnboardingGate />);
    expect(await screen.findByText("Önce e-postanı doğrula")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: start.VERIFY_ACTIONS.later }));
    await waitFor(() => expect(stored.get(NATIVE_ONBOARDING_KEY)).toBe("1"));
    expect(readFirstRunStart()).toMatchObject({ source: "hazir" });
    view.unmount();

    render(<NativeOnboardingGate />);
    expect(await screen.findByRole("heading", { name: "Hazır müfredatla başlıyoruz" })).toBeTruthy();
    // Yalnız ilk adım: adım çizgisi yok, seviye sorusu yok.
    expect(document.querySelector(".cx-nob-progress")).toBeNull();
    expect(screen.queryByText("Hangi sınava hazırlanıyorsun?")).toBeNull();
  });

  it("uç: doğrulama durumu ve hesap tarihi döner (doğrulanmamış bayrak, okunamayan kullanıcı)", async () => {
    const { GET } = await import("@/app/api/app/onboarding/route");
    const cases: [unknown, boolean, string | null][] = [
      [{ data: { user: { app_metadata: { email_unverified: true }, created_at: NEW_ACCOUNT } } }, false, NEW_ACCOUNT],
      [{ data: { user: { app_metadata: {}, created_at: NEW_ACCOUNT } } }, true, NEW_ACCOUNT],
      [{ data: { user: null } }, false, null],
    ];
    for (const [user, verified, createdAt] of cases) {
      guard.user = user;
      const body = (await (await GET(new Request("http://localhost/api/app/onboarding"))).json()) as { verified: boolean; createdAt: string | null };
      expect(body).toMatchObject({ verified, createdAt, gradeLevel: "12. sınıf", learningGoal: "YKS hazırlık", firstName: "Elif" });
    }
  });
});

describe("5. karşılamadaki gri satır okunur", () => {
  it("kurdelenin üstünde açık arduvaz ton; beyaz satırla sıra korunur", () => {
    const css = readFileSync("src/styles/first-run.css", "utf8").replace(/\s+/g, " ");
    expect(css).toMatch(/\.cpfr\.a-hero \.h1 \.g \{ color: #cbd5e1;/);
    // Öbür ekranlardaki gri satır aynen.
    expect(css).toMatch(/\.cpfr \.h1 \.g \{ color: #85858f; \}/);
  });
});
