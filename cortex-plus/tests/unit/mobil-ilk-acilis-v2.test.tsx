// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

/*
  Mobil ilk açılış akışı (v2: 6 Aralık 2026; 12 adım: 10 Aralık 2026): karşılamadan "Planımı kaydet"e 12 adım.
  Görünüm, yazı tipleri ve geçişler onaylanan kurdele tasarımından; tanışma ve "hepsi bu kadar" ara ekranları kalktı,
  sınava kalan süre ile zorlandığın dersler tek ekranda, plan kuruluyor plan adımının girişi.
  - Kurallar saf (`first-run.ts`): zorunlu seçim, atlanabilir adımlar, geri, hedef değişince sıfırlama, dakika dağılımı,
    saat → hatırlatma saati, cevapların kayıttaki bildiğimiz değerlere eşlemesi.
  - Ekran yalnız uygulamada, cihaz başına bir kez; eski karşılamayı görmüş cihaz yeniden görmez.
  - "Planını kaydet" ve "Giriş yap" sayfaları tasarımdaki gibi Apple / Google / e-posta düğmeleriyle. Kayıt sayfanın
    içinde biter (10 Aralık 2026, PR-2): yaş beyanı ve iki okumalı onay sayfada; eksik onay vurgulanır, düğme çalışmaz.
    Apple / Google yükü bırakıp sistemin güvenli penceresini `/kayit/tamamla` dönüşüyle açar; e-posta sayfanın içinde
    hesap açar ve öğrenciyi doğrudan ana ekrana götürür.
  - Geçiş süreleri ve eğrileri stil dosyasında sabit (onaylanan tasarımın ölçüleri).
*/

const native = vi.hoisted(() => ({ value: true, platform: "ios" as "ios" | "android" }));
const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), pathname: "/kayit" }));
const signup = vi.hoisted(() => ({ complete: vi.fn<(payload: unknown) => Promise<{ ok: true; redirectTo: string }>>().mockResolvedValue({ ok: true, redirectTo: "/ogretmen" }) }));
const haptic = vi.hoisted(() => vi.fn(async () => undefined));
const mobile = vi.hoisted(() => ({
  nativeOAuth: true as boolean | null,
  firstRunShort: false,
  providers: { google: true, apple: true } as { google: boolean; apple: boolean } | null,
}));
const oauth = vi.hoisted(() => ({ start: vi.fn(async () => "opened" as string) }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => undefined, push: nav.push, replace: nav.replace }),
  usePathname: () => nav.pathname,
}));
vi.mock("@/lib/platform/native", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/platform/native")>();
  return { ...actual, isNativeApp: () => native.value, getNativePlatform: () => (native.value ? native.platform : "web"), triggerHaptic: haptic };
});
vi.mock("@/components/native/first-run/first-run-fonts", () => ({ FIRST_RUN_FONT_CLASS: "fr-fonts" }));
vi.mock("@/lib/platform/mobile-config-client", () => ({
  loadMobileConfig: async () =>
    mobile.nativeOAuth === null ? null : { nativeOAuth: mobile.nativeOAuth, providers: mobile.providers, firstRunShort: mobile.firstRunShort },
}));
vi.mock("@/lib/platform/native-auth", () => ({ startNativeOAuth: oauth.start }));
const auth = vi.hoisted(() => ({ signInWithPassword: vi.fn(async () => ({ error: null as null | { message: string } })) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth: { signInWithPassword: auth.signInWithPassword } }) }));
vi.mock("@/app/kayit/actions", () => ({ completeSignup: signup.complete }));

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  native.value = true;
  native.platform = "ios";
  nav.pathname = "/kayit";
  mobile.nativeOAuth = true;
  mobile.firstRunShort = false;
  mobile.providers = { google: true, apple: true };
  window.localStorage.clear();
  window.history.replaceState(null, "", "/");
});

