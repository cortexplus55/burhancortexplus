// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { RealtimeCallScreen } from "@/components/chat/realtime/realtime-call-screen";
import { applyCallUpdate, EMPTY_CALL_LINES, type CallLines } from "@/lib/tutor/realtime/call-screen";
import { receiveBoardCard, visibleLesson } from "@/lib/tutor/realtime/board-pages";
import { REPHRASE_LINE, RESUME_SOLUTION, spokenSignLine } from "@/lib/tutor/realtime/lesson-point";
import type { RealtimeTutorController } from "@/lib/tutor/realtime/use-realtime-tutor";
import { buildVoiceMessages } from "@/lib/tutor/realtime-instructions";
import { voiceCommand } from "@/lib/tutor/realtime/voice-command";

afterEach(cleanup);
const question = "Buradaki eksi işareti nereden geldi?";
const row = "İki taraftan da üç çıkarınca x = 8 − 3 kalır.";
const spoken = "Denklem x + 3 = 8 olsun. " + row;
const ask = (lines: CallLines, id: string, text: string, step?: string, final = true, uncertain = false) =>
  applyCallUpdate(lines, { role: "user", text, id, final, uncertain }, [], step).lines;
const answer = (lines: CallLines, id: string, text: string, final = true) =>
  applyCallUpdate(lines, { role: "assistant", text, id, final, upcoming: final ? "" : "Sonuç beş." }, []).lines;
const lesson = answer(ask(EMPTY_CALL_LINES, "q1", "Denklemi nasıl çözerim?"), "a1", spoken, false);
const show = (lines: CallLines) => visibleLesson(lines, lines.currentCard ?? null);
const messages = (text: string, pointedStep?: string, uncertain?: string[]) => buildVoiceMessages({
  instructions: "Öğretmen", seedHistory: [], history: [{ role: "assistant", text }], userText: question, pointedStep, uncertain,
});

it("4.4 • konuşma taslağından sonra yalnız duyulmuş adımı bulur ve modelin son kullanıcı verisine bağlar", () => {
  const draft = ask(lesson, "q2", "Buradaki", undefined, false);
  const line = ask(draft, "q2", question);
  expect(line.focus).toEqual({ step: row, answered: false });
  expect(show(line)).toEqual(show(lesson));
  expect(JSON.stringify(show(line))).not.toContain("Sonuç beş.");
  const prepared = messages(spoken);
  expect(prepared.at(-1)?.content).toContain(JSON.stringify(row));
  expect(prepared[0]?.content).toContain("küçük bir karşı örnek");
  expect(prepared[0]?.content).toContain("bekle");
});

it("4.4 • öğrencinin işaretlediği formülü tutar, farklı açıklamada alıntıyı yeniler, devam edince asıl işleme döner", () => {
  const card = { id: "x", kind: "formula" as const, title: "Denklem", body: "x = 8 − 3" };
  const first = receiveBoardCard(lesson, card);
  const pinned = ask(first, "q2", "Neden böyle yazdık?", card.body);
  const changed = receiveBoardCard(pinned, { ...card, id: "other", body: "x = 5" });
  expect(show(changed)?.card).toEqual(card);
  const sendText = vi.fn();
  const draw = (lines: CallLines) => <RealtimeCallScreen
    tutor={{ status: "listening", muted: false, reconnecting: false, imagesLeft: 3,
      getListeningState: () => "quiet", readLevels: () => ({ input: 0, output: 0 }), sendText } as unknown as RealtimeTutorController}
    characterName="Bilge" clockLine="00:12" notice={null} idleWarning={false}
    lines={lines} settings={null} card={null}
    onType={vi.fn()} onPhoto={vi.fn()} onEnd={vi.fn()} onMinimize={vi.fn()}
  />;
  const { rerender } = render(draw(changed));
  expect(screen.queryByRole("group", {name:"Açıklanan adım"})).toBeNull();
  expect(screen.getByRole("button", {pressed:true}).textContent).toContain("8");
  const explained = answer(changed, "a2", "Eşitliğin iki yanından aynı sayıyı çıkarıyoruz.");
  rerender(draw(explained));
  fireEvent.click(screen.getByRole("button", {name:"Farklı anlat"}));
  expect(sendText).toHaveBeenCalledWith(REPHRASE_LINE, card.body);
  const repeated = ask(explained, "q3", REPHRASE_LINE);
  expect(repeated.focus).toEqual({ step: card.body, answered: false });
  expect(show(repeated)?.card).toEqual(card);
  const reply = answer(repeated, "a3", "Terazinin iki kefesinden de üç taş kaldır.");
  rerender(draw(reply));
  fireEvent.click(screen.getByRole("button", {name:"Devam et"}));
  expect(sendText).toHaveBeenLastCalledWith(RESUME_SOLUTION);
  expect(voiceCommand(RESUME_SOLUTION)).toBeNull();
  const next = ask(reply, "q4", RESUME_SOLUTION);
  expect(next.focus).toBeUndefined();
  expect(show(next)?.key).toEqual("q4");
  expect(show(ask(next, "q5", "Önceki işlemi göster."))?.card).toEqual(card);
});

it("iki satırda aynı işareti görünce tahmin etmez, belirsiz sözü çözmez ve yeni konuya alıntı taşımaz", () => {
  const ambiguous = spoken + " Bir de y = 4 − 3.";
  expect(spokenSignLine(question, ambiguous)).toBeNull();
  expect(messages(ambiguous)[0]?.content).toContain("satırı işaretlemesini iste");
  expect(messages(ambiguous, "y = 4 − 3").at(-1)?.content).toContain(JSON.stringify("y = 4 − 3"));
  expect(messages(spoken, undefined, ["eksi"]).at(-1)?.content).not.toContain(row);
  expect(ask(lesson, "q2", question, undefined, true, true).focus).toBeUndefined();
  expect(spokenSignLine("Eksi beş artı iki kaç?", spoken)).toBeNull();
  const focused = ask(lesson, "q3", question);
  expect(ask(focused, "q4", "Mitozu anlat.").focus).toBeUndefined();
  expect(show(ask(focused, "q4", "Tahtayı temizle."))).toBeNull();
});

it("stüdyodan farklı konuya geçiş eski tahtada kalmaz", () => {
  const flight = answer(ask(EMPTY_CALL_LINES, "u", "Eğik atışı göster."), "a", "Açıyı değiştirelim.");
  const cell = ask(flight, "q", "Hücreyi açıkla.", "Eğik atış 40 derece");
  expect(cell.focus).toBeUndefined();
  expect(show(cell)?.key).toBe("q");
  const code = ask(cell, "q2", "Python öğret.", "Hücre");
  expect(code.focus).toBeUndefined();
  expect(show(code)?.key).toBe("q2");
});
