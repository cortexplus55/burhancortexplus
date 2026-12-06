// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

/*
  Mobil ilk açılış akışı v2 (6 Aralık 2026, ürün sahibinin onayladığı tasarım): karşılamadan "Planımı kaydet"e 18 adım.
  - Kurallar saf (`first-run.ts`): zorunlu seçim, atlanabilir adımlar, geri, hedef değişince sıfırlama, dakika dağılımı,
    saat → hatırlatma, cevapların kayıttaki bildiğimiz değerlere eşlemesi.
  - Ekran yalnız uygulamada, cihaz başına bir kez; eski karşılamayı görmüş cihaz yeniden görmez.
  - Hesap akışta açılmaz: son sayfa kayıt sihirbazına bırakır (onaylar orada), cevaplar ön dolum olarak taşınır.
  - Misafire söz: paket kilidi yok (Merkezi Kredi), "Plus" etiketi yazılmaz; hatırlatma sözü yalnız ürünün saatlerinde.
  - Geçiş süreleri ve eğrileri stil dosyasında sabit (onaylanan tasarımın ölçüleri).
*/

const native = vi.hoisted(() => ({ value: true, platform: "ios" as "ios" | "android" }));
const nav = vi.hoisted(() => ({ push: vi.fn(), pathname: "/kayit" }));
const haptic = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => undefined, push: nav.push }),
  usePathname: () => nav.pathname,
}));
vi.mock("@/lib/platform/native", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/platform/native")>();
  return { ...actual, isNativeApp: () => native.value, getNativePlatform: () => (native.value ? native.platform : "web"), triggerHaptic: haptic };
});
vi.mock("@/components/native/first-run/first-run-fonts", () => ({ FIRST_RUN_FONT_CLASS: "fr-fonts" }));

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
  window.localStorage.clear();
});

