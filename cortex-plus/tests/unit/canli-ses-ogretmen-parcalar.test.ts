import { existsSync, readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

vi.mock("server-only", () => ({}));

import { boardCardMarkdown, sanitizeBoardCard } from "@/lib/tutor/realtime/board-cards";
import { composeSavedTurns, conversationTitleFrom, sanitizeTurns } from "@/lib/tutor/realtime/transcript";
import { buildVoiceInstructions, plainHistoryText, VOICE_HEARING_RULE, voiceGreeting } from "@/lib/tutor/realtime-instructions";
import { TOPIC_FREEDOM_RULE } from "@/lib/teacher/topic-freedom";
import { readVoiceBalance, resolveRealtimeAccess } from "@/lib/tutor/realtime/access";
import { realtimeFixtureEnabled, parseFixtureAccess } from "@/lib/tutor/realtime/fixture";
import { BOARD_BODY_MAX, BOARD_TITLE_MAX } from "@/lib/tutor/realtime/config";
import { ACTION_LABELS } from "@/lib/admin/labels";
import { STALE_REFUND_ACTION_CODES } from "@/lib/credits/service";

const read = (path: string) => readFileSync(path, "utf8");

describe("tahta kartı süzgeci", () => {
  it("geçerli kartlar; tür, boş metin ve sınır", () => {
    expect(sanitizeBoardCard({ kind: "formula", title: " Alan ", body: "$$A = \\pi r^2$$" })).toEqual({
      kind: "formula",
      title: "Alan",
      body: "$A = \\pi r^2$",
    });
    expect(sanitizeBoardCard({ kind: "concept", title: "Hipotenüs", body: "Dik açının karşısındaki kenar." })).toMatchObject({ kind: "concept" });
    expect(sanitizeBoardCard({ kind: "html", title: "x", body: "y" })).toBeNull();
    expect(sanitizeBoardCard({ kind: "concept", title: "   ", body: "y" })).toBeNull();
    expect(sanitizeBoardCard({ kind: "concept", title: "x", body: "" })).toBeNull();
    expect(sanitizeBoardCard({ kind: "formula", title: "x", body: "$ a $ b $" })).toBeNull();
    const long = sanitizeBoardCard({ kind: "concept", title: "a".repeat(200), body: "b".repeat(900) })!;
    expect(long.title.length).toBeLessThanOrEqual(BOARD_TITLE_MAX);
    expect(long.body.length).toBeLessThanOrEqual(BOARD_BODY_MAX);
    // Formül kısaltılmaz (bozulmasın): sınırı aşan atılır.
    expect(sanitizeBoardCard({ kind: "formula", title: "x", body: `$${"a+".repeat(300)}b$` })).toBeNull();
  });

  it("kontrol ve görünmez karakterler düşer; HTML ekranda kaçışla çizilir (ham basılmaz)", () => {
    const card = sanitizeBoardCard({ kind: "concept", title: `Ba${String.fromCharCode(0x200b)}şlık${String.fromCharCode(7)}`, body: "<img src=x onerror=alert(1)>" })!;
    expect(card.title).toBe("Başlık");
    const component = read("src/components/chat/realtime/realtime-board-card.tsx");
    expect(component).not.toContain("dangerouslySetInnerHTML");
    // Ortak akademik metin katmanı (#766): formül UnicodeFormulaText, metin RichBody (ham _ ^ $ görünmez).
    expect(component).toContain("UnicodeFormulaText");
    expect(component).toContain("RichBody");
  });

  it("üç tür kart (formül, kavram, özet); bilinmeyen tür reddedilir", () => {
    for (const kind of ["formula", "concept", "summary"]) {
      expect(sanitizeBoardCard({ kind, title: "Başlık", body: kind === "formula" ? "$x=1$" : "Kısa metin." }), kind).toMatchObject({ kind });
    }
    expect(sanitizeBoardCard({ kind: "tool", title: "x", body: "y" })).toBeNull();
  });

  it("sohbete kayıt biçimi: formül kartı ve kilit bilgi", () => {
    expect(boardCardMarkdown({ kind: "formula", title: "Alan", body: "$A=\\pi r^2$" })).toBe("**Alan**\n\n$$A=\\pi r^2$$");
    expect(boardCardMarkdown({ kind: "concept", title: "Hipotenüs", body: "En uzun kenar." })).toBe("==Hipotenüs==: En uzun kenar.");
  });
});

describe("konuşmanın sohbete kaydı", () => {
  it("art arda aynı rol birleşir; boş ve geçersiz satırlar düşer", () => {
    expect(sanitizeTurns([{ role: "user", text: " a " }, { role: "x", text: "b" }, { role: "assistant", text: "" }, null])).toEqual([
      { role: "user", text: "a" },
    ]);
    const messages = composeSavedTurns(
      [
        { role: "assistant", text: "Bir." },
        { role: "assistant", text: "İki." },
        { role: "user", text: "Soru" },
      ],
      [],
    );
    expect(messages).toEqual([
      { role: "assistant", content: "Bir.\n\nİki." },
      { role: "user", content: "Soru" },
    ]);
  });

  it("kart öğrenci satırını gösteriyorsa sonraki öğretmen mesajına; hiç yoksa sona", () => {
    const messages = composeSavedTurns(
      [
        { role: "user", text: "Soru" },
        { role: "assistant", text: "Cevap" },
      ],
      [
        { kind: "concept", title: "Terim", body: "Tanım.", afterTurn: 0 },
        { kind: "concept", title: "Son", body: "Sonda." },
      ],
    );
    expect(messages[1]!.content).toBe("Cevap\n\n==Terim==: Tanım.\n\n==Son==: Sonda.");
  });

  it("başlık öğrencinin ilk cümlesinden; yoksa yedek ad", () => {
    expect(conversationTitleFrom([{ role: "user", content: "Kesirleri anlatır mısın? Bir de örnek ver." }])).toBe("Sesli görüşme · Kesirleri anlatır mısın?");
    expect(conversationTitleFrom([{ role: "assistant", content: "Merhaba" }])).toBe("Sesli görüşme");
  });
});

describe("yönerge (yazı tabanlı ses motoru)", () => {
  it("konu-tarafsız: kural en başta; hazırlık yalnız son satırda pasif bilgi; ruh hali yalnız ton", () => {
    const text = buildVoiceInstructions({ prep: { title: "**Seçili** hazırlık", daysLeft: 12 }, mood: null });
    expect(text.startsWith(TOPIC_FREEDOM_RULE)).toBe(true);
    const last = text.split("\n\n").at(-1)!;
    expect(last).toContain("PASİF BİLGİ (yalnız öğrenci bu bağlamdan söz ederse kullan)");
    expect(last).toContain("«Seçili hazırlık», sınava 12 gün");
    expect(text).toContain(VOICE_HEARING_RULE);
    expect(text).toContain("[[tahta|formula|");
    expect(text).not.toContain("tahtaya_yaz");
    expect(buildVoiceInstructions({ prep: null, mood: null })).not.toContain("PASİF BİLGİ");
  });

  it("iç sistem adı sızmaz; geçmiş metni düz yazı olur", () => {
    const text = buildVoiceInstructions({ prep: { title: "Hazırlık", daysLeft: null }, mood: null });
    for (const internal of ["exam_prep", "mistake_entries", "ai_usage", "teacher.v2", "credit", "supabase", "REALTIME_", "tutor_"]) {
      expect(text, internal).not.toContain(internal);
    }
    expect(plainHistoryText("**a** ==b== `c` # d")).toBe("a b c d");
  });

  it("açılış selamı modelsiz: ad varsa adıyla, yoksa ad uydurmadan; konu önermez", () => {
    expect(voiceGreeting("Ada")).toBe("Merhaba Ada! Seni dinliyorum, ne sormak istersin?");
    expect(voiceGreeting(null)).toBe("Merhaba! Seni dinliyorum, ne sormak istersin?");
  });
});

describe("kullanım kaydı", () => {
  it("eski sesten-sese modelin fiyat göçü tarihî kayıt olarak duruyor (yalnız ekler)", () => {
    const sql = read("supabase/migrations/20261121170000_realtime_voice_minute.sql");
    expect(sql).toContain("UYGULANDI: 21 Kasım 2026");
    expect(sql).toContain("('REALTIME_VOICE_MINUTE', 60,");
    expect(sql.match(/ON CONFLICT \([a-z_]+\) DO NOTHING/g)).toHaveLength(2);
    expect(sql).not.toMatch(/\b(UPDATE|DELETE|DROP|ALTER|CREATE)\b/);
  });

  it("yeni motorun modelleri fiyat tablosunda (kokpit gideri sayabilsin)", () => {
    const prices = ["20260914120000_seed_ai_model_prices.sql", "20261121230000_gpt4o_transcribe_price.sql", "20261019130000_audio_credit_15.sql", "20261002100000_gpt6_luna_price.sql"]
      .map((file) => read(`supabase/migrations/${file}`))
      .join("\n");
    for (const model of ["gpt-4o-transcribe", "gpt-4o-mini-transcribe", "gpt-4o-mini-tts", "gpt-6-luna"]) expect(prices, model).toContain(`'${model}'`);
  });

  it("yönetim etiketi Türkçe; dakika kaydı takılı ayırma temizliğinde", () => {
    expect(ACTION_LABELS.REALTIME_VOICE_MINUTE).toMatch(/Canlı sesli öğretmen/);
    expect(ACTION_LABELS.REALTIME_VOICE).toBe("Canlı sesli öğretmen");
    expect(ACTION_LABELS.REALTIME_VOICE_TRIAL).toMatch(/deneme/);
    expect(STALE_REFUND_ACTION_CODES).toContain("REALTIME_VOICE_MINUTE");
  });
});

describe("eski sesten-sese (Realtime) motor yok", () => {
  it("motor dosyaları silindi; aktif yolda realtime modeli, WebRTC ya da SDP yok", () => {
    for (const gone of ["engine.ts", "openai-call.ts", "usage.ts"]) {
      expect(existsSync(`src/lib/tutor/realtime/${gone}`), gone).toBe(false);
    }
    const files = readdirSync("src/lib/tutor/realtime")
      .filter((file) => file.endsWith(".ts"))
      .map((file) => `src/lib/tutor/realtime/${file}`)
      .concat([
        "src/lib/tutor/realtime-instructions.ts",
        "src/components/chat/realtime/realtime-voice-bar.tsx",
        "src/app/api/tutor/realtime-session/route.ts",
        "src/app/api/tutor/realtime-session/turn/route.ts",
      ]);
    for (const file of files) {
      const source = read(file);
      expect(source, file).not.toMatch(/gpt-realtime|RTCPeerConnection|createDataChannel|\/v1\/realtime|realtime\/calls|"sdp"|sdp:/);
    }
  });
});

describe("erişim (Merkezi Kredi, 3 Aralık 2026): paket kilidi yok", () => {
  it("kurucu muaf, öbür herkes kredisiyle ('paid'); Plus kapısı ve ücretsiz deneme yok", async () => {
    vi.resetModules();
    const exempt = { value: false };
    vi.doMock("@/lib/billing/free-preview", () => ({ billingExempt: vi.fn(async () => exempt.value) }));
    const fresh = await import("@/lib/tutor/realtime/access");
    const service = {} as SupabaseClient;
    expect(await fresh.resolveRealtimeAccess(service, "u")).toEqual({ kind: "paid" });
    exempt.value = true;
    expect(await fresh.resolveRealtimeAccess(service, "u")).toEqual({ kind: "founder" });
    vi.doUnmock("@/lib/billing/free-preview");
    vi.resetModules();
    expect(typeof resolveRealtimeAccess).toBe("function");
    // Erişim kararı paket okumaz; Plus kapısı ve deneme kaydı kodda yok.
    const source = read("src/lib/tutor/realtime/access.ts");
    expect(source).not.toMatch(/getUserEntitlements|claimTrial|REALTIME_VOICE_TRIAL/);
    expect(source).not.toContain('kind: "plus_required"');
  });

  it("bakiye cüzdanın iki havuzundan (Paket + Ek Kredi); okunamazsa null", async () => {
    const wallet = { period_credits: 10, period_credits_total: 600, period_expires_at: null, bonus_topup_credits: 7, welcome_credits_granted_at: null };
    const chain = {
      select: () => chain,
      eq: () => chain,
      maybeSingle: async () => ({ data: wallet, error: null }),
    };
    const service = { from: () => chain } as unknown as SupabaseClient;
    expect(await readVoiceBalance(service, "u")).toBe(17);
    const broken = {
      from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: { code: "x" } }) }) }) }),
    } as unknown as SupabaseClient;
    expect(await readVoiceBalance(broken, "u")).toBeNull();
  });
});

