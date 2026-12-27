import { beforeEach, describe, expect, it, vi } from "vitest";
const { rpc, purge } = vi.hoisted(() => ({ rpc: vi.fn(), purge: vi.fn() }));
vi.mock("@/lib/api/guards", () => ({
  withUser: async () => ({ ok: true, ctx: { userId: "owner", service: { rpc } } }),
}));
vi.mock("@/lib/privacy/document-deletion", () => ({ purgeDeletedDocument: purge }));
import { GET, DELETE, PATCH } from "@/app/api/documents/[documentId]/route";

const documentId = "a4bca540-b537-40e3-b034-d45b05c08bea";
const ticket = "6a71483b-5616-426c-9714-4efabc284aa2";
const ctx = { params: Promise.resolve({ documentId }) };
function req(method: string, body?: object) {
  return new Request("https://example.test/api/documents/" + documentId, { method, body: JSON.stringify(body) });
}
describe("belge çöp kutusu API", () => {
  beforeEach(() => vi.resetAllMocks());
  it("önizleme oturuma bağlı ve önbelleksiz", async () => {
    rpc.mockResolvedValue({ data: [] });
    const response = await GET(req("GET"), ctx);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(rpc).toHaveBeenCalledWith("document_trash_impact", { p_user_id: "owner", p_document_id: documentId });
  });
  it("gövdesiz silme yalnız belgeyi geri alınabilir şekilde taşır", async () => {
    rpc.mockResolvedValue({ data: ticket });
    expect((await DELETE(req("DELETE"), ctx)).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("trash_document", { p_user_id: "owner", p_document_id: documentId, p_prep_ids: [] });
    expect(purge).not.toHaveBeenCalled();
  });
  it("göç yoksa önceki kalıcı silme yolunu denemez", async () => {
    rpc.mockResolvedValue({ error: { code: "PGRST202" } });
    expect((await DELETE(req("DELETE"), ctx)).status).toBe(503);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(purge).not.toHaveBeenCalled();
  });
  it("istemci sürenin dolduğunu veya başka kullanıcıyı bildiremez", async () => {
    expect((await PATCH(req("PATCH", { ticket, action: "expire" }), ctx)).status).toBe(400);
    expect((await DELETE(req("DELETE", { userId: "other" }), ctx)).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("eski bilet ve geri alma işlemi dosyaya dokunmaz", async () => {
    rpc.mockResolvedValueOnce({ data: false }).mockResolvedValueOnce({ data: true });
    expect((await PATCH(req("PATCH", { ticket, action: "purge" }), ctx)).status).toBe(409);
    expect((await PATCH(req("PATCH", { ticket, action: "restore" }), ctx)).status).toBe(200);
    expect(purge).not.toHaveBeenCalled();
  });
  it("kalıcı işlem kuyrukta kaldığında tamamlandı demez", async () => {
    rpc.mockResolvedValue({ data: true });
    purge.mockResolvedValue(false);
    const response = await PATCH(req("PATCH", { ticket, action: "purge" }), ctx);
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ ok: true, status: "pending" });
    expect(purge).toHaveBeenCalledWith({ rpc }, "owner", documentId);
  });
});
