// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PhoneUploadClient } from "@/components/parity/phone-upload-client";

const storageUpload = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({ storage: { from: () => ({ uploadToSignedUrl: storageUpload }) } }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  storageUpload.mockReset();
});

async function send(reply: unknown) {
  const post = vi.fn(async (url: string) => {
    if (url.endsWith("/prepare")) {
      return Response.json({ path: "user/doc/not.pdf", token: "token", documentId: "doc", mimeType: "application/pdf" });
    }
    if (url.endsWith("/complete")) return Response.json(reply);
    return Response.json({ valid: true, many: true });
  });
  vi.stubGlobal("fetch", post);
  const { container } = render(<PhoneUploadClient token="test" purpose="hazirlik" />);
  await screen.findByRole("button", { name: "Dosya seç" });
  const note = new File(["%PDF-1.7", new Uint8Array(4 * 1024 * 1024)], "not.pdf", { type: "application/octet-stream" });
  fireEvent.change(container.querySelector("input[type=file]")!, { target: { files: [note] } });
}

it("QR üzerinden gönderilen PDF, depodan yanıt kaybolsa bile sunucunun onayıyla bir kez eklenir", async () => {
  storageUpload.mockRejectedValue(new TypeError("network"));
  await send({ ok: true, documentId: "doc" });
  expect((await screen.findByRole("status")).textContent).toContain("1 dosya gönderildi");
  expect(storageUpload).toHaveBeenCalledTimes(1);
  expect(storageUpload.mock.calls[0][2].type).toBe("application/pdf");
});

it("QR yüklemesi başka belgenin onayını başarı saymaz", async () => {
  storageUpload.mockResolvedValue({ error: null });
  await send({ ok: true, documentId: "wrong" });
  expect((await screen.findByRole("alert")).textContent).toContain("1 dosya gönderilemedi");
  expect(screen.queryByRole("status")).toBeNull();
  expect(storageUpload).toHaveBeenCalledTimes(1);
});
