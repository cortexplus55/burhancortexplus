// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PaytrFrame, usePaytrCheckout } from "@/components/billing/paytr-frame";
import { useWebPaymentStatus } from "@/components/billing/use-parent-payment-status";

const origin = "https://www.paytr.com";
const url = origin + "/odeme/guvenli/synthetic";
const order = "cp" + "1".repeat(28);

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/pay");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it.each([false, true])("yalnız bu çerçevenin PayTR boyutu geçerli, veli=%s", (parent) => {
  const { unmount } = render(<PaytrFrame url={url} parent={parent} />);
  const frame = screen.getByTitle(parent ? "PayTR güvenli ödeme" : "PayTR ödeme formu") as HTMLIFrameElement;
  const source = frame.contentWindow!;
  const send = vi.spyOn(source, "postMessage").mockImplementation(() => {});
  const emit = (data: unknown, from = origin, sender = source) =>
    fireEvent(window, new MessageEvent("message", { origin: from, source: sender, data }));
  fireEvent.load(frame);
  expect(send).toHaveBeenCalledWith(expect.stringMatching(/^\[iFrameSizer\]paytriframe:/), origin);
  emit("[iFrameResizerChild]Ready");
  expect(send).toHaveBeenCalledTimes(2);
  const size = "[iFrameSizer]paytriframe:1272:326:mutationObserver";
  emit(size, origin + ".example.test");
  emit(size, origin, window);
  emit(size.replace("paytriframe", "other"));
  emit(size.replace("1272", "999999"));
  emit(size.replace("1272", "-1"));
  emit(size + ":paid");
  emit({ paid: true });
  expect(frame.style.height).toBe("1100px");
  emit(size);
  expect(frame.style.height).toBe("1272px");
  fireEvent.click(screen.getByRole("button", { name: /genişlet/ }));
  emit("[iFrameSizer]paytriframe:370:326:resize");
  expect(frame.style.height).toBe("1600px");
  expect(frame.contentWindow).toBe(source);
  expect(frame.src).toBe(url);
  fireEvent.click(screen.getByRole("button", { name: /Normal/ }));
  expect(frame.style.height).toBe("440px");
  unmount();
  emit("[iFrameResizerChild]Ready");
  expect(send).toHaveBeenCalledTimes(2);
});

it("load tek başına doğrulama sayılmaz, sessiz çerçeve genişletilebilir", () => {
  vi.useFakeTimers();
  render(<PaytrFrame url={url} />);
  fireEvent.load(screen.getByTitle("PayTR ödeme formu"));
  act(() => vi.advanceTimersByTime(8000));
  expect(screen.getByRole("status").textContent).toContain("boyutu doğrulanamadı");
  expect(screen.getByRole("button", { name: /genişlet/ })).toBeTruthy();
});

it("yenilemede yalnız sipariş kalır, yeni form ve belirteç oluşturulmaz", () => {
  const first = renderHook(usePaytrCheckout);
  for (const unsafe of ["about:blank", origin + ".example.test/odeme/guvenli/x", url + "/../..", url + "?x=1", url.replace("https:", "http:")]) {
    expect(first.result.current.open(order, unsafe)).toBe(false);
  }
  expect(first.result.current.open("invalid", url)).toBe(false);
  act(() => { expect(first.result.current.open(order, url)).toBe(true); });
  expect(window.location.hash).toBe("#odeme-" + order);
  expect(window.location.href).not.toContain("synthetic");
  first.unmount();
  const second = renderHook(usePaytrCheckout);
  expect(second.result.current.orderId).toBe(order);
  expect(second.result.current.url).toBeUndefined();
});

it("ağ hatası, başka sipariş, sahte onay ve bekleyen işlem ödeme sayılmaz", async () => {
  vi.useFakeTimers();
  const get = vi.fn()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(Response.json({ payment: { orderId: "cp" + "2".repeat(28), status: "paid" } }))
    .mockResolvedValueOnce(Response.json({ paid: true }))
    .mockResolvedValueOnce(Response.json({ payment: { orderId: order, status: "pending" } }))
    .mockResolvedValueOnce(Response.json({ payment: { orderId: order, status: "paid" } }));
  vi.stubGlobal("fetch", get);
  const { result } = renderHook(() => useWebPaymentStatus({ scope: "student", siparis: order }, 8000));
  await act(async () => { await vi.advanceTimersByTimeAsync(24000); });
  expect(result.current).toBe("waiting");
  await act(async () => { await vi.advanceTimersByTimeAsync(24000); });
  expect(result.current).toBe("paid");
  expect(get).toHaveBeenCalledTimes(5);
  for (const [path] of get.mock.calls) expect(path).toBe("/api/payments/status?siparis=" + order);
});
