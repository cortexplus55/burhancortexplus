// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PTT_HOLD_LABEL, PushToTalk } from "@/components/chat/realtime/push-to-talk";
import { parseVoicePrefs, readVoicePrefs, writeVoicePrefs } from "@/lib/tutor/realtime/voice-prefs";

function mount(compact = false) {
  const hold = vi.fn(), send = vi.fn(), cancel = vi.fn();
  function VoiceControl() {
    const [talkHeld, setTalkHeld] = useState(false);
    return <PushToTalk compact={compact} disabled={false} tutor={{
      talkHeld,
      holdToTalk() { hold(); setTalkHeld(true); },
      releaseTalk() { send(); setTalkHeld(false); },
      cancelTalk() { cancel(); setTalkHeld(false); },
      readLevels: () => ({ input: .25, output: 0 }),
    }} />;
  }
  const view = render(<VoiceControl />);
  const key = screen.getByRole("button", { name: PTT_HOLD_LABEL });
  const pointer = { pointerId: 4, isPrimary: true, button: 0, clientX: 128, clientY: 300 };
  const press = () => fireEvent.pointerDown(key, pointer);
  const up = () => fireEvent.pointerUp(key, pointer);
  const swipe = (clientX: number, clientY: number) => fireEvent.pointerMove(key, { ...pointer, clientX, clientY });
  return { key, hold, send, cancel, press, up, swipe, pointer, unmount: view.unmount };
}
afterEach(() => { cleanup(); window.localStorage.clear(); });

it("eski bir ses veya hız seçimi eller serbest izni sayılmaz", () => {
  expect(readVoicePrefs().pushToTalk).toBe(true);
  expect(parseVoicePrefs('{"pushToTalk":false,"voice":"cedar","speed":1.15}')).toEqual({
    voice: "cedar", speed: 1.15, pushToTalk: true,
  });
  expect(parseVoicePrefs('{"micMode":"hands-free"}').pushToTalk).toBe(true);
  writeVoicePrefs({ voice: "cedar", speed: 1, pushToTalk: false });
  expect(readVoicePrefs().pushToTalk).toBe(false);
  writeVoicePrefs({ ...readVoicePrefs(), pushToTalk: true });
  expect(readVoicePrefs().pushToTalk).toBe(true);
});

describe.each([true, false])("bas-konuş · küçük çubuk %s", compact => {
  it("basılıyken ses dalgasını açar, normal bırakmada tek bir söz gönderir", () => {
    const v = mount(compact);
    expect(v.key.querySelector(".cx-call-bars")).toBeNull();
    v.press();
    expect(v.key.querySelector(".cx-call-bars")).toBeTruthy();
    fireEvent.pointerUp(v.key, { ...v.pointer, pointerId: 7 });
    expect(v.send).not.toHaveBeenCalled();
    v.up();
    fireEvent.lostPointerCapture(v.key, v.pointer);
    fireEvent.click(v.key, { detail: 1 });
    expect(v.send).toHaveBeenCalledOnce();
    expect(v.cancel).not.toHaveBeenCalled();
  });
  it("sola kaydırma ve tarayıcı kesintileri söz göndermez", () => {
    const v = mount(compact);
    v.press();
    v.swipe(45, 303);
    v.up();
    expect(v.cancel).toHaveBeenCalledOnce();
    v.press();
    fireEvent.pointerCancel(v.key, v.pointer);
    v.press();
    fireEvent.lostPointerCapture(v.key, v.pointer);
    expect(v.cancel).toHaveBeenCalledTimes(3);
    expect(v.send).not.toHaveBeenCalled();
  });
  it("yukarı kilitleme kendi pointerup, lostpointercapture ve click olaylarında göndermez", () => {
    const v = mount(compact);
    v.press();
    v.swipe(130, 212);
    v.up();
    fireEvent.lostPointerCapture(v.key, v.pointer);
    fireEvent.click(v.key, { detail: 1 });
    expect(v.send).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Soruyu gönder" })).toBe(v.key);
    v.press();
    v.up();
    fireEvent.click(v.key, { detail: 1 });
    expect(v.hold).toHaveBeenCalledOnce();
    expect(v.send).toHaveBeenCalledOnce();
  });
  it("kilitli kaydı açık iptal, Escape, arka plana geçiş ve ekran kapanışında siler", () => {
    const v = mount(compact);
    const lock = () => { v.press(); v.swipe(127, 196); v.up(); };
    lock();
    fireEvent.click(screen.getByRole("button", { name: "Kaydı iptal et" }));
    lock();
    fireEvent.keyDown(v.key, { key: "Escape" });
    lock();
    fireEvent(window, new Event("pagehide"));
    lock();
    v.unmount();
    expect(v.cancel).toHaveBeenCalledTimes(4);
    expect(v.send).not.toHaveBeenCalled();
  });
  it("klavye ve ekran okuyucuyla basılı tutmadan da soru sorulabilir", () => {
    const v = mount(compact);
    fireEvent.keyDown(v.key, { key: " " });
    fireEvent.keyDown(v.key, { key: " ", repeat: true });
    fireEvent.keyUp(v.key, { key: " " });
    expect(v.hold).toHaveBeenCalledOnce();
    expect(v.send).toHaveBeenCalledOnce();
    fireEvent.keyDown(v.key, { key: "Enter" });
    fireEvent.keyUp(v.key, { key: "Enter" });
    expect(v.send).toHaveBeenCalledOnce();
    fireEvent.keyDown(v.key, { key: "Enter" });
    expect(v.send).toHaveBeenCalledTimes(2);
    fireEvent.click(v.key, { detail: 0 });
    expect(v.send).toHaveBeenCalledTimes(2);
    fireEvent.click(v.key, { detail: 0 });
    expect(v.send).toHaveBeenCalledTimes(3);
  });
});
