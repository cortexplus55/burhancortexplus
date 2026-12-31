// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

/*
  Mobil doğrudan kayıt (10 Aralık 2026, PR-2): ilk açılış akışının "Planını kaydet" sayfası kaydı kendi içinde bitirir.
  - Onay kuralı tek yerde (`signup-consent.ts`); web kayıt sihirbazı ve uygulama aynı kuralı ve aynı iletileri okur.
  - E-postayla hesap açma (`email-signup.ts`) ve kaydı tamamlama (`finish-signup.ts`) ortak; sihirbaz ve
    `/kayit/tamamla` da onları kullanır.
  - Cevaplar web sihirbazının yüküyle aynı biçime çevrilir (`first-run-signup.ts`); TYT/AYT gibi sınıfı söylemeyen
    hedefte tek soru (sınıf).
*/

const auth = vi.hoisted(() => ({ signInWithPassword: vi.fn(async () => ({ error: null as null | { message: string } })) }));
const actions = vi.hoisted(() => ({ completeSignup: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth: { signInWithPassword: auth.signInWithPassword } }) }));
vi.mock("@/app/kayit/actions", () => ({ completeSignup: actions.completeSignup }));

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
const evidence = { version: "2026-11-26", openedAt: "2026-12-10T10:00:00.000Z", confirmedAt: "2026-12-10T10:01:00.000Z", scrolledToEnd: true };
const readOk = { checked: true, evidence };
const unread = { checked: false, evidence: null };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  window.localStorage.clear();
});

describe("onay kuralı tek yerde", async () => {
  const consent = await import("@/lib/legal/signup-consent");

  it("sıra: yaş → KVKK → Kullanım Koşulları; iletiler sihirbazdakiyle aynı", () => {
    expect(consent.signupConsentIssue(null, readOk, readOk)).toEqual({ key: "age", message: "Yaşını seç." });
    expect(consent.signupConsentIssue({ minor: true, guardianAck: false }, readOk, readOk)?.key).toBe("age");
    expect(consent.signupConsentIssue({ minor: false, guardianAck: false }, unread, readOk)).toEqual({
      key: "kvkk",
      message: consent.SIGNUP_CONSENT_MESSAGES.kvkk,
    });
    // İşaretli ama kanıtsız (metin açılmadan) sayılmaz.
    expect(consent.signupConsentIssue({ minor: false, guardianAck: false }, readOk, { checked: true, evidence: null })?.key).toBe("terms");
    expect(consent.signupConsentIssue({ minor: true, guardianAck: true }, readOk, readOk)).toBeNull();
  });

  it("kabul alanları yalnız gerçekten verilene true; kanıt yalnız okunan metinlerden", () => {
    expect(consent.signupAcceptance(null, readOk, unread)).toEqual({ kvkkAccepted: true });
    expect(consent.signupAcceptance({ minor: false, guardianAck: false }, readOk, readOk)).toEqual({
      kvkkAccepted: true,
      termsAccepted: true,
      ageConfirmed: true,
    });
    expect(Object.keys(consent.signupConsentEvidence(readOk, unread))).toEqual(["kvkk_aydinlatma"]);
  });

  it("web sihirbazı ve uygulama aynı kuralı ve ortak hesap açma yolunu kullanır", () => {
    const wizard = read("src/app/kayit/signup-wizard.tsx");
    expect(wizard).toContain("signupConsentIssue(");
    expect(wizard).toContain("createEmailAccount(");
    expect(wizard).not.toMatch(/fetch\("\/api\/auth\/signup"/);
    const flow = read("src/components/native/first-run/native-first-run.tsx");
    expect(flow).toContain("signupConsentIssue(");
    expect(flow).toContain("createEmailAccount(");
    // 10 Aralık 2026: Apple / Google ortak bileşenden; kayıtta dönüş `/kayit/tamamla`, onaylar ve yük önce.
    expect(flow).toContain('next={ui.sheet === "login" ? invite ?? (saveApproved ? PLAN_TRANSFER_PATH : "/ogretmen") : "/kayit/tamamla"}');
    expect(flow).toContain('prepare={ui.sheet === "login" ? prepareLogin : () => prepareSignup() !== null}');
    expect(read("src/app/kayit/tamamla/finalizer.tsx")).toContain("completeSignupWithRetry(");
  });
});

describe("e-postayla hesap açma (ortak)", async () => {
  const { createEmailAccount, EMAIL_SIGNUP_FAILED } = await import("@/lib/auth/email-signup");
  const body = {
    email: "ece@example.com",
    password: "Guclu1234",
    fullName: "Ece",
    consentAcceptedAt: "2026-12-10T10:00:00.000Z",
    consentEvidence: {},
    termsAccepted: true,
    kvkkAccepted: true,
    ageConfirmed: true,
  };
  const noWait = async () => undefined;
  const reply = (status: number, json: unknown) => new Response(JSON.stringify(json), { status });

  it("200 → giriş yapılır", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply(200, { ok: true })));
    expect(await createEmailAccount(body, noWait)).toEqual({ kind: "signed-in" });
    expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: "ece@example.com", password: "Guclu1234" });
  });

  it("hesap açıldı ama giriş olmadı → 'created'", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply(200, { ok: true })));
    auth.signInWithPassword.mockResolvedValueOnce({ error: { message: "x" } });
    expect(await createEmailAccount(body, noWait)).toEqual({ kind: "created" });
  });

  it("4xx sunucunun iletisini döner, yeniden denenmez", async () => {
    const fetch = vi.fn(async () => reply(409, { error: "Bu e-postayla bir hesap var." }));
    vi.stubGlobal("fetch", fetch);
    expect(await createEmailAccount(body, noWait)).toEqual({ kind: "error", message: "Bu e-postayla bir hesap var." });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("5xx ya da ağ kopması bir kez daha denenir; ikisi de düşerse genel ileti", async () => {
    const flaky = vi.fn().mockResolvedValueOnce(reply(503, {})).mockResolvedValueOnce(reply(200, { ok: true }));
    vi.stubGlobal("fetch", flaky);
    expect(await createEmailAccount(body, noWait)).toEqual({ kind: "signed-in" });
    expect(flaky).toHaveBeenCalledTimes(2);
    const down = vi.fn(async () => {
      throw new TypeError("network");
    });
    vi.stubGlobal("fetch", down);
    expect(await createEmailAccount(body, noWait)).toEqual({ kind: "error", message: EMAIL_SIGNUP_FAILED });
    expect(down).toHaveBeenCalledTimes(2);
  });
});

