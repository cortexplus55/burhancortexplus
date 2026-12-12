// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { FieldError } from "@/components/auth/field-error";
import { useKeyboardVisible } from "@/lib/ui/use-keyboard-visible";

/*
  P3 (12 Aralık 2026): /giris, /kayit ve /kayit/tamamla uygulamanın ilk ekranları. Hata alanın altında, kırmızı ve
  ikonlu; alanlarda doğru klavye ipuçları; klavye açılınca etkin alan görünür; tamamla ekranı ortak durum ekranında.
*/

const ROOT = path.resolve(__dirname, "../..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("FieldError", () => {
  it("mesaj yoksa hiçbir şey çizmez; varsa uyarı rolü, kimlik ve ikonla", () => {
    const { container, rerender } = render(<FieldError id="e1" message={null} />);
    expect(container.textContent).toBe("");
    rerender(<FieldError id="e1" message="Şifreler eşleşmiyor." />);
    const alert = screen.getByRole("alert");
    expect(alert.id).toBe("e1");
    expect(alert.textContent).toBe("Şifreler eşleşmiyor.");
    expect(alert.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });
});

function Form() {
  const ref = useRef<HTMLFormElement>(null);
  useKeyboardVisible(ref);
  return (
    <form ref={ref}>
      <input aria-label="alan" />
    </form>
  );
}

describe("useKeyboardVisible", () => {
  it("kabın içindeki alana odaklanınca alan ortaya kaydırılır", () => {
    vi.useFakeTimers();
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    render(<Form />);
    const input = screen.getByLabelText("alan");
    input.focus();
    fireEvent.focusIn(input);
    vi.advanceTimersByTime(300);
    expect(scroll).toHaveBeenCalledWith(expect.objectContaining({ block: "center" }));
  });
});

describe("kaynak sözleşmesi", () => {
  it("giriş: hata şifre alanının altında, bildirim balonu yok; klavye ipuçları", () => {
    const giris = read("src/app/giris/giris-inner.tsx");
    expect(giris).not.toContain("toast.error");
    expect(giris).toContain('enterKeyHint="next"');
    expect(giris).toContain('enterKeyHint="go"');
    expect(giris).toContain("useKeyboardVisible(formRef)");
  });

  it("kayıt: alan hataları kendi alanlarının altında; klavye ipuçları; 48 px alan sınıfı", () => {
    const kayit = read("src/app/kayit/signup-wizard.tsx");
    for (const id of ["signup-name-error", "signup-email-error", "signup-password-error", "signup-password2-error", "signup-consent-error", "signup-form-error"]) {
      expect(kayit).toContain(`id="${id}"`);
    }
    expect(kayit).not.toMatch(/toast\.error\(issue/);
    expect(kayit).not.toContain('toast.error("Şifreler eşleşmiyor.")');
    expect(kayit.match(/cx-auth-field/g)?.length).toBeGreaterThanOrEqual(4);
    const css = read("src/styles/auth-fields.css");
    expect(css).toMatch(/min-height: 48px/);
    expect(css).toMatch(/env\(safe-area-inset-bottom/);
  });

  it("tamamla: ortak durum ekranı, emoji ve shadcn renk sınıfı yok", () => {
    const finalizer = read("src/app/kayit/tamamla/finalizer.tsx");
    expect(finalizer).toContain("StatusScreen");
    expect(finalizer).not.toMatch(/⚠️|✨/);
    expect(finalizer).not.toContain("bg-primary");
    expect(finalizer).not.toContain("toast.error");
  });
});
