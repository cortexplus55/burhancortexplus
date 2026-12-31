// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ParentPayConfirm } from "@/components/billing/veli/parent-pay-confirm";
import { ParentWhatsAppLink } from "@/components/billing/parent-whatsapp-link";
import { ParentPayForm } from "@/components/billing/parent-pay-form";
import ParentPayThanksPage from "@/app/odeme/veli/tesekkurler/page";

vi.mock("@/components/legal/read-gate", () => ({
  ReadGate: ({ onChange }: { onChange: (value: unknown) => void }) => (
    <button type="button" onClick={() => onChange({ checked: true, evidence: null })}>Okudum</button>
  ),
}));
vi.mock("@/components/ui/checkbox", () => ({
  Checkbox: ({ onCheckedChange }: { onCheckedChange: (v: boolean) => void }) => (
    <button type="button" onClick={() => onCheckedChange(true)}>Onaylıyorum</button>
  ),
}));

const fetchMock = vi.fn();
const props = { studentFirst: "Ada", planName: "Plus", token: "linkA" };
const orderId = "cp" + "a".repeat(28);
const second = "cp" + "b".repeat(28);
const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const advance = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", fetchMock.mockReset());
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("Veli ödeme ekranları", () => {
  it("bağlantısız veya siparişsiz teşekkür adresinde onay ve yoklama yok", () => {
    const { rerender } = render(<ParentPayThanksPage />);
    expect(screen.getByTestId("veli-unverified")).toBeTruthy();
    rerender(<ParentPayConfirm {...props} orderId={null} />);
    expect(screen.getByTestId("veli-unverified")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("geri dönüşte önceki siparişin geç cevabını yok sayar", async () => {
    const late = Promise.withResolvers<Response>();
    fetchMock.mockReturnValueOnce(late.promise)
      .mockResolvedValueOnce(response({ paid: false })).mockResolvedValueOnce(response({ paid: true }));
    const { rerender } = render(<ParentPayConfirm {...props} orderId={orderId} />);
    rerender(<ParentPayConfirm {...props} orderId={second} />);
    late.resolve(response({ paid: true }));
    await advance();
    expect(screen.getByTestId("veli-waiting")).toBeTruthy();
    expect(fetchMock.mock.calls[0]![1].signal.aborted).toBe(true);
    expect(JSON.parse(fetchMock.mock.calls[1]![1].body)).toEqual({ scope: "order", token: "linkA", siparis: second });
    await advance(2000);
    expect(screen.getByTestId("veli-paid")).toBeTruthy();
    await advance(5000);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("süre dolduğunda ödenmiş saymaz ve yoklamayı keser", async () => {
    fetchMock.mockResolvedValueOnce(response({ paid: true }, 410));
    render(<ParentPayConfirm {...props} orderId={orderId} />);
    await advance(130_000);
    expect(screen.getByTestId("veli-unverified")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("öğrencinin ilk bağlantısına gelen geç yanıt ikinci paketi açmaz", async () => {
    const late = Promise.withResolvers<Response>();
    const link = (token: string) => response({ token, planName: token, url: "https://example.test", whatsappUrl: "https://wa.me/" });
    fetchMock.mockResolvedValueOnce(link("linkA")).mockReturnValueOnce(late.promise)
      .mockResolvedValueOnce(link("linkB")).mockResolvedValueOnce(response({ paid: false }))
      .mockResolvedValueOnce(response({ paid: true }));
    render(<ParentWhatsAppLink choices={[
      { key: "plus", planId: "a", name: "Plus", priceKurus: 10000 },
      { key: "sigma", planId: "b", name: "Sigma", priceKurus: 20000 },
    ]} />);
    fireEvent.click(screen.getByTestId("veli-wa-button"));
    await advance();
    fireEvent.click(screen.getByRole("radio", { name: /Sigma/ }));
    fireEvent.click(screen.getByTestId("veli-wa-button"));
    await advance();
    late.resolve(response({ paid: true, plus: true, payment: { status: "paid" } }));
    await advance();
    expect(screen.getByTestId("veli-wa-ready")).toBeTruthy();
    expect(fetchMock.mock.calls[3]![0]).toBe("/api/billing/parent-link/status");
    expect(JSON.parse(fetchMock.mock.calls[3]![1].body)).toEqual({ scope: "link", token: "linkB" });
    await advance(5000);
    expect(screen.getByTestId("veli-wa-paid").textContent).toContain("linkB");
  });

  it("iframe yalnız bu ödeme oturumunda dönen siparişe göre doğrulanır", async () => {
    fetchMock.mockResolvedValueOnce(response({ merchantOid: orderId, iframeUrl: "https://www.paytr.com/odeme/guvenli/test" }))
      .mockResolvedValueOnce(response({ paid: false })).mockResolvedValueOnce(response({ paid: true }));
    render(<ParentPayForm token="linkA" studentName="Ada" planName="Plus" priceLabel="100 TL" />);
    fireEvent.click(screen.getByText("Okudum"));
    fireEvent.click(screen.getByText("Onaylıyorum"));
    fireEvent.change(screen.getByLabelText(/E-posta/), { target: { value: "veli@example.test" } });
    fireEvent.submit(screen.getByTestId("veli-form"));
    await advance();
    expect(screen.getByTitle("PayTR güvenli ödeme")).toBeTruthy();
    expect(JSON.parse(fetchMock.mock.calls[1]![1].body)).toEqual({ scope: "order", token: "linkA", siparis: orderId });
    await advance(3000);
    expect(screen.getByTestId("veli-paid")).toBeTruthy();
  });
});