describe("kaydı tamamlama (ortak)", async () => {
  const { completeSignupWithRetry, SIGNUP_SESSION_MISSING } = await import("@/lib/auth/finish-signup");
  const payload = { role: "student" as const, fullName: "Ece" };

  it("oturum bulunamadı: yeniden denenir; başka hata hemen döner", async () => {
    actions.completeSignup
      .mockResolvedValueOnce({ ok: false, error: SIGNUP_SESSION_MISSING })
      .mockResolvedValueOnce({ ok: false, error: SIGNUP_SESSION_MISSING })
      .mockResolvedValueOnce({ ok: true, redirectTo: "/ogretmen" });
    const onRetry = vi.fn();
    expect(await completeSignupWithRetry(payload, { onRetry, wait: async () => undefined })).toEqual({ ok: true, redirectTo: "/ogretmen" });
    expect(onRetry).toHaveBeenCalledTimes(2);
    actions.completeSignup.mockReset();
    actions.completeSignup.mockResolvedValue({ ok: false, error: "Profil kaydedilemedi." });
    expect(await completeSignupWithRetry(payload, { wait: async () => undefined })).toEqual({ ok: false, error: "Profil kaydedilemedi." });
    expect(actions.completeSignup).toHaveBeenCalledTimes(1);
  });
});

