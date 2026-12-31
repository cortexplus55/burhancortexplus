// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NativeFirstRunGate } from "@/components/native/native-first-run-gate";
import { NativeFirstRun } from "@/components/native/first-run/native-first-run";
import { runNativeBackHandler } from "@/lib/platform/native-back-intercept";
import { planTransfer, PLAN_TRANSFER_PATH } from "@/lib/platform/guest-plan-transfer";
import { readFirstRunAnswers, firstRunSeen } from "@/lib/platform/first-run-storage";

const nav = vi.hoisted(() => ({push:vi.fn(), replace:vi.fn(), refresh:vi.fn()}));
const auth = vi.hoisted(() => ({getSession:vi.fn(), getUser:vi.fn(), signInWithPassword:vi.fn()}));
vi.mock("next/navigation", () => ({ usePathname: () => "/kayit", useRouter: () => nav }));
vi.mock("@/components/native/first-run/first-run-fonts", () => ({ FIRST_RUN_FONT_CLASS: "" }));
vi.mock("@/lib/platform/native", () => ({ getNativePlatform: () => os, isNativeApp: () => true, triggerHaptic: vi.fn() }));
vi.mock("@/lib/platform/first-run-metric", () => ({ reportFirstRunStep: vi.fn() }));
let waitConfig: Promise<void> | undefined;
let guided = false;
let os = "android";
vi.mock("@/lib/platform/mobile-config-client", () => ({ loadMobileConfig: async () => { await waitConfig; return { firstRunShort: true, guestLesson: guided, nativeOAuth: guided, providers: { apple: true, google: true } }; } }));
vi.mock("@/lib/supabase/client", () => ({createClient:() => ({auth})}));
vi.mock("@/lib/auth/finish-signup", () => ({ completeSignupWithRetry: vi.fn() }));

const local = { name: "TR", voiceURI: "local", lang: "tr-TR", localService: true };
let voices = [local];
const spoken: SpeechSynthesisUtterance[] = [];
const tap = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const end = (index: number) => act(() => {
  const line = spoken[index];
  line.onend?.call(line, {} as SpeechSynthesisEvent);
});

async function open() {
  render(<NativeFirstRun onClose={vi.fn()} />);
  const opener = screen.getByRole("button", { name: /Örnek ders/ });
  fireEvent.click(opener);
  await screen.findByRole("dialog", { name: "Örnek ders" });
  return opener;
}

