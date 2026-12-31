import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { primeTutorVoice, playTutorVoice, resetTutorVoiceForTests, stopTutorVoice } from "@/lib/teacher/tutor-voice";

const prefs = vi.hoisted(() => ({ character: "bilge" }));
vi.mock("@/lib/teacher/character-client", () => ({ readTeacherCharacterMirror: () => prefs.character }));
vi.mock("@/lib/speech/tutor-speech-lines", () => ({ splitForFastStart: (text: string) => text.split("|") }));

class Player {
  paused = true;
  src = "";
  played: string[] = [];
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  pause = vi.fn();
  play = vi.fn(() => {
    this.played.push(this.src);
    return Promise.resolve();
  });
}
let player: Player;
let request: ReturnType<typeof vi.fn<typeof fetch>>;
const clips = (...urls: string[]) => Response.json({ parts: urls.map((url) => ({ url, durationMs: 500 })) });
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const events = () => ({ onStart: vi.fn(), onEnd: vi.fn(), onProblem: vi.fn() });

beforeEach(() => {
  prefs.character = "bilge";
  player = new Player();
  request = vi.fn<typeof fetch>();
  vi.stubGlobal("window", {});
  vi.stubGlobal("Audio", class { constructor() { return player; } });
  vi.stubGlobal("fetch", request);
});
afterEach(() => {
  resetTutorVoiceForTests();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("öğretmen yanıtını dinleme", () => {
  it("ses hazırlığında yerel WAV bağlantısını tekrar kullanır ve sunucu isteği yapmaz", () => {
    const release = vi.spyOn(URL, "revokeObjectURL");
    primeTutorVoice();
    const url = player.src;
    expect(url).toMatch(/^blob:/);
    primeTutorVoice();
    expect(player.played).toEqual([url, url]);
    expect(request).not.toHaveBeenCalled();
    resetTutorVoiceForTests();
    expect(release).toHaveBeenCalledWith(url);
  });

  it("ilk cümle biterken ikinci yanıt gecikse de yalnız bir kez başlar ve biter", async () => {
    const later = Promise.withResolvers<Response>();
    request.mockResolvedValueOnce(clips("ilk")).mockReturnValueOnce(later.promise);
    const h = events();
    playTutorVoice("ilk|son", h);
    await tick();
    player.onended!();
    expect(h.onEnd).not.toHaveBeenCalled();
    later.resolve(clips("son"));
    await tick();
    expect(player.played).toEqual(["ilk", "son"]);
    player.onended!();
    expect(h.onStart).toHaveBeenCalledTimes(1);
    expect(h.onEnd).toHaveBeenCalledTimes(1);
    expect(h.onProblem).not.toHaveBeenCalled();
  });

  it("iptal edilen iki isteğin geç yanıtı yeni sesi başlatamaz veya durduramaz", async () => {
    const old = Promise.withResolvers<Response>();
    request.mockReturnValueOnce(old.promise).mockResolvedValueOnce(clips("son")).mockResolvedValueOnce(clips("yeni"));
    const h = events();
    const cancel = playTutorVoice("eski|son", h);
    stopTutorVoice();
    for (const [, options] of request.mock.calls) expect(options?.signal?.aborted).toBe(true);
    playTutorVoice("yeni", events());
    await tick();
    cancel();
    old.resolve(clips("eski"));
    await tick();
    expect(player.played).toEqual(["yeni"]);
    expect(player.onended).toBeTypeOf("function");
    expect(h.onProblem).not.toHaveBeenCalled();
  });

  it("son bölüm kredi engeline takılırsa ilkini okur ve tek uyarı verir", async () => {
    request.mockResolvedValueOnce(clips("ilk")).mockResolvedValueOnce(
      Response.json({ code: "INSUFFICIENT_CREDITS" }, { status: 402 }),
    );
    const h = events();
    playTutorVoice("ilk|son", h);
    await tick();
    expect(h.onProblem).not.toHaveBeenCalled();
    player.onended!();
    expect(h.onProblem).toHaveBeenCalledWith("insufficient_credits");
    expect(h.onEnd).not.toHaveBeenCalled();
  });

  it("bir parçanın geç reddi sonraki parçayı durdurmaz", async () => {
    const late = Promise.withResolvers<void>();
    request.mockResolvedValueOnce(clips("bir", "iki"));
    player.play.mockReturnValueOnce(late.promise);
    const h = events();
    playTutorVoice("metin", h);
    await tick();
    player.onended!();
    late.reject(new Error("eski parça"));
    await tick();
    expect(player.played).toEqual(["iki"]);
    expect(h.onEnd).not.toHaveBeenCalled();
    expect(h.onProblem).not.toHaveBeenCalled();
    player.onended!();
    expect(h.onEnd).toHaveBeenCalledTimes(1);
  });

  it("oynatma başarısızsa sessizce cümle atlamaz ve bozuk kaydı yeniden kullanmaz", async () => {
    const late = Promise.withResolvers<void>();
    request.mockResolvedValueOnce(clips("bozuk", "son")).mockResolvedValueOnce(clips("yenilendi"));
    player.play.mockReturnValueOnce(late.promise);
    const h = events();
    playTutorVoice("aynı", h);
    await tick();
    player.onerror!();
    late.reject(new Error("oynatılamadı"));
    await tick();
    expect(h.onProblem).toHaveBeenCalledTimes(1);
    expect(h.onEnd).not.toHaveBeenCalled();
    playTutorVoice("aynı", events());
    await tick();
    expect(player.played).toEqual(["yenilendi"]);
  });

  it("tekrarda önbelleği kullanır, öğretmen değişince ve bağlantı süresi dolunca yeniler", async () => {
    request.mockResolvedValueOnce(clips("bilge")).mockResolvedValueOnce(clips("aras")).mockResolvedValueOnce(clips("yeni"));
    playTutorVoice("selam", events());
    await tick();
    playTutorVoice("selam", events());
    prefs.character = "aras";
    playTutorVoice("selam", events());
    await tick();
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 3600_000);
    playTutorVoice("selam", events());
    await tick();
    expect(player.played).toEqual(["bilge", "bilge", "aras", "yeni"]);
    expect(request).toHaveBeenCalledTimes(3);
  });
});

it("K029 • ücret gösterilen inceleme kaydını tek ses isteğiyle okur, yeniden dinleyince belleği kullanır", async () => {
  request.mockResolvedValueOnce(clips("tek"));
  playTutorVoice("ilk|son", { ...events(), singleRequest:true });
  await tick();
  expect(request).toHaveBeenCalledOnce();
  expect(JSON.parse(String(request.mock.calls[0][1]?.body))).toEqual({ text:"ilk|son" });
  player.onended!();
  playTutorVoice("ilk|son", { ...events(), singleRequest:true });
  expect(request).toHaveBeenCalledOnce();
  expect(player.played).toEqual(["tek","tek"]);
});