describe("kurallar (saf)", async () => {
  const fr = await import("@/lib/platform/first-run");
  const { GRADE_OPTIONS, GOAL_OPTIONS } = await import("@/lib/parity/signup");
  const { STUDY_SLOTS } = await import("@/lib/notifications/schedule");

  it("on iki adım: sıra sabit; zorunlu seçim yapılmadan ana düğme kapalı; atlanabilir adımlar listeli", () => {
    expect(fr.STEP_COUNT).toBe(12);
    expect(Object.values(fr.STEP)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(Object.keys(fr.STEP)).toEqual(["welcome", "name", "goal", "detail", "focus", "demo", "minutes", "commit", "time", "style", "source", "ready"]);
    const empty = fr.EMPTY_ANSWERS;
    for (const step of [fr.STEP.name, fr.STEP.goal, fr.STEP.detail, fr.STEP.focus, fr.STEP.demo, fr.STEP.source]) {
      expect(fr.nextBlocked(step, empty), `adım ${step}`).toBe(true);
    }
    for (const step of [fr.STEP.welcome, fr.STEP.minutes, fr.STEP.time, fr.STEP.style, fr.STEP.ready]) {
      expect(fr.nextBlocked(step, empty), `adım ${step}`).toBe(false);
    }
    expect(fr.nextBlocked(fr.STEP.name, { ...empty, name: "E" })).toBe(true);
    expect(fr.nextBlocked(fr.STEP.name, { ...empty, name: "Elif" })).toBe(false);
    // Odak ekranı: sınav tarihi seçilince açılır; dersler isteğe bağlı ve düğmede sayılır.
    expect(fr.nextBlocked(fr.STEP.focus, { ...empty, subjects: ["Fizik"] })).toBe(true);
    expect(fr.nextBlocked(fr.STEP.focus, { ...empty, examDate: "ay" })).toBe(false);
    expect(fr.focusCtaLabel({ ...empty, subjects: ["Fizik", "Kimya"] })).toBe("Devam · 2 ders");
    expect(fr.focusCtaLabel(empty)).toBe("Devam");
    expect([...fr.SKIPPABLE].sort((a, b) => a - b)).toEqual([fr.STEP.focus, fr.STEP.demo, fr.STEP.source]);
    // Ad, hedef ve sınıf atlanamaz: kayıt sihirbazının ön dolumu bunlara dayanır.
    for (const step of [fr.STEP.name, fr.STEP.goal, fr.STEP.detail]) expect(fr.SKIPPABLE).not.toContain(step);
  });

  it("geri: ilk ekranda ve plan adımında geri yok; plan adımına kurdele perdesiyle girilir", () => {
    expect(fr.previousStep(fr.STEP.welcome)).toBeNull();
    expect(fr.previousStep(fr.STEP.name)).toBe(fr.STEP.welcome);
    expect(fr.previousStep(fr.STEP.goal)).toBe(fr.STEP.name);
    expect(fr.previousStep(fr.STEP.focus)).toBe(fr.STEP.detail);
    expect(fr.previousStep(fr.STEP.time)).toBe(fr.STEP.commit);
    expect(fr.previousStep(fr.STEP.source)).toBe(fr.STEP.style);
    expect(fr.previousStep(fr.STEP.ready)).toBeNull();
    expect([...fr.WIPE_INTO]).toEqual([fr.STEP.ready]);
  });

  it("ad ekranındaki öğretmen baloncuğu adı yazılınca tanışır (tanışma ekranının yerine)", () => {
    expect(fr.teacherGreeting("")).toBe("Merhaba! Ben senin özel öğretmeninim. Notunu getir, birlikte çözelim.");
    expect(fr.teacherGreeting("e")).toBe("Merhaba! Ben senin özel öğretmeninim. Notunu getir, birlikte çözelim.");
    expect(fr.teacherGreeting(" elif ")).toBe("Merhaba Elif, tanıştığımıza sevindim. Planını birlikte kuralım, bir dakika sürer.");
  });

  it("hedef değişince ayrıntı ve dersler sıfırlanır; aynı hedefte kalır", () => {
    const before = { ...fr.EMPTY_ANSWERS, goal: "okul" as const, detail: "s11", subjects: ["Fizik"] };
    expect(fr.withGoal(before, "okul")).toBe(before);
    expect(fr.withGoal(before, "uni")).toMatchObject({ goal: "uni", detail: "", subjects: [] });
    expect(fr.subjectsFor("uni").map((item) => item.title)).toContain("Anatomi");
    expect(fr.subjectsFor("okul").map((item) => item.title)).toContain("Felsefe");
    expect(fr.subjectsFor("yks")).toBe(fr.subjectsFor("okul"));
    expect(fr.subjectsFor("akad").map((item) => item.title)).toContain("Genel Yetenek");
  });

  it("her ayrıntı kayıttaki sınıf ve hedef değerine yazılır (yeni alan yok)", () => {
    const goals = GOAL_OPTIONS.map((goal) => goal.label);
    for (const goal of fr.GOALS) {
      if (goal.id === "genel") {
        expect(fr.DETAILS.genel).toEqual([]);
        continue;
      }
      expect(fr.DETAILS[goal.id].length).toBeGreaterThan(0);
      for (const detail of fr.DETAILS[goal.id]) {
        // TYT / AYT seçeneklerinde sınıf bilinmez: sihirbaz sınıfı kendi adımında sorar.
        if (detail.gradeLevel) expect(GRADE_OPTIONS, `${goal.id}/${detail.id}`).toContain(detail.gradeLevel);
        expect(goals, `${goal.id}/${detail.id}`).toContain(detail.learningGoal);
      }
    }
    const preset = fr.signupPresetFrom({ ...fr.EMPTY_ANSWERS, name: " elif ", goal: "okul", detail: "s12", subjects: ["Anatomi", "Fizik"], style: "sokr" });
    expect(preset).toEqual({ fullName: "elif", gradeLevel: "12. sınıf", learningGoal: "Okul sınavları", focusSubject: "Fizik", tutorStyle: "hints_first" });
    expect(fr.signupPresetFrom({ ...fr.EMPTY_ANSWERS, goal: "yks", detail: "tyt" })).toMatchObject({ gradeLevel: undefined, learningGoal: "YKS hazırlık" });
    expect(fr.signupPresetFrom({ ...fr.EMPTY_ANSWERS, goal: "yks", detail: "lgs" })).toMatchObject({ gradeLevel: "8. sınıf", learningGoal: "LGS hazırlık" });
    expect(fr.STYLES.map((style) => style.tutorStyle)).toEqual(["hints_first", "step_by_step", "direct_solve"]);
  });

  it("halka: 5 dakikalık adım, 5–120; uçta sarmaz; örnek günün toplamı seçilen dakikadır", () => {
    expect(fr.minutesFromAngle(0.375, 30, true)).toBe(45);
    expect(fr.minutesFromAngle(0.02, 115, true)).toBe(fr.MINUTES_MAX);
    expect(fr.minutesFromAngle(0.98, 10, true)).toBe(fr.MINUTES_MIN);
    expect(fr.minutesFromAngle(0, 60, false)).toBe(fr.MINUTES_MIN);
    for (let minutes = fr.MINUTES_MIN; minutes <= fr.MINUTES_MAX; minutes += fr.MINUTES_STEP) {
      const parts = fr.dayParts(minutes);
      expect(parts.reduce((sum, part) => sum + part.minutes, 0), `${minutes} dk`).toBe(minutes);
      expect(parts.every((part) => part.minutes >= 0)).toBe(true);
    }
    expect(fr.durationLabel(45 * 7)).toBe("5 sa 15 dk");
    expect(fr.durationLabel(60)).toBe("1 sa");
    expect(fr.minutesReaction(45).text).toBe("Tam kıvamında");
  });

  it("saat: etiket ve aralık; hatırlatma saati yalnız ürünün saatlerinden birine yazılır", () => {
    expect(fr.hourRange(18)).toBe("18:00 – 21:00");
    expect(fr.hourRange(21)).toBe("21:00 – 00:00");
    expect(fr.daySlots("okul")[fr.slotIndex(15)].title).toBe("Okul çıkışı");
    expect(fr.daySlots("uni")[fr.slotIndex(15)].title).toBe("İkindi");
    const hours = STUDY_SLOTS.map((slot) => slot.hour as number);
    for (let start = fr.HOUR_MIN; start <= fr.HOUR_MAX; start += 0.5) {
      const hour = fr.reminderHourFor(start);
      if (hour !== null) {
        expect(hours).toContain(hour);
        const slot = STUDY_SLOTS.find((item) => item.hour === hour)!;
        const at = slot.hour + slot.minute / 60;
        expect(at >= start && at < start + fr.WINDOW_HOURS, `başlangıç ${start}`).toBe(true);
      }
    }
    expect(fr.reminderHourFor(18)).toBe(19);
    expect(fr.reminderHourFor(7)).toBeNull();
  });

  it("metinler ve seçenekler: tasarımdan; 10 Aralık 2026'da değişenler kredi modeline ve 12 adıma göre", () => {
    expect(fr.GOALS.map((goal) => [goal.title, goal.hint])).toEqual([
      ["Lise & Yazılı", "9–12. sınıf · dönem yazılıları"],
      ["YKS & LGS Kampı", "TYT · AYT · LGS"],
      ["Üniversite Vize & Final", "Ders slaytların ve çıkmış sorular"],
      ["KPSS · TUS · DUS · ALES", "DGS · YDS · dosya yüklemeden başla"],
      ["Bir konu öğrenmek istiyorum", "Sınavsız, kendi hızımda"],
    ]);
    expect(fr.DETAILS.okul.map((item) => item.title)).toEqual(["9. sınıf", "10. sınıf", "11. sınıf", "12. sınıf"]);
    expect(fr.DETAILS.yks.map((item) => item.title)).toEqual(["TYT", "AYT Sayısal", "AYT Eşit Ağırlık", "AYT Sözel", "LGS"]);
    expect(fr.DETAILS.uni.map((item) => item.title)).toEqual(["Tıp", "Mühendislik", "Hukuk", "İİBF", "Eğitim", "Diğer"]);
    expect(fr.DETAILS.akad.map((item) => item.title)).toEqual(["KPSS", "TUS", "DUS", "ALES", "DGS", "YDS"]);
    expect(fr.DETAIL_HEADLINE).toEqual({
      okul: "~Kaçıncı/*sınıftasın?*",
      yks: "~Hangi sınava/*giriyorsun?*",
      uni: "~Hangi/*bölümdesin?*",
      akad: "~Hangi sınava/*giriyorsun?*",
    });
    expect(fr.subFor(fr.STEP.detail, { ...fr.EMPTY_ANSWERS, goal: "uni" })).toBe("Konuları tam buna göre açarız.");
    expect(fr.subjectsFor("okul").map((item) => item.title)).toEqual(["Matematik", "Fizik", "Kimya", "Biyoloji", "Edebiyat", "Tarih", "Coğrafya", "İngilizce", "Felsefe", "Diğer"]);
    expect(fr.subjectsFor("uni").map((item) => item.title)).toEqual(["Anatomi", "Fizyoloji", "Biyokimya", "Kalkülüs", "Fizik", "İstatistik", "Hukuk", "İktisat", "Muhasebe", "Diğer"]);
    expect(fr.SUBS).toEqual({
      [fr.STEP.name]: "Öğretmenin seni adınla çağıracak.",
      [fr.STEP.goal]: "Bir konu seçebilir veya sınava hazırlanabilirsin.",
      [fr.STEP.focus]: "Planı kalan güne sığdırır, zor dersi öne alırız.",
      [fr.STEP.minutes]: "Halkayı sürükle. Küçük başla, düzenli gel.",
      [fr.STEP.commit]: "Plan, günün her dakikasını bir işe bağlar.",
      [fr.STEP.time]: "Şeridi sürükle, çalışma saatini seç.",
      // 10 Aralık 2026 (PR-3): 10. adım öğretmen karakterini seçer.
      [fr.STEP.style]: "Sesini dinle, sana uyanı seç. İstediğin an değiştirirsin.",
      [fr.STEP.source]: "Seçimini saklarız. Hesabın açılıp doğrulanınca ilk dersin bununla başlar.",
    });
    expect(fr.headlineFor(fr.STEP.focus, fr.EMPTY_ANSWERS)).toBe("~Sınavın ne zaman,/hangi ders *zor?*");
    expect(fr.SOURCES.map((item) => item.hint)).toEqual(["Defterin ya da takıldığın soru", "PDF, PPTX, DOCX · 80+ sayfa olur", "Dosya yüklemeden tek dokunuşla"]);
    expect(fr.COPY.start).toBe("25 Kredi Hediye · Hemen Başla");
    expect(`${fr.COPY.sampleLead} ${fr.COPY.sampleStrong}`).toBe("Kaydetmeden önce örnek dersi incele");
    expect(fr.COPY.demoGeneric).toBe("Sıradan çözümler · 49 N");
    expect(fr.COPY.building).toBe("Planın kuruluyor");
    expect(fr.COPY.sheetBody).toBe("Planın ve ilerlemen tüm cihazlarında seninle olsun. Hesabın doğrulanınca 25 Kredi Hediye yüklenir.");
    expect(fr.COPY.loginTitle).toBe("~Tekrar/*hoş* *geldin.*");
    expect(fr.COPY.loginBody).toBe("Hesabınla devam et. Planın ve ilerlemen yerinde.");
    expect(fr.buildItems(45).map((item) => item.text).slice(0, 3)).toEqual(["Müfredatın ve soru tipin eşleniyor", "Zorlandığın dersler öne alınıyor", "Günlük 45 dakikan yerleşiyor"]);
    expect(fr.DEMO.wrong).toBe("Notunda g = 10 yazıyor: 5 × 10 = 50 N. Cortex hep senin notundaki kuralı kullanır.");
    // Vurgu kelimeleri: her başlıkta tırnaklı italik en az bir kelime.
    for (const source of [...Object.values(fr.HEADLINES), ...Object.values(fr.DETAIL_HEADLINE), fr.COPY.generalSaveTitle, fr.COPY.sheetTitle, fr.COPY.loginTitle, fr.COPY.exitTitle]) {
      expect(fr.headlineWords(source as string).some((word) => word.serif), source as string).toBe(true);
    }
    expect(fr.headlineWords(fr.COPY.exitTitle).filter((word) => word.serif).map((word) => word.text)).toEqual(["çıkıyor", "musun?"]);
  });

  it("saklanan cevap doğrulanır: bozuk kayıt null, tanınmayan değer atılır", () => {
    expect(fr.parseAnswers("{")).toBeNull();
    expect(fr.parseAnswers(null)).toBeNull();
    const parsed = fr.parseAnswers(JSON.stringify({ name: "Elif", goal: "x", detail: "s9", minutes: 999, startHour: 3, style: "?", source: "uçak", learn: ["oku"], pains: ["anla"] }));
    expect(parsed).toMatchObject({ name: "Elif", goal: "", detail: "", minutes: fr.MINUTES_MAX, startHour: fr.HOUR_MIN, style: "adim", source: "" });
    // Kalkan anketlerin (öğrenme biçimi, zorluklar) eski kayıttaki değerleri taşınmaz.
    expect(parsed).not.toHaveProperty("learn");
    expect(parsed).not.toHaveProperty("pains");
    expect(fr.parseAnswers(JSON.stringify({ source: "hazir" }))?.source).toBe("hazir");
  });

  it("başlık biçimi: satır, gri satır ve tırnaklı vurgu", () => {
    const words = fr.headlineWords("~Sana nasıl/hitap *edelim?*");
    expect(words.map((word) => word.text)).toEqual(["Sana", "nasıl", "hitap", "edelim?"]);
    expect(words.map((word) => word.dim)).toEqual([true, true, false, false]);
    expect(words[2].lineBreak).toBe(true);
    expect(words[3].serif).toBe(true);
    expect(fr.headlineFor(fr.STEP.ready, { ...fr.EMPTY_ANSWERS, name: "burhan" })).toContain("Burhan, planın");
    expect(fr.segmentFill(fr.STEP.minutes)).toMatchObject({ name: "Ritim", fills: [100, 100, expect.any(Number), 0] });
  });
});

describe("ekran", async () => {
  const { NativeFirstRun } = await import("@/components/native/first-run/native-first-run");
  const { NativeFirstRunGate } = await import("@/components/native/native-first-run-gate");
  const fr = await import("@/lib/platform/first-run");
  const storage = await import("@/lib/platform/first-run-storage");
  const { runNativeBackHandler } = await import("@/lib/platform/native-back-intercept");
  const ch = await import("@/lib/teacher/characters");

  const tick = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
  const stepOf = () => Number(document.querySelector(".cpfr")?.getAttribute("data-step"));
  const next = () => {
    fireEvent.click(screen.getByRole("button", { name: /^(Devam|25 Kredi Hediye|Planımı hazırla)/ }));
    tick(1200);
  };
  const choose = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

  function walkToReady(onClose = vi.fn(), seen: number[] = []) {
    const mark = () => {
      if (!seen.includes(stepOf())) seen.push(stepOf());
    };
    render(<NativeFirstRun onClose={onClose} />);
    mark();
    next();
    mark();
    fireEvent.change(screen.getByLabelText(fr.COPY.nameLabel), { target: { value: "elif" } });
    next();
    mark();
    choose(/Lise & Yazılı/);
    next();
    mark();
    choose("12. sınıf");
    next();
    mark();
    // Sınava kalan + zorlandığın dersler tek ekranda.
    choose("2–4 hafta içinde");
    choose("Fizik");
    expect(screen.getByRole("button", { name: /^Devam · 1 ders/ })).toBeTruthy();
    next();
    mark();
    choose(/50 N/);
    next();
    mark();
    next();
    mark();
    // Hedefi kilitle: klavye ve ekran okuyucu yolu (detail 0).
    fireEvent.click(screen.getByRole("button", { name: fr.COPY.slideLabel }), { detail: 0 });
    tick(3000);
    mark();
    next();
    mark();
    next();
    mark();
    choose(/Fotoğraf çek/);
    next();
    mark();
    // Plan kuruluyor (~6 sn) → kurdele perdesi → plan kartı.
    tick(12_000);
    return onClose;
  }

  const flush = async () => {
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
  };

  /** Kayıt sayfasında yaş ve iki okumalı onay (jsdom'da metin kaydırma gerektirmeden sona ulaşmış sayılır). */
  async function giveConsent() {
    fireEvent.click(screen.getByRole("radio", { name: "18 yaşında ya da büyüğüm" }));
    for (const name of [/KVKK Aydınlatma Metni'ni okudum/, /Kullanım Koşulları'nı okudum/]) {
      fireEvent.click(screen.getByRole("checkbox", { name }));
      await flush();
      tick(400);
      const confirm = screen.getAllByRole("button", { name: "Okudum, onaylıyorum" }).at(-1) as HTMLButtonElement;
      expect(confirm.disabled).toBe(false);
      fireEvent.click(confirm);
      await flush();
      tick(400);
    }
  }

  it("klavyenin İleri tuşu adı doğrular ve görünür alan ayarı hedef ekranına taşınmaz", async () => {
    const viewport = Object.assign(new EventTarget(), { height: window.innerHeight, offsetTop: 0 });
    vi.stubGlobal("visualViewport", viewport);
    render(<NativeFirstRun onClose={vi.fn()} />);
    await flush();
    next();
    const input = screen.getByLabelText(fr.COPY.nameLabel);
    const root = input.closest<HTMLElement>(".cpfr")!;
    viewport.height -= 240;
    viewport.offsetTop = 20;
    viewport.dispatchEvent(new Event("resize"));
    expect(root.style.getPropertyValue("--fr-kb")).toBe("220px");
    fireEvent.change(input, { target: { value: "D" } });
    fireEvent.keyDown(input, { key: "Enter" });
    tick(1200);
    expect(stepOf()).toBe(fr.STEP.name);
    fireEvent.change(input, { target: { value: "Deniz" } });
    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    tick(1200);
    expect(stepOf()).toBe(fr.STEP.name);
    fireEvent.keyDown(input, { key: "Enter" });
    tick(1200);
    expect(stepOf()).toBe(fr.STEP.goal);
    expect(root.style.getPropertyValue("--fr-kb")).toBe("");
  });

  it.each([true, false])("sınavsız hedef doğrudan onaylara gider ve sınıf sormaz (kısa akış %s)", async (short) => {
    mobile.firstRunShort = short;
    if (short) window.history.replaceState(null, "", inviteSignup);
    native.platform = short ? "android" : "ios";
    storage.saveFirstRunStart("hazir");
    render(<NativeFirstRun onClose={vi.fn()} />);
    await flush();
    next();
    fireEvent.change(screen.getByLabelText(fr.COPY.nameLabel), { target: { value: "Deniz" } });
    next();
    expect(screen.getByRole("progressbar").getAttribute("aria-label")).toContain(short ? "3 / 5" : "3 / 12");
    choose(/Bir konu öğrenmek istiyorum/);
    expect(screen.getByRole("progressbar").getAttribute("aria-label")).toContain("3 / 3");
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("100");
    next();
    const sheet = screen.getByRole("dialog", { name: fr.COPY.generalSaveLabel });
    expect(sheet.textContent).toContain("Genel öğrenme");
    expect(sheet.textContent).not.toContain(fr.COPY.perDay);
    expect(sheet.querySelector('[data-row="grade"]')).toBeNull();
    expect(sheet.querySelector('[data-row="age"]')).not.toBeNull();
    choose(fr.COPY.withGoogle);
    expect(oauth.start).not.toHaveBeenCalled();
    await giveConsent();
    choose(fr.COPY.withGoogle);
    await flush();
    expect(oauth.start).toHaveBeenCalledWith("google", "/kayit/tamamla");
    expect(window.localStorage.getItem("cortex-signup-next")).toBe(short ? invitePath : null);
    const payload = JSON.parse(window.localStorage.getItem("cortex-signup-payload") ?? "{}");
    expect(payload).toMatchObject({ fullName: "Deniz", learningGoal: "Diğer / konu pekiştirme", termsAccepted: true, kvkkAccepted: true, ageConfirmed: true });
    expect(payload).not.toHaveProperty("gradeLevel");
    expect(payload).not.toHaveProperty("focusSubject");
    expect(storage.readFirstRunStart()).toBeNull();
    expect(storage.readFirstRunAnswers()).toMatchObject({ goal: "genel", detail: "", grade: "", examDate: "", subjects: [], source: "" });
  });

  it("geç gelen kısa akış ayarı devam eden uzun sınav yolunu kesmez", async () => {
    mobile.firstRunShort = true;
    render(<NativeFirstRun onClose={vi.fn()} />);
    // Yapılandırma henüz çözülmeden ilerle. Çıkış hareketi sırasında dokunuş hedefi değiştirmemeli.
    next();
    fireEvent.change(screen.getByLabelText(fr.COPY.nameLabel), { target: { value: "Öykü" } });
    next();
    choose(/YKS & LGS/);
    choose(fr.COPY.next);
    choose(/Bir konu öğrenmek istiyorum/);
    tick(500);
    choose("TYT");
    next();
    choose(fr.COPY.skip);
    tick(500);
    await flush();
    expect(stepOf()).toBe(fr.STEP.demo);
    expect(screen.getByRole("progressbar").getAttribute("aria-label")).toContain("6 / 12");
    choose(fr.COPY.skip);
    tick(500);
    expect(stepOf()).toBe(fr.STEP.minutes);
  });

  it("sınavsız kayıttan geri dönüp sınav seçildiğinde kısa akış yeniden ayrıntı ister", async () => {
    mobile.firstRunShort = true;
    render(<NativeFirstRun onClose={vi.fn()} />);
    await flush();
    next();
    fireEvent.change(screen.getByLabelText(fr.COPY.nameLabel), { target: { value: "Öykü" } });
    next();
    choose(/YKS & LGS/);
    next();
    choose("TYT");
    next();
    choose("Bu hafta");
    choose("Fizik");
    for (let i = 0; i < 2; i++) {
      choose(fr.COPY.back);
      tick(500);
    }
    choose(/Bir konu öğrenmek istiyorum/);
    next();
    expect(screen.getByRole("dialog", { name: fr.COPY.generalSaveLabel })).toBeTruthy();
    act(() => { expect(runNativeBackHandler()).toBe(true); });
    tick(500);
    expect(stepOf()).toBe(fr.STEP.goal);
    choose(/YKS & LGS/);
    next();
    expect(stepOf()).toBe(fr.STEP.detail);
    expect((screen.getByRole("button", { name: fr.COPY.next }) as HTMLButtonElement).disabled).toBe(true);
    choose("TYT");
    next();
    expect(screen.getByRole("button", { name: "Bu hafta" }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("button", { name: "Fizik" }).getAttribute("aria-pressed")).toBe("false");
    choose(fr.COPY.skip);
    tick(500);
    const sheet = screen.getByRole("dialog", { name: fr.COPY.saveLabel });
    expect(sheet.querySelector('[data-row="grade"]')).not.toBeNull();
  });

  it("mutlu yol: 12 adım, sonda tasarımdaki kayıt sayfası; cevaplar ve ilk adım saklanır, sihirbaza ön dolum olur", async () => {
    const seen: number[] = [];
    walkToReady(vi.fn(), seen);
    await flush();
    expect(seen).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(document.querySelector(".cpfr")?.getAttribute("data-phase")).toBe("plan");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("Elif");
    expect(screen.getByText("Lise · 12. sınıf")).toBeTruthy();
    expect(screen.getByText("Fizik")).toBeTruthy();
    // Plan kartında seçilen ilk adım ve ne zaman başlayacağı.
    const first = document.querySelector('[data-first-step="foto"]');
    expect(first?.textContent).toContain("Fotoğraf çek");
    expect(first?.textContent).toContain("Hesabın doğrulanınca başlar");
    expect(screen.getByRole("button", { name: "Kaydetmeden önce örnek dersi incele" })).toBeTruthy();
    // Hesap açılmadan ilk adım saklanmaz bile: yalnız "Planımı kaydet"te.
    expect(storage.readFirstRunStart()).toBeNull();
    choose(fr.COPY.save);
    const sheet = screen.getByRole("dialog", { name: fr.COPY.saveLabel });
    expect(sheet.querySelector("h2")?.textContent?.replace(/\s+/g, " ").trim()).toBe("Çalışma planını kaydet.");
    expect(sheet.textContent).toContain(fr.COPY.sheetBody);
    // 10 Aralık 2026 (PR-3): profil satırında anlatım stili yerine öğretmen karakteri (varsayılan Bilge).
    expect(sheet.textContent).toContain("45 dk / gün · Akşam · Bilge");
    // Kayıtta onay açık ve okumalı: "devam ederek kabul" satırı yok, yaş ve iki ayrı kutu var.
    expect(sheet.textContent).not.toContain("Devam ederek Kullanım Koşulları");
    expect(sheet.querySelector('[data-row="age"]')).not.toBeNull();
    expect(screen.getByRole("checkbox", { name: /KVKK Aydınlatma Metni'ni okudum/ })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: /Kullanım Koşulları'nı okudum/ })).toBeTruthy();
    // Sınıf ayrıntıdan geldiği için sınıf sorusu yok.
    expect(sheet.querySelector('[data-row="grade"]')).toBeNull();
    // iOS: Apple (beyaz), Google (koyu), e-posta; sırası tasarımdaki gibi.
    expect([...sheet.querySelectorAll("button.sb")].map((button) => [button.textContent, button.className])).toEqual([
      [fr.COPY.withApple, "sb w"],
      [fr.COPY.withGoogle, "sb d"],
      [fr.COPY.withEmail, "sb k"],
    ]);
    // Onay vermeden Apple: pencere açılmaz, eksik satır vurgulanır ve söylenir.
    choose(fr.COPY.withApple);
    expect(oauth.start).not.toHaveBeenCalled();
    expect(sheet.querySelector('[data-row="age"]')?.hasAttribute("data-missing")).toBe(true);
    expect(sheet.querySelector('[role="alert"]')?.textContent).toBeTruthy();
    expect(storage.readFirstRunStart()).toBeNull();
    await giveConsent();
    expect(sheet.querySelector("[data-missing]")).toBeNull();
    expect(sheet.querySelector('[role="alert"]')).toBeNull();
    choose(fr.COPY.withApple);
    await flush();
    // Yük bırakılır (dönüşte `/kayit/tamamla` yazar), sistemin penceresi kayıt dönüşüyle açılır.
    expect(oauth.start).toHaveBeenCalledWith("apple", "/kayit/tamamla");
    const payload = JSON.parse(window.localStorage.getItem("cortex-signup-payload") ?? "{}");
    expect(payload).toMatchObject({
      role: "student",
      fullName: "elif",
      gradeLevel: "12. sınıf",
      learningGoal: "Okul sınavları",
      tutorStyle: "step_by_step",
      termsAccepted: true,
      kvkkAccepted: true,
      ageConfirmed: true,
      ageDeclaration: { minor: false, guardianAck: false },
    });
    expect(Object.keys(payload.consentEvidence).sort()).toEqual(["kullanim_kosullari", "kvkk_aydinlatma"]);
    // 10 Aralık 2026: pencere açılınca akış "görüldü" sayılmaz; oturum açılınca öğrenci kabuğu işaretler.
    expect(window.localStorage.getItem(fr.FIRST_RUN_KEY)).toBeNull();
    expect(storage.readFirstRunSignupPreset()).toEqual({
      fullName: "elif",
      gradeLevel: "12. sınıf",
      learningGoal: "Okul sınavları",
      focusSubject: "Fizik",
      tutorStyle: "step_by_step",
    });
    expect(storage.readFirstRunStart()).toMatchObject({ source: "foto" });
    // Sihirbaz açılmaz: yönlendirme yok.
    expect(nav.push).not.toHaveBeenCalled();
  });

  const invitePath = "/hazirlik-davet/sinif.11111111-2222-4333-8444-555555555555.1893456000000." + "a".repeat(43);
  const inviteSignup = "/kayit?" + new URLSearchParams({ next: invitePath, ref: "DAVET1" });

  it("Apple ile kayıt daveti ve referansı saklar, tamamlamadan oturum hedefini açmaz", async () => {
    window.history.replaceState(null, "", inviteSignup);
    walkToReady();
    await flush();
    choose(fr.COPY.save);
    await giveConsent();
    choose(fr.COPY.withApple);
    await flush();
    expect(oauth.start).toHaveBeenCalledWith("apple", "/kayit/tamamla");
    expect(window.localStorage.getItem("cortex-signup-next")).toBe(invitePath);
    expect(JSON.parse(window.localStorage.getItem("cortex-signup-payload")!)).toMatchObject({ referralCode: "DAVET1" });
    expect(storage.readFirstRunStart()).toBeNull();
    expect(nav.push).not.toHaveBeenCalled();
  });

  it.each([true, false])("ilk giriş aksarsa yalnız yeni hesap kendi taslağını tamamlar, aynı hesap mı %s", async (same) => {
    window.history.replaceState(null, "", inviteSignup);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true }))));
    auth.signInWithPassword.mockResolvedValueOnce({ error: { message: "Service unavailable" } });
    walkToReady();
    await flush();
    choose(fr.COPY.save);
    await giveConsent();
    choose(fr.COPY.withEmail);
    fireEvent.change(screen.getByLabelText(fr.COPY.emailLabel), { target: { value: "elif@example.com" } });
    fireEvent.change(screen.getByLabelText(fr.COPY.passwordLabel), { target: { value: "Guclu1234" } });
    choose(fr.COPY.createAccount);
    await flush();
    await flush();
    const login = screen.getByRole("dialog", { name: fr.COPY.login });
    if (!same) fireEvent.change(login.querySelector("input[type=email]")!, { target: { value: "other@example.com" } });
    fireEvent.change(login.querySelector("input[autocomplete=current-password]")!, { target: { value: "Guclu1234" } });
    fireEvent.submit(login.querySelector("form")!);
    await flush();
    expect(signup.complete).not.toHaveBeenCalled();
    expect(nav.push).toHaveBeenCalledWith(same ? "/kayit/tamamla" : invitePath);
    if (same) {
      const { SignupFinalizer } = await import("@/app/kayit/tamamla/finalizer");
      render(<SignupFinalizer />);
      await flush();
      expect(signup.complete).toHaveBeenCalledTimes(1);
      expect(nav.replace).toHaveBeenCalledWith(invitePath);
    }
    expect(window.localStorage.getItem("cortex-signup-next")).toBeNull();
    expect(window.localStorage.getItem("cortex-signup-payload")).toBeNull();
  });

  it.each([false, true])("e-postayla kayıt seçilen hedefe döner, davet var mı %s", async (invited) => {
    if (invited) window.history.replaceState(null, "", inviteSignup);
    const calls: { url: string; body: Record<string, unknown> }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, body: JSON.parse(String(init?.body ?? "{}")) });
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }),
    );
    const onClose = walkToReady(vi.fn());
    await flush();
    choose(fr.COPY.save);
    const sheet = screen.getByRole("dialog", { name: fr.COPY.saveLabel });
    // Onaysız e-posta: kayıt görünümü açılmaz.
    choose(fr.COPY.withEmail);
    expect(screen.queryByRole("button", { name: fr.COPY.createAccount })).toBeNull();
    expect(sheet.querySelector('[data-row="age"]')?.hasAttribute("data-missing")).toBe(true);
    await giveConsent();
    sheet.scrollTop = 180;
    choose(fr.COPY.withEmail);
    expect(sheet.scrollTop).toBe(0);
    const email = screen.getByLabelText(fr.COPY.emailLabel);
    const password = screen.getByLabelText(fr.COPY.passwordLabel);
    fireEvent.change(email, { target: { value: "elif@example.com" } });
    fireEvent.keyDown(email, { key: "Enter" });
    expect(document.activeElement).toBe(password);
    // Zayıf şifre: istek atılmaz, alanın altında söylenir.
    fireEvent.change(password, { target: { value: "kisa" } });
    fireEvent.click(screen.getByRole("button", { name: fr.COPY.createAccount }));
    await flush();
    expect(calls).toHaveLength(0);
    expect(screen.getByRole("alert").textContent).toContain("en az 8");
    fireEvent.change(password, { target: { value: "Guclu1234" } });
    fireEvent.click(screen.getByRole("button", { name: fr.COPY.createAccount }));
    await flush();
    await flush();
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("/api/auth/signup");
    expect(calls[0].body).toMatchObject({
      email: "elif@example.com",
      password: "Guclu1234",
      fullName: "elif",
      gradeLevel: "12. sınıf",
      learningGoal: "Okul sınavları",
      termsAccepted: true,
      kvkkAccepted: true,
      ageConfirmed: true,
    });
    expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: "elif@example.com", password: "Guclu1234" });
    expect(signup.complete).toHaveBeenCalledTimes(1);
    expect(signup.complete.mock.calls[0][0]).toMatchObject({ fullName: "elif", kvkkAccepted: true });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(nav.replace).toHaveBeenCalledWith(invited ? invitePath : "/ogretmen");
    expect(window.localStorage.getItem("cortex-signup-payload")).toBeNull();
    expect(window.localStorage.getItem("cortex-signup-next")).toBeNull();
    if (invited) {
      expect(calls[0].body).toMatchObject({ next: invitePath, referralCode: "DAVET1" });
      expect(storage.readFirstRunStart()).toBeNull();
    } else {
      expect(calls[0].body.next).toBeUndefined();
      expect(storage.readFirstRunStart()).toMatchObject({ source: "foto" });
    }
  });

  it("sınıfı söylemeyen hedefte (TYT) kayıt sayfasında tek soru; cevap yüke yazılır", async () => {
    render(<NativeFirstRun onClose={vi.fn()} />);
    next();
    fireEvent.change(screen.getByLabelText(fr.COPY.nameLabel), { target: { value: "Ece" } });
    next();
    choose(/YKS & LGS/);
    next();
    choose("TYT");
    next();
    for (let i = 0; i < 2; i += 1) {
      choose(fr.COPY.skip);
      tick(1200);
    }
    next();
    fireEvent.click(screen.getByRole("button", { name: fr.COPY.slideLabel }), { detail: 0 });
    tick(3000);
    next();
    next();
    choose(fr.COPY.skip);
    tick(1500);
    // Plan kuruluyor: "Atla" plan kartını hemen açar.
    choose(fr.COPY.skip);
    tick(1200);
    await flush();
    choose(fr.COPY.save);
    const sheet = screen.getByRole("dialog", { name: fr.COPY.saveLabel });
    expect(sheet.querySelector('[data-row="grade"]')).not.toBeNull();
    await giveConsent();
    choose(fr.COPY.withGoogle);
    // Önce sınıf sorulur: pencere açılmaz.
    expect(oauth.start).not.toHaveBeenCalled();
    expect(sheet.querySelector('[data-row="grade"]')?.hasAttribute("data-missing")).toBe(true);
    expect(sheet.querySelector('[role="alert"]')?.textContent).toBe(fr.COPY.gradeQuestion);
    fireEvent.click(screen.getByRole("radio", { name: "12. sınıf" }));
    expect(sheet.querySelector("[data-missing]")).toBeNull();
    // Seçilen sınıf görünür kalır (öğrenci seçtiğini görür, değiştirebilir); satır kaybolmaz.
    expect(screen.getByRole("radio", { name: "12. sınıf" }).getAttribute("aria-checked")).toBe("true");
    expect(sheet.querySelector('[data-row="grade"]')).not.toBeNull();
    choose(fr.COPY.withGoogle);
    await flush();
    expect(oauth.start).toHaveBeenCalledWith("google", "/kayit/tamamla");
    expect(JSON.parse(window.localStorage.getItem("cortex-signup-payload") ?? "{}")).toMatchObject({
      gradeLevel: "12. sınıf",
      learningGoal: "YKS hazırlık",
    });
  });

  it("okuma penceresi açıkken geri tuşu ve Esc yalnız pencereyi kapatır", async () => {
    walkToReady(vi.fn());
    await flush();
    choose(fr.COPY.save);
    fireEvent.click(screen.getByRole("checkbox", { name: /KVKK Aydınlatma Metni'ni okudum/ }));
    await flush();
    tick(400);
    expect(document.querySelector(".cp-legal-dialog")).not.toBeNull();
    let handled = false;
    act(() => {
      handled = runNativeBackHandler();
    });
    expect(handled).toBe(true);
    await flush();
    tick(400);
    expect(document.querySelector(".cp-legal-dialog")).toBeNull();
    expect(screen.getByRole("dialog", { name: fr.COPY.saveLabel })).toBeTruthy();
  });

  it("plan kurulurken geri yok; 'Atla' plan kartını kurdele perdesiyle hemen açar", () => {
    render(<NativeFirstRun onClose={() => undefined} />);
    next();
    fireEvent.change(screen.getByLabelText(fr.COPY.nameLabel), { target: { value: "Ece" } });
    next();
    choose(/YKS & LGS/);
    next();
    choose("TYT");
    next();
    for (let i = 0; i < 2; i += 1) {
      choose(fr.COPY.skip);
      tick(1200);
    }
    next();
    fireEvent.click(screen.getByRole("button", { name: fr.COPY.slideLabel }), { detail: 0 });
    tick(3000);
    next();
    next();
    choose(fr.COPY.skip);
    tick(1500);
    expect(stepOf()).toBe(fr.STEP.ready);
    const root = document.querySelector(".cpfr");
    expect(root?.getAttribute("data-phase")).toBe("build");
    expect(screen.getByRole("progressbar", { name: fr.COPY.buildingLabel })).toBeTruthy();
    let handled = false;
    act(() => {
      handled = runNativeBackHandler();
    });
    expect(handled).toBe(true);
    expect(screen.queryByRole("dialog", { name: fr.COPY.exitLabel })).toBeNull();
    choose(fr.COPY.skip);
    expect(root?.querySelector(".wp")).not.toBeNull();
    tick(1200);
    expect(root?.getAttribute("data-phase")).toBe("plan");
    // İlk adım atlandıysa kartta yer tutmaz.
    expect(document.querySelector("[data-first-step]")).toBeNull();
    expect(screen.getByRole("button", { name: new RegExp(fr.COPY.save) })).toBeTruthy();
  });

  it("Android'de Google beyaz, Apple koyu (10 Aralık 2026); uygulamada bu giriş kapalıysa yalnız e-posta", async () => {
    native.platform = "android";
    const view = render(<NativeFirstRun onClose={() => undefined} />);
    await flush();
    choose(new RegExp(fr.COPY.login));
    const sheet = screen.getByRole("dialog", { name: fr.COPY.login });
    expect([...sheet.querySelectorAll("button.sb")].map((button) => [button.textContent, button.className])).toEqual([
      [fr.COPY.withGoogle, "sb w"],
      [fr.COPY.withApple, "sb d"],
      [fr.COPY.withEmail, "sb d"],
    ]);
    view.unmount();

    // Apple Supabase'de kapalıysa iPhone'da Google da çizilmez (App Store 4.8): yalnız e-posta.
    mobile.providers = { google: true, apple: false };
    native.platform = "ios";
    const ios = render(<NativeFirstRun onClose={() => undefined} />);
    await flush();
    choose(new RegExp(fr.COPY.login));
    expect([...screen.getByRole("dialog", { name: fr.COPY.login }).querySelectorAll("button.sb")].map((button) => button.textContent)).toEqual([fr.COPY.withEmail]);
    ios.unmount();
    mobile.providers = { google: true, apple: true };

    mobile.nativeOAuth = false;
    native.platform = "ios";
    render(<NativeFirstRun onClose={() => undefined} />);
    await flush();
    choose(new RegExp(fr.COPY.login));
    expect([...screen.getByRole("dialog", { name: fr.COPY.login }).querySelectorAll("button.sb")].map((button) => button.textContent)).toEqual([fr.COPY.withEmail]);
  });

  it.each([false, true])("girişte Google, Apple ve e-posta yalnız bu bağlantıyı izler, davet var mı %s", async (invited) => {
    window.localStorage.setItem("cortex-signup-next", "/eski");
    if (invited) window.history.replaceState(null, "", inviteSignup);
    const target = invited ? invitePath : "/ogretmen";
    const onClose = vi.fn();
    render(<NativeFirstRun onClose={onClose} />);
    await flush();
    choose(new RegExp(fr.COPY.login));
    const sheet = screen.getByRole("dialog", { name: fr.COPY.login });
    expect(sheet.querySelector("h2")?.textContent?.replace(/\s+/g, " ").trim()).toBe("Tekrar hoş geldin.");
    expect(sheet.textContent).toContain(fr.COPY.loginBody);
    choose(fr.COPY.withGoogle);
    await flush();
    expect(oauth.start).toHaveBeenCalledWith("google", target);
    expect(window.localStorage.getItem("cortex-signup-next")).toBeNull();
    // 10 Aralık 2026: tarayıcının açılması akışı "görüldü" yapmaz (oturum açılınca öğrenci kabuğu işaretler).
    expect(window.localStorage.getItem(fr.FIRST_RUN_KEY)).toBeNull();
    expect(storage.readFirstRunAnswers()).toBeNull();
    // Android: tarayıcıdan giriş yapmadan dönülünce düğmeler açılır.
    expect(screen.getByRole("button", { name: fr.COPY.withApple }).hasAttribute("disabled")).toBe(true);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    tick(1500);
    expect(screen.getByRole("button", { name: fr.COPY.withApple }).hasAttribute("disabled")).toBe(false);

    oauth.start.mockResolvedValueOnce("failed");
    choose(fr.COPY.withApple);
    await flush();
    expect(oauth.start).toHaveBeenCalledWith("apple", target);
    expect(screen.getByRole("alert").textContent).toContain(fr.COPY.authFailed);
    expect(screen.getByRole("button", { name: "Tekrar dene" })).toBeTruthy();

    // E-posta web giriş sayfasına düşmez (10 Aralık 2026, PR-1): sayfanın ikinci görünümü.
    choose(fr.COPY.withEmail);
    expect(onClose).not.toHaveBeenCalled();
    expect(nav.push).not.toHaveBeenCalledWith("/giris");
    const emailSheet = screen.getByRole("dialog", { name: fr.COPY.login });
    expect(emailSheet.querySelector("h2")?.textContent?.replace(/\s+/g, " ").trim()).toBe("E-postanla giriş yap.");
    const password = emailSheet.querySelector<HTMLInputElement>("input[autocomplete=current-password]")!;
    expect(password.type).toBe("password");
    fireEvent.click(screen.getByRole("button", { name: fr.COPY.showPassword }));
    expect(password.type).toBe("text");
    fireEvent.change(emailSheet.querySelector("input[type=email]")!, { target: { value: "elif@example.com" } });
    fireEvent.change(password, { target: { value: "yanlis" } });

    // Hata alanın altında, Türkçe; sayfa açık kalır.
    auth.signInWithPassword.mockResolvedValueOnce({ error: { message: "Invalid login credentials" } });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ hint: null }))));
    fireEvent.submit(emailSheet.querySelector("form")!);
    expect(screen.getByRole("button", { name: fr.COPY.signingIn })).toBeTruthy();
    await flush();
    await flush();
    expect(screen.getByRole("alert").textContent).not.toBe("");
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.change(password, { target: { value: "dogru-sifre" } });
    fireEvent.submit(emailSheet.querySelector("form")!);
    await flush();
    await flush();
    expect(auth.signInWithPassword).toHaveBeenLastCalledWith({ email: "elif@example.com", password: "dogru-sifre" });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(nav.push).toHaveBeenCalledWith(target);
    expect(window.localStorage.getItem(fr.FIRST_RUN_KEY)).toBe("1");
  });

  it("sayfa tek yoldan açılır ve kapanır: arka plan kilitli, Esc kapatır, odak açan düğmeye döner", async () => {
    render(<NativeFirstRun onClose={() => undefined} />);
    await flush();
    const opener = screen.getByRole("button", { name: new RegExp(fr.COPY.login) });
    opener.focus();
    fireEvent.click(opener);
    const sheet = screen.getByRole("dialog", { name: fr.COPY.login });
    expect(document.activeElement).toBe(sheet);
    // Arka plan (adım, alt çubuk) etkileşime kapalı.
    expect(document.querySelector(".cpfr .st")?.hasAttribute("inert")).toBe(true);
    expect(document.querySelector(".cpfr .bot")?.hasAttribute("inert")).toBe(true);
    fireEvent.keyDown(window, { key: "Escape" });
    // Aynı yoldan iner, sonra kalkar.
    expect(sheet.className).toContain("out");
    expect(document.querySelector(".cpfr .scrim")?.className).toContain("out");
    await act(async () => {
      vi.advanceTimersByTime(400);
    });
    expect(screen.queryByRole("dialog", { name: fr.COPY.login })).toBeNull();
    expect(document.querySelector(".cpfr .scrim")).toBeNull();
    expect(document.querySelector(".cpfr .bot")?.hasAttribute("inert")).toBe(false);
    expect(document.activeElement).toBe(opener);
    // Ana düğme yerinde.
    expect(screen.getByRole("button", { name: new RegExp(fr.COPY.start) })).toBeTruthy();
  });

  it("e-posta görünümünden geri tuşu giriş yollarına, ikinci basış sayfayı kapatır", async () => {
    const { runNativeBackHandler } = await import("@/lib/platform/native-back-intercept");
    render(<NativeFirstRun onClose={() => undefined} />);
    await flush();
    choose(new RegExp(fr.COPY.login));
    choose(fr.COPY.withEmail);
    expect(document.querySelector(".cpfr .sheet")?.getAttribute("data-sheet")).toBe("email");
    act(() => {
      expect(runNativeBackHandler()).toBe(true);
    });
    expect(document.querySelector(".cpfr .sheet")?.getAttribute("data-sheet")).toBe("login");
    act(() => {
      expect(runNativeBackHandler()).toBe(true);
    });
    await act(async () => {
      vi.advanceTimersByTime(400);
    });
    expect(document.querySelector(".cpfr .sheet")).toBeNull();
  });

  it("zorunlu adımda düğme kapalı; deneme cevabı kilitlenir ve karşılaştırma gelir", () => {
    render(<NativeFirstRun onClose={() => undefined} />);
    next();
    expect((screen.getByRole("button", { name: /^Devam/ }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(fr.COPY.nameLabel), { target: { value: "Can" } });
    expect(screen.getByText(/Merhaba Can, tanıştığımıza sevindim/)).toBeTruthy();
    next();
    // Tanışma ara ekranı yok: ad ekranından doğrudan hedefe.
    expect(stepOf()).toBe(fr.STEP.goal);
    choose(/Lise & Yazılı/);
    next();
    choose("9. sınıf");
    next();
    expect((screen.getByRole("button", { name: /^Devam/ }) as HTMLButtonElement).disabled).toBe(true);
    choose(fr.COPY.skip);
    tick(1200);
    choose(/49 N/);
    expect(screen.getByText(fr.DEMO.wrong)).toBeTruthy();
    expect(screen.getByText(fr.COPY.demoOurs)).toBeTruthy();
    expect((screen.getByRole("button", { name: /50 N/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(haptic).toHaveBeenCalledWith("warning");
  });

  it("plan hazırda geri çıkış onayını açar; 'Yine de çık' cevapları siler ve başa döner", () => {
    walkToReady();
    let handled = false;
    act(() => {
      handled = runNativeBackHandler();
    });
    expect(handled).toBe(true);
    expect(screen.getByRole("dialog", { name: fr.COPY.exitLabel }).textContent).toContain("çıkıyor musun?");
    choose(fr.COPY.exitLeave);
    tick(1500);
    expect(screen.getByRole("button", { name: new RegExp(fr.COPY.start) })).toBeTruthy();
    expect(storage.readFirstRunAnswers()).toBeNull();
    // İlk ekranda geri tuşu akışa takılmaz (uygulamanın kendi davranışı çalışır).
    expect(runNativeBackHandler()).toBe(false);
  });

  it("çalışma zamanı: hatırlatma satırı yalnız gerçekten kurulan yerel hatırlatmayı söyler; sonra öğretmen stili", () => {
    render(<NativeFirstRun onClose={() => undefined} />);
    next();
    fireEvent.change(screen.getByLabelText(fr.COPY.nameLabel), { target: { value: "Elif" } });
    next();
    choose(/Üniversite Vize/);
    next();
    choose("Tıp");
    next();
    // Üniversitede dersler hedefin listesinden.
    expect(screen.getByRole("button", { name: "Anatomi" })).toBeTruthy();
    for (let i = 0; i < 2; i += 1) {
      choose(fr.COPY.skip);
      tick(1200);
    }
    next();
    fireEvent.click(screen.getByRole("button", { name: fr.COPY.slideLabel }), { detail: 0 });
    tick(3000);
    expect(stepOf()).toBe(fr.STEP.time);
    expect(screen.getByText("İkindi")).toBeTruthy();
    expect(screen.getByText("Şeridi sürükle, çalışma saatini seç.")).toBeTruthy();
    expect(screen.queryByText(/Hatırlatmayı o saate/)).toBeNull();
    choose("Sabah");
    expect(screen.getByText("07:00 – 10:00")).toBeTruthy();
    expect(screen.getByText("Bu saatlerde hatırlatma gelmez. Hatırlatmalar akşam 18:30–21:00 arası.")).toBeTruthy();
    choose("Akşam");
    expect(screen.getByText("18:00 – 21:00")).toBeTruthy();
    expect(screen.getByText("Hatırlatma 19:00 · bildirimlere izin verirsen gelir.")).toBeTruthy();
    next();
    expect(stepOf()).toBe(fr.STEP.style);
    // 10 Aralık 2026 (PR-3): anlatım stili yerine öğretmen karakteri.
    expect(screen.getByRole("radiogroup", { name: fr.COPY.characterLabel })).toBeTruthy();
  });

  it("10. adım öğretmen karakteri (PR-3): üç kart, varsayılan Bilge; seçim örnek cevabı yazar; 'Sesini dinle' kendiliğinden çalmaz; ok tuşları; cevaplara girer", () => {
    class FakeAudio {
      static made: FakeAudio[] = [];
      src = "";
      paused = true;
      currentTime = 0;
      onended: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor() {
        FakeAudio.made.push(this);
      }
      play() {
        this.paused = false;
        return Promise.resolve();
      }
      pause() {
        this.paused = true;
      }
    }
    vi.stubGlobal("Audio", FakeAudio);
    render(<NativeFirstRun onClose={() => undefined} />);
    next();
    fireEvent.change(screen.getByLabelText(fr.COPY.nameLabel), { target: { value: "Elif" } });
    next();
    choose(/Üniversite Vize/);
    next();
    choose("Tıp");
    next();
    for (let i = 0; i < 2; i += 1) {
      choose(fr.COPY.skip);
      tick(1200);
    }
    next();
    fireEvent.click(screen.getByRole("button", { name: fr.COPY.slideLabel }), { detail: 0 });
    tick(3000);
    next();
    expect(stepOf()).toBe(fr.STEP.style);
    expect(screen.getByRole("heading", { level: 1 }).textContent?.replace(/\s+/g, " ")).toContain("Öğretmenin nasıl biri olsun?");
    const group = screen.getByRole("radiogroup", { name: fr.COPY.characterLabel });
    const radios = [...group.querySelectorAll('[role="radio"]')].map((node) => node.getAttribute("data-character"));
    expect(radios).toEqual(["aras", "bilge", "duru"]);
    expect(screen.getByRole("radio", { name: /^Bilge/ }).getAttribute("aria-checked")).toBe("true");
    tick(3000);
    const { TEACHER_CHARACTERS } = ch;
    expect(document.querySelector(".chx .bub.ai")?.textContent).toContain(TEACHER_CHARACTERS[1].sample);
    // Ses kendiliğinden çalmaz.
    expect(FakeAudio.made).toHaveLength(0);
    fireEvent.click(screen.getByRole("radio", { name: /^Aras/ }));
    expect(screen.getByRole("radio", { name: /^Aras/ }).getAttribute("aria-checked")).toBe("true");
    tick(3000);
    expect(document.querySelector(".chx .bub.ai")?.textContent).toContain(TEACHER_CHARACTERS[0].sample);
    fireEvent.click(screen.getByRole("button", { name: fr.COPY.characterListen }));
    expect(FakeAudio.made.at(-1)?.src).toBe("/ornek/ogretmen-aras.mp3");
    expect(FakeAudio.made.at(-1)?.paused).toBe(false);
    // Başka karaktere geçince çalan ses durur; ok tuşu seçimi taşır.
    fireEvent.keyDown(screen.getByRole("radio", { name: /^Aras/ }), { key: "ArrowRight" });
    expect(screen.getByRole("radio", { name: /^Bilge/ }).getAttribute("aria-checked")).toBe("true");
    expect(FakeAudio.made.at(-1)?.paused).toBe(true);
    fireEvent.keyDown(screen.getByRole("radio", { name: /^Bilge/ }), { key: "ArrowRight" });
    expect(screen.getByRole("radio", { name: /^Duru/ }).getAttribute("aria-checked")).toBe("true");
    next();
    expect(stepOf()).toBe(fr.STEP.source);
    choose(/Fotoğraf çek/);
    next();
    tick(12_000);
    // Plan kartında öğretmen karakteri; kayıt sayfası açılınca cevaplar karakteri taşır.
    expect(document.querySelector(".cpfr")?.textContent).toContain("Canlı ve neşeli");
    choose(fr.COPY.save);
    expect(screen.getByRole("dialog", { name: fr.COPY.saveLabel }).textContent).toContain("Duru");
  });

  it("kapı: yalnız uygulamada, kayıt ve girişte, cihaz başına bir kez; eski karşılamayı görmüş cihaz görmez", async () => {
    vi.useRealTimers();
    const view = render(<NativeFirstRunGate />);
    expect(await screen.findByRole("button", { name: new RegExp(fr.COPY.start) })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(fr.COPY.login) }));
    fireEvent.click(await screen.findByRole("button", { name: fr.COPY.withEmail }));
    fireEvent.click(await screen.findByRole("button", { name: fr.COPY.forgot }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(nav.push).toHaveBeenCalledWith("/sifremi-unuttum");
    expect(window.localStorage.getItem(fr.FIRST_RUN_KEY)).toBe("1");
    view.unmount();

    render(<NativeFirstRunGate />);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(screen.queryByRole("dialog")).toBeNull();
    cleanup();

    window.localStorage.clear();
    window.localStorage.setItem(fr.LEGACY_GUEST_INTRO_KEY, "1");
    render(<NativeFirstRunGate />);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(screen.queryByRole("dialog")).toBeNull();
    cleanup();

    window.localStorage.clear();
    native.value = false;
    render(<NativeFirstRunGate />);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(screen.queryByRole("dialog")).toBeNull();
    cleanup();

    native.value = true;
    nav.pathname = "/ornek";
    render(<NativeFirstRunGate />);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("web'de ön dolum yok", () => {
    storage.saveFirstRunAnswers({ ...fr.EMPTY_ANSWERS, name: "Elif", goal: "okul", detail: "s9" });
    expect(storage.readFirstRunSignupPreset()).not.toBeNull();
    native.value = false;
    expect(storage.readFirstRunSignupPreset()).toBeNull();
  });
});

describe("bağlantılar ve onaylanan geçiş ölçüleri", () => {
  const css = read("src/styles/first-run.css");

  it("açılış katmanı yeni kapıyı kurar; geri tuşu önce akışa sorulur; eski karşılama yok", () => {
    const bootstrap = read("src/components/native/native-bootstrap.tsx");
    expect(bootstrap).toContain("<NativeFirstRunGate />");
    expect(bootstrap).toContain("if (runNativeBackHandler()) return;");
    expect(bootstrap).not.toContain("NativeGuestIntro");
    expect(read("src/styles/native-app.css")).not.toContain("cx-guest-intro");
    // Akış ancak gerekince yüklenir: kapı ekranı doğrudan içe aktarmaz.
    const gate = read("src/components/native/native-first-run-gate.tsx");
    expect(gate).toMatch(/import\("@\/components\/native\/first-run\/native-first-run"\)/);
    expect(gate).not.toMatch(/^import .*first-run\/native-first-run/m);
  });

  it("kayıt sihirbazı ön dolumu okur ve hesap adımına geçer; hatırlatma saati girişten sonra yazılır", () => {
    const wizard = read("src/app/kayit/signup-wizard.tsx");
    expect(wizard).toContain("readFirstRunSignupPreset()");
    expect(wizard).toContain('steps.indexOf("account")');
    expect(wizard).toContain("FIRST_RUN_DONE_EVENT");
    const sync = read("src/lib/platform/first-run-sync.ts");
    expect(sync).toContain('"/api/notification-preferences"');
    expect(sync).toContain("preferredStudyHour");
    expect(read("src/components/native/native-onboarding.tsx")).toContain("syncFirstRunAfterLogin()");
  });

  it("stil yalnız akışın kökünde; tasarımın dört yazı tipi yalnız bu akışa bağlı", () => {
    const selectors = css
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/@keyframes [^{]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "")
      .replace(/@media[^{]+\{/g, "")
      .split("}")
      .map((block) => block.split("{")[0].trim())
      .filter(Boolean)
      .flatMap((list) => list.split(",").map((selector) => selector.trim()));
    expect(selectors.length).toBeGreaterThan(150);
    for (const selector of selectors) expect(selector, selector).toMatch(/^(\.cpfr|:where\(\.cpfr\))/);
    for (const name of css.match(/@keyframes ([\w-]+)/g) ?? []) expect(name).toMatch(/@keyframes cpfr-/);
    expect(css).not.toMatch(/font-family:\s*ui-monospace/);
    const layout = read("src/app/layout.tsx");
    expect(layout).not.toMatch(/Newsreader|Caveat\(|Plus_Jakarta_Sans|IBM_Plex_Mono/);
    const fonts = read("src/components/native/first-run/first-run-fonts.ts");
    // 10 Aralık 2026: dosyalar depoda (`fonts/`); kurulum Google'a bağlanmaz (bkz. ilk-acilis-yazi-tipleri-yerel.test.ts).
    for (const name of ["jakarta", "plex-mono", "newsreader-italic", "caveat"]) expect(fonts).toContain(`./fonts/${name}-latin.woff2`);
    expect(fonts.match(/latin-ext/g)?.length).toBeGreaterThanOrEqual(4);
    for (const variable of ["--font-fr-sans", "--font-fr-mono", "--font-fr-serif", "--font-fr-hand"]) {
      expect(fonts).toContain(variable);
      expect(css).toContain(`var(${variable}`);
    }
    // Vurgu kelimesi: tırnaklı italik (tasarımdaki `.h1 .s`).
    expect(css.replace(/\s+/g, " ")).toMatch(/\.cpfr \.h1 \.s \{ font-family: var\(--fr-serif\); font-style: italic; font-weight: 500;/);
  });

  it("geçişler: soru girişi, kurdele, perde, dairesel açılış ve hareket azaltma", () => {
    const flat = css.replace(/\s+/g, " ");
    // Soru → soru: çıkış 200 ms; başlık kelimeleri 750 ms, öğeler 650 ms, aynı eğri.
    expect(flat).toMatch(/\.cpfr \.st \{[^}]*transition: opacity 0\.2s ease-in, transform 0\.2s ease-in, filter 0\.2s ease-in/);
    expect(flat).toMatch(/\.cpfr \.e \{[^}]*animation: cpfr-en 0\.65s cubic-bezier\(0\.16, 1, 0\.3, 1\) backwards/);
    expect(flat).toMatch(/\.cpfr \.h1 span \{[^}]*animation: cpfr-wd 0\.75s cubic-bezier\(0\.16, 1, 0\.3, 1\) backwards/);
    // Kurdele kalıcı: yer, açı ve ölçek 1,2 sn'de değişir; beş sahne.
    expect(flat).toMatch(/\.cpfr \.amb \{[^}]*transition: transform 1\.2s cubic-bezier\(0\.22, 1, 0\.36, 1\)/);
    for (const scene of ["hero", "q", "mid", "ring", "low"]) expect(flat).toContain(`.cpfr.a-${scene} .amb`);
    // Kurdele perdesi 950 ms; hedef kilitlenince daire 800 ms açılır, 650 ms kapanır.
    expect(flat).toMatch(/animation: cpfr-wp 0\.95s cubic-bezier\(0\.65, 0, 0\.35, 1\) both/);
    expect(flat).toMatch(/animation: cpfr-rvi 0\.8s cubic-bezier\(0\.7, 0, 0\.2, 1\) both/);
    expect(flat).toMatch(/animation: cpfr-rvo 0\.65s cubic-bezier\(0\.7, 0, 0\.2, 1\) both/);
    expect(flat).toMatch(/@media \(prefers-reduced-motion: reduce\)/);
    const screen = read("src/components/native/first-run/native-first-run.tsx");
    expect(screen).toMatch(/const LEAVE_MS = 210;/);
    expect(screen).toMatch(/const WIPE_SWAP_MS = 440;/);
    expect(screen).toContain("reducedMotion()");
  });
});