beforeEach(() => {
  vi.clearAllMocks();
  auth.getSession.mockReset().mockResolvedValue({data:{session:null},error:null});
  auth.getUser.mockReset();
  auth.signInWithPassword.mockReset();
  voices = [local];
  spoken.length = 0;
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  vi.stubGlobal("fetch", vi.fn());
  vi.stubGlobal("SpeechSynthesisUtterance", class {
    constructor(public text: string) {}
  });
  vi.stubGlobal("speechSynthesis", {
    getVoices: () => voices,
    speak: (line: SpeechSynthesisUtterance) => spoken.push(line),
    cancel: vi.fn(),
  });
});
afterEach(() => {
  waitConfig = undefined;
  guided = false;
  os = "android";
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe("kayıttan önceki kısa örnek ders", () => {
  it("yanlış için ipucu verir, yeniden denetir ve kayıt adımlarını atlamaz", async () => {
    await open();
    expect(spoken).toHaveLength(0);
    tap("Hesabı göster");
    expect(screen.getByText("50 N")).toBeTruthy();
    tap("Şimdi ben deneyeyim");
    tap("13 N");
    expect(screen.getByText(/10 \+ 10 \+ 10/)).toBeTruthy();
    tap("3 N");
    expect(screen.getByText(/kalan kütle/)).toBeTruthy();
    tap("30 N");
    expect(screen.getByText(/Doğru!/)).toBeTruthy();
    tap("Tanışmaya geç");
    expect(screen.getByLabelText("Adın")).toBeTruthy();
    expect(readFirstRunAnswers()).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("yerel sesle adım adım ilerler, Android geri düğmesi geç kalan sesi de durdurur", async () => {
    const opener = await open();
    tap("Cihaz sesiyle dinle");
    await waitFor(() => expect(spoken).toHaveLength(1));
    expect(spoken[0].voice).toBe(local);
    end(0);
    await waitFor(() => expect(spoken).toHaveLength(2));
    expect(screen.getByText("50 N")).toBeTruthy();
    act(() => { runNativeBackHandler(); });
    expect(window.speechSynthesis.cancel).toHaveBeenCalled();
    expect(document.activeElement).toBe(opener);
    end(1);
    expect(spoken).toHaveLength(2);
    tap(/Örnek ders/);
    expect(screen.getByText(/Her kutunun kütlesi/)).toBeTruthy();
    tap("Kapat");
    expect(screen.getByRole("button", { name: /Hemen Başla/ })).toBeTruthy();
  });

  it("çevrimiçi sesi kullanmadan aynı örneği sessiz tamamlatır", async () => {
    voices = [{ ...local, localService: false }];
    await open();
    tap("Cihaz sesiyle dinle");
    await screen.findByText(/Yazıyla ilerleyebilirsin/);
    expect(spoken).toHaveLength(0);
    tap("Hesabı göster");
    tap("Şimdi ben deneyeyim");
    tap("Önceki adım");
    expect(screen.getByText("50 N")).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("hedefe göre kayıt öncesi ders", () => {
  async function begin() {
    guided = true;
    await act(async () => { render(<NativeFirstRun onClose={vi.fn()} />); });
    expect(screen.queryByLabelText("Adın")).toBeNull();
    tap("Bir sınava hazırlanıyorum");
    tap("Merkezî sınav");
    tap("YKS");
    expect(screen.getByText(/En çok hangi derste/)).toBeTruthy();
  }

  it("hedefi örneğe taşır, tek ekranda plan sonra isim, dönüşte gizli taslak", async () => {
    await begin();
    tap("Matematik");
    tap("Sessiz başla");
    expect(spoken).toHaveLength(0);
    tap("Örneği göster");
    tap("Şimdi ben deneyeyim");
    tap("24");
    expect(screen.getByText(/Doğru!/)).toBeTruthy();
    tap("Planımı gör");
    expect(screen.getByText(/Yaklaşık 6 dk/)).toBeTruthy();
    expect(screen.getByText(/İki indirimi karşılaştır/)).toBeTruthy();
    expect(screen.queryByLabelText("Adın")).toBeNull();
    expect(auth.getSession).not.toHaveBeenCalled();
    tap("Ücretsiz planımı oluştur");
    fireEvent.change(await screen.findByLabelText("Adın"), { target: { value: "Ekin" } });
    expect(auth.getUser).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(localStorage.getItem("cp.guest.plan.1")).not.toContain("Ekin");
    cleanup();
    await act(async () => { render(<NativeFirstRun onClose={vi.fn()} />); });
    expect(screen.queryByText("Yüzde hesabı")).toBeNull();
    tap("Kaldığım yerden devam et");
    expect(screen.getByText("Yüzde hesabı")).toBeTruthy();
    tap("Kapat");
    tap("Yeni hedef seç");
    expect(localStorage.getItem("cp.guest.plan.1")).toBeNull();
    expect(screen.getByRole("button", { name: "Bir sınava hazırlanıyorum" })).toBeTruthy();
    expect(screen.queryByText("Yüzde hesabı")).toBeNull();
  });

  it("Bilge seçimi ses başlatmak için bekler ve tercihi korur", async () => {
    await begin();
    tap("Bilge seçsin");
    expect(spoken).toHaveLength(0);
    tap("Sesli başla");
    await waitFor(() => expect(spoken[0].text).toMatch(/Yüzde/));
    tap("Kapat");
    tap("YKS");
    tap("Fizik");
    expect(screen.getByRole("button", { name: "Sesli başla" }).className).toContain("cta");
    expect(spoken).toHaveLength(1);
  });
});

describe("K001–K004 · ilk seçim ve söylenen hedef", () => {
  async function openGoal() {
    guided = true;
    await act(async () => { render(<NativeFirstRun onClose={vi.fn()} />); });
    expect(screen.getAllByRole("button").filter(b => b.classList.contains("opt"))).toHaveLength(2);
    expect(screen.queryByText("YKS")).toBeNull();
  }
  it("sınavsız yolu açar, sınav ve sınıf sormaz", async () => {
    await openGoal();
    tap("Bir konuyu öğrenmek istiyorum");
    expect(screen.getByText("Ne öğrenmek istersin?")).toBeTruthy();
    expect(screen.queryByText("Yazılı")).toBeNull();
    tap("İngilizce");
    expect(screen.getByText("Geçmiş zaman")).toBeTruthy();
  });
  it("okul ve merkezi sınavları ayırır, geri hareketi aileye döner", async () => {
    await openGoal();
    tap("Bir sınava hazırlanıyorum");
    tap("Okul veya üniversite sınavı");
    expect(screen.getByText("Vize veya final")).toBeTruthy();
    expect(screen.getByText("Yazılı")).toBeTruthy();
    expect(screen.queryByText("KPSS")).toBeNull();
    act(() => {runNativeBackHandler();});
    tap("Merkezî sınav");
    expect(screen.getByText("YKS")).toBeTruthy();
    expect(screen.getByText("KPSS")).toBeTruthy();
    expect(screen.queryByText("Yazılı")).toBeNull();
  });
  it.each(["yazı","ses"])("%s ile dersini ve sınıfını anlatan öğrenciden aynı bilgiyi tekrar istemez", async mode => {
    const phrase = "10. sınıf fizik yazılıma çalışıyorum";
    await openGoal();
    tap("Bir sınava hazırlanıyorum");
    const input = screen.getByLabelText("Ya da hedefini anlat") as HTMLInputElement;
    if (mode === "ses") {
      class Recognition {
        static available = vi.fn(async () => "available");
        get processLocally() { return true; }
        set processLocally(value: boolean) { expect(value).toBe(true); }
        onresult?: (event: unknown) => void;
        start() { this.onresult?.({results:[[{transcript:phrase}]]}); }
        abort() {}
      }
      vi.stubGlobal("SpeechRecognition", Recognition);
      tap("Sesle yaz · cihazda");
      await waitFor(() => expect(input.value).toBe(phrase));
    } else fireEvent.change(input, {target:{value:phrase}});
    expect(screen.queryByText("Kütle ve ağırlık")).toBeNull();
    tap("Hedefimle devam et");
    expect(screen.getByText("Kütle ve ağırlık")).toBeTruthy();
    expect(screen.queryByText(/En çok hangi derste/)).toBeNull();
    expect(JSON.stringify(localStorage)).not.toContain(phrase);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("yalnız eksik sınıfı sorar, bilinen fizik seçimini korur", async () => {
    await openGoal();
    tap("Bir sınava hazırlanıyorum");
    fireEvent.change(screen.getByLabelText("Ya da hedefini anlat"), {target:{value:"fizik yazılısı"}});
    tap("Hedefimle devam et");
    tap("10. sınıf");
    tap("Devam");
    expect(screen.getByText("Kütle ve ağırlık")).toBeTruthy();
    expect(screen.queryByText(/En çok hangi derste/)).toBeNull();
  });
  it.each(["ios","android"])("K007 · %s kayıt seçeneklerini platforma göre sıralar", async platform => {
    os = platform;
    await openGoal();
    tap("Bir konuyu öğrenmek istiyorum");
    tap("Matematik");
    tap("Sessiz başla");
    tap("Örneği göster");
    tap("Şimdi ben deneyeyim");
    tap("24");
    tap("Planımı gör");
    tap("Ücretsiz planımı oluştur");
    fireEvent.change(await screen.findByLabelText("Adın"), {target:{value:"Ekin"}});
    tap("Devam");
    if (os === "ios") {
      expect(screen.getByText("Apple ile devam et")).toBeTruthy();
      expect(screen.queryByText("Google ile devam et")).toBeNull();
      tap("Diğer kayıt seçenekleri");
    } else expect(screen.queryByText("Apple ile devam et")).toBeNull();
    expect(screen.getByText("Google ile devam et")).toBeTruthy();
    expect(screen.getByText("E-posta ile devam et")).toBeTruthy();
  });
});

it("K005 · yeni konunun ses, tahta, ipucu, cevap ve kayıt öncesi planı ücretsiz kalır", async () => {
  guided = true;
  await act(async () => { render(<NativeFirstRun onClose={vi.fn()} />); });
  tap("Bir sınava hazırlanıyorum");
  const phrase = "YKS matematik doğru orantı öğrenmek istiyorum";
  fireEvent.change(screen.getByLabelText("Ya da hedefini anlat"), {target:{value:phrase}});
  tap("Hedefimle devam et");
  expect(screen.getByText("Doğru orantı")).toBeTruthy();
  expect(spoken).toHaveLength(0);
  tap("Sesli başla");
  await waitFor(() => expect(spoken[0].text).toContain("doğru orantılıdır"));
  end(0);
  await waitFor(() => expect(spoken[1].text).toContain("kişi başına"));
  const part = Number(spoken[1].text.match(/kişi başına (\d+)/)?.[1]);
  expect(screen.getByText(new RegExp("÷ .* = " + part + "$"))).toBeTruthy();
  end(1);
  await waitFor(() => expect(spoken[2].text).toContain("üç kişi"));
  end(2);
  tap(String(part));
  expect(screen.getByText(/Her kişi için/)).toBeTruthy();
  tap(String(part * 3));
  expect(screen.getByText(/Doğru!/)).toBeTruthy();
  tap("Planımı gör");
  expect(screen.getByText("Tarifi daha fazla kişi için uyarla")).toBeTruthy();
  expect(localStorage.getItem("cp.guest.plan.1")).toContain('"sample":"ratio"');
  expect(JSON.stringify(localStorage)).not.toContain(phrase);
  expect(fetch).not.toHaveBeenCalled();
});

describe("3.1 · mevcut hesap ve planı kaydeden misafir", () => {
  const account = {id:"student-A", user_metadata:{full_name:"Selin Yılmaz"}};
  async function preview() {
    guided = true;
    const onClose = vi.fn();
    await act(async () => { render(<NativeFirstRun onClose={onClose} />); });
    tap("Bir konuyu öğrenmek istiyorum");
    tap("Matematik");
    tap("Sessiz başla");
    tap("Örneği göster");
    tap("Şimdi ben deneyeyim");
    tap("24");
    tap("Planımı gör");
    expect(screen.queryByLabelText("Adın")).toBeNull();
    expect(auth.getSession).not.toHaveBeenCalled();
    return onClose;
  }

  it("ilk ekrandan kayıtlı hesaba e-postayla girişte adı tekrar istemez", async () => {
    guided = true;
    const onClose = vi.fn();
    auth.signInWithPassword.mockResolvedValue({data:{user:account},error:null});
    await act(async () => { render(<NativeFirstRun onClose={onClose} />); });
    tap(/Hesabın var mı/);
    tap("E-posta ile devam et");
    expect(screen.queryByLabelText("Adın")).toBeNull();
    fireEvent.change(screen.getByLabelText("E-posta"),{target:{value:"selin@example.test"}});
    fireEvent.change(screen.getByLabelText("Şifre"),{target:{value:"test-only"}});
    tap(/^Giriş yap$/);
    await waitFor(()=>expect(nav.push).toHaveBeenCalledWith("/ogretmen"));
    expect(auth.signInWithPassword).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText("Adın")).toBeNull();
    expect(readFirstRunAnswers()).toBeNull();
    expect(firstRunSeen()).toBe(true);
  });

  it.each(["ios", "android"])("%s · örnek sırasında geri gelen hesap planı kendi kimliğiyle açar", async platform=>{
    os=platform;
    const close=await preview();
    auth.getSession.mockResolvedValue({data:{session:{user:account}},error:null});
    auth.getUser.mockResolvedValue({data:{user:account},error:null});
    tap("Ücretsiz planımı oluştur");
    expect(screen.queryByLabelText("Adın")).toBeNull();
    await waitFor(()=>expect(nav.replace).toHaveBeenCalledWith(PLAN_TRANSFER_PATH));
    expect(auth.getUser).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
    expect(firstRunSeen()).toBe(true);
    expect(screen.queryByLabelText("Adın")).toBeNull();
    expect(planTransfer("student-B")).toBeNull();
    expect(planTransfer(account.id)?.draft).toMatchObject({sample:"math",goal:"genel"});
    expect(JSON.stringify([sessionStorage,localStorage])).not.toContain("Selin");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("anonim oturumda ad yalnız kaydet anında görünür, eski cihaz adı alınmaz", async()=>{
    const close=await preview();
    const anonymous={...account, is_anonymous:true};
    auth.getSession.mockResolvedValue({data:{session:{user:anonymous}},error:null});
    auth.getUser.mockResolvedValue({data:{user:anonymous},error:null});
    tap("Ücretsiz planımı oluştur");
    expect((await screen.findByLabelText("Adın") as HTMLInputElement).value).toBe("");
    expect(close).not.toHaveBeenCalled();
    expect(nav.replace).not.toHaveBeenCalled();
    expect(firstRunSeen()).toBe(false);
  });

  it("doğrulamada hesap değişirse planı aktarmaz, taslağı korur ve yeniden denenebilir",async()=>{
    const close=await preview();
    auth.getSession.mockResolvedValue({data:{session:{user:account}},error:null});
    auth.getUser.mockResolvedValueOnce({data:{user:{...account,id:"student-B"}},error:null});
    tap("Ücretsiz planımı oluştur");
    await screen.findByText(/Oturumunu doğrulayamadım/);
    expect(close).not.toHaveBeenCalled();
    expect(planTransfer()).toBeNull();
    expect(localStorage.getItem("cp.guest.plan.1")).toContain('"sample":"math"');
    expect(firstRunSeen()).toBe(false);
    auth.getSession.mockResolvedValue({data:{session:null},error:null});
    tap("Ücretsiz planımı oluştur");
    expect(await screen.findByLabelText("Adın")).toBeTruthy();
  });

  it("doğrulamayı beklerken çift dokunuş ve geri, sonradan işlem başlatmaz",async()=>{
    const close=await preview();
    const result=Promise.withResolvers<unknown>();
    auth.getSession.mockResolvedValue({data:{session:{user:account}},error:null});
    auth.getUser.mockReturnValue(result.promise);
    tap("Ücretsiz planımı oluştur");
    tap("Ücretsiz planımı oluştur");
    await waitFor(()=>expect(auth.getUser).toHaveBeenCalledTimes(1));
    tap("Kapat");
    await act(async()=>result.resolve({data:{user:account},error:null}));
    expect(close).not.toHaveBeenCalled();
    expect(nav.replace).not.toHaveBeenCalled();
    expect(firstRunSeen()).toBe(false);
    expect(planTransfer()).toBeNull();
  });
});

it("K001 · temiz açılışta ayar gecikince ilk dokunuşu eski kayıt akışı alamaz", async () => {
  guided = true;
  let ready = () => {};
  waitConfig = new Promise<void>(resolve => { ready = resolve; });
  await act(async () => { render(<NativeFirstRunGate />); });
  expect(screen.queryByRole("button", { name: /Hemen Başla/ })).toBeNull();
  expect(screen.queryByLabelText("Adın")).toBeNull();
  await act(async () => { ready(); await waitConfig; });
  fireEvent.click(await screen.findByRole("button", { name:"Bir sınava hazırlanıyorum" }));
  tap("Merkezî sınav");
  tap("YKS");
  tap("Matematik");
  tap("Sessiz başla");
  tap("Örneği göster");
  tap("Şimdi ben deneyeyim");
  tap("24");
  expect(screen.getByText(/Doğru!/)).toBeTruthy();
  expect(auth.getSession).not.toHaveBeenCalled();
  expect(screen.queryByLabelText("Adın")).toBeNull();
  tap("Planımı gör");
  expect(screen.getByText(/İki indirimi karşılaştır/)).toBeTruthy();
});

it("K001 · kesintide beklemeyi sınırlar ve mevcut hesap girişini açık tutar", async () => {
  waitConfig = new Promise<void>(() => {});
  render(<NativeFirstRunGate />);
  expect(await screen.findByRole("button", { name: /Hemen Başla/ }, { timeout: 5000 })).toBeTruthy();
  expect(screen.getByRole("button", { name: /Giriş yap/i })).toBeTruthy();
});

it("sınavsız konu · eşleşmeyen metni düzelt, tek örneği beklet ve kapatıp ücretsiz tekrar dinle", async () => {
  guided = true;
  await act(async () => { render(<NativeFirstRun onClose={vi.fn()} />); });
  tap("Bir konuyu öğrenmek istiyorum");
  const enter = (phrase: string) => {
    fireEvent.change(screen.getByLabelText("Ya da konunu anlat"), { target:{value:phrase} });
    tap("Örneği aç");
  };
  enter("Matematikte türev öğrenmek istiyorum");
  expect(screen.getByText(/doğrulanmış bir örnek bulamadım/)).toBeTruthy();
  expect(screen.queryByText("Yüzde hesabı")).toBeNull();
  const phrase = "Matrisin rankını öğrenmek istiyorum";
  enter(phrase);
  tap("Sesli başla");
  await waitFor(() => expect(spoken).toHaveLength(1));
  end(0);
  await waitFor(() => expect(spoken).toHaveLength(2));
  const firstExample = spoken[1].text;
  end(1);
  await waitFor(() => expect(spoken).toHaveLength(3));
  end(2);
  tap("Kapat");
  await waitFor(() => expect(screen.queryByRole("dialog", {name:"Örnek ders"})).toBeNull());
  tap("Bir konuyu öğrenmek istiyorum");
  enter(phrase);
  tap("Sesli başla");
  await waitFor(() => expect(spoken).toHaveLength(4));
  end(3);
  await waitFor(() => expect(spoken[4].text).toBe(firstExample));
  end(4);
  await waitFor(() => expect(spoken[5].text).toBe(spoken[2].text));
  end(5);
  const count = spoken[5].text.match(/[1-9]/g)!.length;
  tap(String(count === 1 ? 2 : 1));
  expect(screen.getByText(/Değerleri toplama/)).toBeTruthy();
  tap(String(count));
  expect(screen.getByText(/Doğru!/)).toBeTruthy();
  tap("Planımı gör");
  expect(screen.getByText("Matrisin rankı")).toBeTruthy();
  expect(JSON.stringify([localStorage,sessionStorage])).not.toContain(phrase);
  expect(fetch).not.toHaveBeenCalled();
});

it("tek ders seçeneği de olsa desteklenmeyen zaman için öğrenci seçmeden plana geçmez", async () => {
  guided = true;
  await act(async () => { render(<NativeFirstRun onClose={vi.fn()} />); });
  tap("Bir sınava hazırlanıyorum");
  fireEvent.change(screen.getByLabelText("Ya da hedefini anlat"), { target:{value:"YDS için İngilizce şimdiki zaman"} });
  tap("Hedefimle devam et");
  expect(await screen.findByText(/doğrulanmış bir örnek bulamadım/)).toBeTruthy();
  expect(screen.queryByText("Sessiz başla")).toBeNull();
  expect(screen.queryByText("Planımı gör")).toBeNull();
  tap("Geçmiş zaman");
  expect(screen.getByText("Sessiz başla")).toBeTruthy();
  expect(fetch).not.toHaveBeenCalled();
});