describe("kurallar (saf)", async () => {
  const fr = await import("@/lib/platform/first-run");
  const { GRADE_OPTIONS, GOAL_OPTIONS } = await import("@/lib/parity/signup");
  const { WELCOME_GIFT_SENTENCE } = await import("@/lib/billing/free-tier-copy");
  const { STUDY_SLOTS } = await import("@/lib/notifications/schedule");

  it("zorunlu seçim yapılmadan ana düğme kapalı; atlanabilir adımlar listeli", () => {
    const empty = fr.EMPTY_ANSWERS;
    for (const step of [fr.STEP.name, fr.STEP.goal, fr.STEP.detail, fr.STEP.examDate, fr.STEP.subjects, fr.STEP.pains, fr.STEP.demo, fr.STEP.learn, fr.STEP.source]) {
      expect(fr.nextBlocked(step, empty), `adım ${step}`).toBe(true);
    }
    for (const step of [fr.STEP.welcome, fr.STEP.minutes, fr.STEP.time, fr.STEP.style, fr.STEP.ready]) {
      expect(fr.nextBlocked(step, empty), `adım ${step}`).toBe(false);
    }
    expect(fr.nextBlocked(fr.STEP.name, { ...empty, name: "E" })).toBe(true);
    expect(fr.nextBlocked(fr.STEP.name, { ...empty, name: "Elif" })).toBe(false);
    expect([...fr.SKIPPABLE].sort((a, b) => a - b)).toEqual([fr.STEP.examDate, fr.STEP.subjects, fr.STEP.pains, fr.STEP.demo, fr.STEP.learn, fr.STEP.source]);
    // Ad, hedef ve sınıf atlanamaz: kayıt sihirbazının ön dolumu bunlara dayanır.
    for (const step of [fr.STEP.name, fr.STEP.goal, fr.STEP.detail]) expect(fr.SKIPPABLE).not.toContain(step);
  });

  it("geri: ara ekranlara dönülmez; ilk ekranda, plan kurulurken ve plan hazırda geri yok", () => {
    expect(fr.previousStep(fr.STEP.welcome)).toBeNull();
    expect(fr.previousStep(fr.STEP.name)).toBe(fr.STEP.welcome);
    expect(fr.previousStep(fr.STEP.goal)).toBe(fr.STEP.name);
    expect(fr.previousStep(fr.STEP.time)).toBe(fr.STEP.commit);
    for (const step of [fr.STEP.done, fr.STEP.build, fr.STEP.ready]) expect(fr.previousStep(step)).toBeNull();
    expect([...fr.WIPE_INTO]).toEqual([fr.STEP.meet, fr.STEP.done, fr.STEP.ready]);
  });

  it("hedef değişince ayrıntı ve dersler sıfırlanır; aynı hedefte kalır", () => {
    const before = { ...fr.EMPTY_ANSWERS, goal: "okul" as const, detail: "s11", subjects: ["Fizik"] };
    expect(fr.withGoal(before, "okul")).toBe(before);
    expect(fr.withGoal(before, "uni")).toMatchObject({ goal: "uni", detail: "", subjects: [] });
    expect(fr.subjectsFor("uni", "tip").map((item) => item.title)).toContain("Anatomi");
    expect(fr.subjectsFor("okul", "s9").map((item) => item.title)).toContain("Matematik");
  });

  it("her ayrıntı kayıttaki sınıf ve hedef değerine yazılır (yeni alan yok)", () => {
    const goals = GOAL_OPTIONS.map((goal) => goal.label);
    for (const goal of fr.GOALS) {
      expect(fr.DETAILS[goal.id].length).toBeGreaterThan(0);
      for (const detail of fr.DETAILS[goal.id]) {
        expect(GRADE_OPTIONS, `${goal.id}/${detail.id}`).toContain(detail.gradeLevel);
        expect(goals, `${goal.id}/${detail.id}`).toContain(detail.learningGoal);
      }
    }
    const preset = fr.signupPresetFrom({ ...fr.EMPTY_ANSWERS, name: " elif ", goal: "yks", detail: "y12", subjects: ["Anatomi", "Fizik"], style: "sokr" });
    expect(preset).toEqual({ fullName: "elif", gradeLevel: "12. sınıf", learningGoal: "YKS hazırlık", focusSubject: "Fizik", tutorStyle: "hints_first" });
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

  it("saat: etiket, aralık ve hatırlatma sözü yalnız ürünün saatlerinde", () => {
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
    expect(fr.reminderNote(18)).toContain("19:00");
    expect(fr.reminderNote(7)).toContain("Ayarlar");
    expect(fr.reminderNote(7)).not.toMatch(/07|08|09/);
  });

  it("misafire söz: paket kilidi ve fiyat yazılmaz; hediye cümlesi tek kaynaktan", () => {
    // 3 Aralık 2026 (Merkezi Kredi): paket bazlı özellik kilidi yok; öğrenme yollarında "Plus" etiketi olmaz.
    const text = JSON.stringify([fr.COPY, fr.SUBS, fr.HEADLINES, fr.GOALS, fr.LEARN, fr.SOURCES, fr.STYLES, fr.DEMO]);
    expect(text).not.toMatch(/₺|PayTR|Plus'a özel|yalnız Plus|%\s?100|milyon|değerlendirme|yıldızlı/i);
    expect(JSON.stringify(fr.LEARN)).not.toMatch(/plus/i);
    expect(fr.COPY.sheetGift).toBe(WELCOME_GIFT_SENTENCE);
    expect(fr.COPY.sheetNote).toContain("onay");
  });

  it("saklanan cevap doğrulanır: bozuk kayıt null, tanınmayan değer atılır", () => {
    expect(fr.parseAnswers("{")).toBeNull();
    expect(fr.parseAnswers(null)).toBeNull();
    const parsed = fr.parseAnswers(JSON.stringify({ name: "Elif", goal: "x", detail: "s9", minutes: 999, startHour: 3, style: "?", learn: ["oku", "uçarak"], pains: ["anla", "zz"] }));
    expect(parsed).toMatchObject({ name: "Elif", goal: "", detail: "", minutes: fr.MINUTES_MAX, startHour: fr.HOUR_MIN, style: "adim", learn: ["oku"], pains: ["anla"] });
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

  const tick = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
  const next = () => {
    fireEvent.click(screen.getByRole("button", { name: /^(Devam|Ücretsiz başla|Hadi başlayalım|Planımı hazırla)/ }));
    tick(1200);
  };
  const choose = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

  function walkToReady(onClose = vi.fn()) {
    render(<NativeFirstRun onClose={onClose} />);
    next();
    fireEvent.change(screen.getByLabelText(fr.COPY.nameLabel), { target: { value: "elif" } });
    next();
    tick(4000);
    next();
    choose(/YKS & LGS Kampı/);
    next();
    choose("12. sınıf · YKS");
    next();
    choose("2–4 hafta içinde");
    next();
    choose("Fizik");
    next();
    choose(/Anlamadan ezberliyorum/);
    next();
    choose(/50 N/);
    next();
    next();
    // Hedefi kilitle: klavye ve ekran okuyucu yolu (detail 0).
    fireEvent.click(screen.getByRole("button", { name: fr.COPY.slideLabel }), { detail: 0 });
    tick(3000);
    next();
    choose(/Okuyarak/);
    next();
    next();
    choose(/Fotoğraf çek/);
    next();
    tick(4000);
    tick(12_000);
    return onClose;
  }

  it("mutlu yol: 18 adım, sonda kayıt sayfası; cevaplar saklanır ve sihirbaza ön dolum olur", () => {
    const onClose = walkToReady();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("Elif");
    expect(screen.getByText("YKS & LGS · 12. sınıf · YKS")).toBeTruthy();
    expect(screen.getByText("Fizik")).toBeTruthy();
    choose(fr.COPY.save);
    const sheet = screen.getByRole("dialog", { name: /Çalışma planını kaydet/ });
    expect(sheet.textContent).toContain(fr.COPY.sheetNote);
    expect(sheet.textContent).toContain(fr.COPY.sheetGift);
    // Hesap akışta açılmaz: giriş düğmeleri ve onay kutuları kayıt sihirbazında.
    expect(sheet.querySelectorAll("button").length).toBe(3);
    expect(sheet.textContent).not.toMatch(/Apple ile|Google ile devam/);
    choose(new RegExp(fr.COPY.createAccount));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(fr.FIRST_RUN_KEY)).toBe("1");
    expect(storage.readFirstRunSignupPreset()).toEqual({
      fullName: "elif",
      gradeLevel: "12. sınıf",
      learningGoal: "YKS hazırlık",
      focusSubject: "Fizik",
      tutorStyle: "step_by_step",
    });
    // Zaten kayıt sayfasındayız: yönlendirme yok, sihirbaz olayla dolar.
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("zorunlu adımda düğme kapalı; deneme cevabı kilitlenir ve karşılaştırma gelir", () => {
    render(<NativeFirstRun onClose={() => undefined} />);
    next();
    expect((screen.getByRole("button", { name: /^Devam/ }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(fr.COPY.nameLabel), { target: { value: "Can" } });
    expect(screen.getByText(/Merhaba Can!/)).toBeTruthy();
    next();
    tick(4000);
    next();
    choose(/Okul yazılıları/);
    next();
    choose("9. sınıf");
    next();
    choose(fr.COPY.skip);
    tick(1200);
    choose(fr.COPY.skip);
    tick(1200);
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
    expect(screen.getByRole("dialog", { name: /çıkıyor musun/ })).toBeTruthy();
    choose(fr.COPY.exitLeave);
    tick(1500);
    expect(screen.getByRole("button", { name: new RegExp(fr.COPY.start) })).toBeTruthy();
    expect(storage.readFirstRunAnswers()).toBeNull();
    // İlk ekranda geri tuşu akışa takılmaz (uygulamanın kendi davranışı çalışır).
    expect(runNativeBackHandler()).toBe(false);
  });

  it("çalışma zamanı ve öğrenme biçimi: hatırlatma notu dürüst; dokunulan kart yerinde açılır", () => {
    render(<NativeFirstRun onClose={() => undefined} />);
    next();
    fireEvent.change(screen.getByLabelText(fr.COPY.nameLabel), { target: { value: "Elif" } });
    next();
    tick(4000);
    next();
    choose(/Üniversite Vize/);
    next();
    choose("Tıp");
    next();
    for (let i = 0; i < 4; i += 1) {
      choose(fr.COPY.skip);
      tick(1200);
    }
    next();
    fireEvent.click(screen.getByRole("button", { name: fr.COPY.slideLabel }), { detail: 0 });
    tick(3000);
    expect(screen.getByText("İkindi")).toBeTruthy();
    expect(screen.getByText(fr.reminderNote(18))).toBeTruthy();
    choose("Sabah");
    expect(screen.getByText(fr.reminderNote(7))).toBeTruthy();
    next();
    const podcast = screen.getByRole("button", { name: /Dinleyerek/ });
    expect(podcast.textContent).not.toMatch(/Plus/);
    fireEvent.click(podcast);
    expect(podcast.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText(/Ada & Kerem/)).toBeTruthy();
  });

  it("kapı: yalnız uygulamada, kayıt ve girişte, cihaz başına bir kez; eski karşılamayı görmüş cihaz görmez", async () => {
    vi.useRealTimers();
    const view = render(<NativeFirstRunGate />);
    expect(await screen.findByRole("button", { name: new RegExp(fr.COPY.start) })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(fr.COPY.login) }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(nav.push).toHaveBeenCalledWith("/giris");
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

  it("stil yalnız akışın kökünde; iki yazı tipi yalnız bu akışa bağlı", () => {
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
    expect(layout).not.toMatch(/Newsreader|Caveat\(/);
    expect(read("src/components/native/first-run/first-run-fonts.ts")).toMatch(/latin-ext/);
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