describe("akışın cevapları → kayıt yükü", async () => {
  const fr = await import("@/lib/platform/first-run");
  const { GRADE_OPTIONS } = await import("@/lib/parity/signup");
  const kayit = await import("@/lib/platform/first-run-signup");
  const base = { ...fr.EMPTY_ANSWERS, name: "  Ece ", goal: "yks" as const, detail: "tyt", style: "adim" as const };

  it("TYT sınıfı söylemez: tek soru (sınıf); seçenekler kayıttaki değerler", () => {
    expect(fr.missingSignupField(base)).toBe("grade");
    for (const choice of fr.SIGNUP_GRADE_CHOICES) expect(GRADE_OPTIONS as readonly string[]).toContain(choice);
    expect(fr.missingSignupField({ ...base, grade: "11. sınıf" })).toBeNull();
    expect(fr.signupPresetFrom({ ...base, grade: "Mezun" }).gradeLevel).toBe("Mezun");
    // Ayrıntı sınıfı söylüyorsa sınıf sorulmaz ve seçilen sınıf ayrıntıyı ezmez.
    const lise = { ...fr.EMPTY_ANSWERS, name: "Ali", goal: "okul" as const, detail: "s12" };
    expect(fr.missingSignupField(lise)).toBeNull();
    expect(fr.signupPresetFrom({ ...lise, grade: "Mezun" }).gradeLevel).toBe("12. sınıf");
    // Saklı cevaplarda bilinmeyen sınıf atılır.
    expect(fr.parseAnswers(JSON.stringify({ ...base, grade: "99. sınıf" }))?.grade).toBe("");
    expect(fr.parseAnswers(JSON.stringify({ ...base, grade: "12. sınıf" }))?.grade).toBe("12. sınıf");
  });

  it("soğuk açılışta yalnız uygulama adresinden gelen davet bir kez işlenir", async () => {
    const { consumeLaunchInvite } = await import("@/lib/platform/native-auth");
    const path = "/hazirlik-davet/sinif.11111111-2222-4333-8444-555555555555.1893456000000." + "a".repeat(43);
    const url = "https://cortexplus.app" + path;
    const key = "cp.native.invite-launched";
    try {
      expect(consumeLaunchInvite("https://elsewhere.test" + path, false)).toBeNull();
      expect(consumeLaunchInvite("https://cortexplus.app/pay", false)).toBeNull();
      expect(consumeLaunchInvite(url, false)).toBe(path);
      expect(window.sessionStorage.getItem(key)).toBe("1");
      expect(consumeLaunchInvite(url, false)).toBeNull();
      window.sessionStorage.removeItem(key);
      expect(consumeLaunchInvite(url, true)).toBeNull();
      expect(consumeLaunchInvite(url, false)).toBeNull();
    } finally {
      window.sessionStorage.removeItem(key);
    }
  });

  it("davet dönüşünde başka bir yol, ikinci next ve eski hesap hedefi taşınmaz", () => {
    const path = "/hazirlik-davet/sinif.11111111-2222-4333-8444-555555555555.1893456000000." + "a".repeat(43);
    const payload = { role: "student" as const, fullName: "Ece" };
    try {
      for (const unsafe of ["//other.test", "/%252fother.test", "/pay", path + "/..", path + "?next=/pay", "/hazirlik-davet/bozuk"]) {
        window.history.replaceState(null, "", "/kayit?next=" + encodeURIComponent(unsafe));
        expect(kayit.readFirstRunInvite()).toBeUndefined();
        expect(kayit.firstRunEmailSignupBody(payload, "a@example.test", "test", unsafe).next).toBeUndefined();
        window.localStorage.setItem("cortex-signup-next", path);
        kayit.stashSignupPayload(payload, unsafe);
        expect(window.localStorage.getItem("cortex-signup-next")).toBeNull();
      }
      window.history.replaceState(null, "", "/kayit?next=" + encodeURIComponent(path) + "&next=/pay");
      expect(kayit.readFirstRunInvite()).toBeUndefined();
    } finally {
      window.history.replaceState(null, "", "/");
      kayit.clearSignupPayload();
    }
  });

  it("yük web sihirbazının biçiminde; e-posta gövdesi aynı alanlardan", () => {
    const payload = kayit.firstRunSignupPayload(
      { ...base, grade: "12. sınıf" },
      { age: { minor: false, guardianAck: false }, kvkk: readOk, terms: readOk },
      { referralCode: "ABC123", now: new Date("2026-12-10T10:02:00.000Z") },
    );
    expect(payload).toMatchObject({
      role: "student",
      fullName: "Ece",
      gradeLevel: "12. sınıf",
      learningGoal: "YKS · TYT",
      tutorStyle: "step_by_step",
      referralCode: "ABC123",
      consentAcceptedAt: "2026-12-10T10:02:00.000Z",
      kvkkAccepted: true,
      termsAccepted: true,
      ageConfirmed: true,
    });
    const email = kayit.firstRunEmailSignupBody(payload, " ece@example.com ", "Guclu1234");
    expect(email).toMatchObject({ email: "ece@example.com", fullName: "Ece", gradeLevel: "12. sınıf", referralCode: "ABC123" });
    kayit.stashSignupPayload(payload);
    expect(JSON.parse(window.localStorage.getItem("cortex-signup-payload") ?? "{}").fullName).toBe("Ece");
    kayit.clearSignupPayload();
    expect(window.localStorage.getItem("cortex-signup-payload")).toBeNull();
  });
});

describe("görünüm", () => {
  it("eksik satır vurgulanır; okuma penceresi akışın üstünde ve görünür", () => {
    const css = read("src/styles/first-run.css").replace(/\s+/g, " ");
    expect(css).toContain(".cpfr .cr[data-missing] {");
    expect(css).toContain(".cpfr .cs .cp-age-choice { min-height: 44px;");
    const native = read("src/styles/native-app.css").replace(/\s+/g, " ");
    expect(native).toContain("> :not(.cpfr):not(:has(.cp-legal-dialog))");
    expect(native).toMatch(/body:has\(> \.cpfr\) \.cp-legal-dialog \{ z-index: 141; \}/);
  });
});

describe("sınıf sorusu görünür kalır", () => {
  it("TYT sınıfı söylemez: soru sınıf seçildikten sonra da sorulur; lise ayrıntısında hiç sorulmaz", async () => {
    const fr = await import("@/lib/platform/first-run");
    const tyt = { ...fr.EMPTY_ANSWERS, name: "Ece", goal: "yks" as const, detail: "tyt" };
    expect(fr.signupAsksGrade(tyt)).toBe(true);
    expect(fr.missingSignupField(tyt)).toBe("grade");
    const picked = { ...tyt, grade: "12. sınıf" };
    expect(fr.signupAsksGrade(picked)).toBe(true);
    expect(fr.missingSignupField(picked)).toBeNull();
    expect(fr.signupAsksGrade({ ...fr.EMPTY_ANSWERS, name: "Ali", goal: "okul" as const, detail: "s12" })).toBe(false);
  });
});