describe("fikstür ucu üretimde kapalı", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("yalnız E2E_FIXTURE=1 ve üretim dışı", () => {
    expect(realtimeFixtureEnabled({ E2E_FIXTURE: "1", NODE_ENV: "development" })).toBe(true);
    expect(realtimeFixtureEnabled({ NODE_ENV: "development" })).toBe(false);
    expect(realtimeFixtureEnabled({ E2E_FIXTURE: "1", NODE_ENV: "production" })).toBe(false);
    expect(realtimeFixtureEnabled({ E2E_FIXTURE: "1", NODE_ENV: "development", VERCEL_ENV: "production" })).toBe(false);
    expect(parseFixtureAccess("paid-cedar")).toEqual({ access: "paid", voice: "cedar" });
    expect(parseFixtureAccess("broke")).toEqual({ access: "broke", voice: null });
    // Ücretsiz deneme yolu kalktı (Merkezi Kredi, 3 Aralık 2026).
    expect(parseFixtureAccess("trial")).toBeNull();
    expect(parseFixtureAccess("admin")).toBeNull();
  });

  it("üretimde uçlar 404 (OpenAI'ye istek yok)", async () => {
    vi.stubEnv("E2E_FIXTURE", "1");
    vi.stubEnv("NODE_ENV", "production");
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const { POST } = await import("@/app/api/e2e/realtime-session/[access]/route");
    const response = await POST(new Request("http://x/api/e2e/realtime-session/paid", { method: "POST", body: "{}" }), {
      params: Promise.resolve({ access: "paid" }),
    });
    expect(response.status).toBe(404);
    const connected = await import("@/app/api/e2e/realtime-session/[access]/connected/route");
    expect((await connected.POST(new Request("http://x", { method: "POST", body: "{}" }), { params: Promise.resolve({ access: "paid" }) })).status).toBe(404);
    const tick = await import("@/app/api/e2e/realtime-session/[access]/tick/route");
    expect((await tick.POST(new Request("http://x", { method: "POST", body: "{}" }), { params: Promise.resolve({ access: "paid" }) })).status).toBe(404);
    const end = await import("@/app/api/e2e/realtime-session/[access]/end/route");
    expect((await end.POST(new Request("http://x", { method: "POST", body: "{}" }), { params: Promise.resolve({ access: "paid" }) })).status).toBe(404);
    expect((await end.GET()).status).toBe(404);
    const turn = await import("@/app/api/e2e/realtime-session/[access]/turn/route");
    expect((await turn.POST(new Request("http://x", { method: "POST", body: "{}" }), { params: Promise.resolve({ access: "paid" }) })).status).toBe(404);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("fikstür sayfası da E2E_FIXTURE ister", () => {
    expect(read("src/app/e2e/sesli-ders/page.tsx")).toContain("if (!e2eFixturesEnabled()) notFound();");
  });
});
