// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ContextHelp } from "@/components/support/context-help";
import { withEvidence, helpArea, supportGroups } from "@/lib/support/context";
import { evidenceSchema, readEvidence } from "@/lib/support/evidence";
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
describe("bağlama göre yardım", () => {
  it("ekleri kendiliğinden seçmez ve konuya kimlik veya URL eklemez", async () => {
    const post = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    vi.stubGlobal("fetch", post);
    render(<ContextHelp path="/ders/student-id?token=private" />);
    fireEvent.click(screen.getByText("Bu ekran için yardım"));
    fireEvent.click(screen.getByText("Destek talebi gönder"));
    await waitFor(() => expect(screen.getByText("Taleplerimi gör").getAttribute("href")).toBe("/destek"));
    expect(post).toHaveBeenCalledTimes(1);
    const body = JSON.parse(post.mock.calls[0][1].body);
    expect(body).toEqual({ category: "teknik", subject: "Ders desteği", message: "Ders ekranında sorun yaşıyorum." });
    expect(withEvidence(body.message, {})).toBe(body.message);
  });
  it("yalnız seçili ekler gönderilir, görsel pikselleri ve kişisel metin okunmaz", async () => {
    const post = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    vi.stubGlobal("fetch", post);
    render(<><main><button>secret@example.test</button></main><ContextHelp path="/profil" /></>);
    const node = screen.getByText("secret@example.test");
    vi.spyOn(node,"getBoundingClientRect").mockReturnValue({ top: 0, left: 0, right: 100, bottom: 60, width: 100, height: 60 } as DOMRect);
    fireEvent.click(screen.getByText("Bu ekran için yardım"));
    fireEvent.click(screen.getByLabelText(/Maskelenmiş ekran yerleşimini/));
    const tech = screen.getByLabelText(/Ekran boyutu/);
    fireEvent.click(tech);
    fireEvent.click(tech);
    fireEvent.click(screen.getByText("Destek talebi gönder"));
    await waitFor(() => expect(screen.getByText("Taleplerimi gör")).toBeTruthy());
    const body = JSON.parse(post.mock.calls[0][1].body);
    expect(body.layout).toMatch(/^[01]{240}$/);
    expect(body.diagnostic).toBeUndefined();
    expect(post.mock.calls[0][1].body).not.toContain("secret");
    expect(readEvidence(withEvidence("mesaj", { layout: body.layout })).layout).toBe(body.layout);
  });
  it("ham veri, ekran adresi ve cihaz kimliği reddedilir, benzer konular gruplanır", () => {
    expect(evidenceSchema.safeParse({ layout: "data:image/png,secret" }).success).toBe(false);
    expect(evidenceSchema.safeParse({ diagnostic: { size: "telefon", online: true, id: "secret" } }).success).toBe(false);
    expect(helpArea("/sinav-hazirligi/secret")).toBe("exam");
    expect(supportGroups([{ subject: "Ders desteği" }, { subject: "Ders   desteği " }])).toEqual([["ders desteği", 2]]);
  });
});
