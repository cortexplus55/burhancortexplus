// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ConversationModeSetting } from "@/components/settings/conversation-mode-setting";
import { readVoicePrefs, VOICE_PREFS_KEY } from "@/lib/tutor/realtime/voice-prefs";

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("Sesli ders ayarı", () => {
  it("eski kapalı bas-konuş değerini izin saymaz ve yalnız açık seçimle eller serbeste geçer", () => {
    localStorage.setItem(VOICE_PREFS_KEY, JSON.stringify({ voice: "cedar", speed: 0.9, pushToTalk: false }));
    render(<ConversationModeSetting />);
    const control = screen.getByRole("switch", { name: "Sürekli dinleme" }) as HTMLInputElement;
    expect(control.checked).toBe(false);
    expect(screen.getByText("Bas konuş")).toBeTruthy();
    fireEvent.click(control);
    expect(readVoicePrefs()).toEqual({ voice: "cedar", speed: 0.9, pushToTalk: false });
    expect(screen.getByText("Eller serbest")).toBeTruthy();
    fireEvent.click(control);
    expect(readVoicePrefs().pushToTalk).toBe(true);
  });

  it("depolama kapalıyken sürekli dinlemeyi seçilmiş göstermez", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("storage denied"); });
    render(<ConversationModeSetting />);
    const control = screen.getByRole("switch", { name: "Sürekli dinleme" }) as HTMLInputElement;
    fireEvent.click(control);
    expect(control.checked).toBe(false);
    expect(screen.getByRole("alert").textContent).toMatch(/kaydedilemedi/);
  });
});
