// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { CramSheetView } from "@/components/parity/cram-sheet-view";
import { cramConcepts, cramPrompt, verifiedCramSources } from "@/lib/learning/cram-concepts";
import { buildCramSheet } from "@/lib/learning/cram-sheet";
import { readLessonV3 } from "@/lib/learning/lesson-v3";

const doc = { id: "11111111-1111-4111-8111-111111111111", file_name: "Ders.pdf",
  status: "completed", mime_type: "application/pdf", part_of: null, deleted_at: null };
const text = "Bu evre ışık varlığında tilakoit zarında gerçekleşir.";
const page = { document_id: doc.id, page_number: 2, clean_text: text, text_content: null };
const ref = { file: doc.file_name, page: 2 };
const row = { title: "Tilakoit", kind: "remember" as const, text };
const lesson = readLessonV3({ format: 3, title: "Özet", screens: [
  { heading: "İlk sayfa", blocks: [{ type: "formula", formula: { title: "Bağıntı", expression: "A = B + C" } }],
    source: { file: doc.file_name, page: 1 } },
  { heading: "İkinci sayfa", source: ref, blocks: [{ type: "note", note: { title: row.title, tone: row.kind, body: text } }] },
  { heading: "Son sayfa", blocks: [{ type: "note", note: { title: "Solunum", tone: "exam", body: "Glikoliz sitoplazmada gerçekleşir." } }] },
] })!;
const sheet = buildCramSheet({ topics: [{ key: "k", label: "Ders" }], lessons: [{ topicKey: "k", lesson }],
  weakSpots: [{ text: "Kişisel yanılgı açıklaması", topic: "Ders" }],
  boardNotes: [{ title: "Özel defter", lines: ["Kişisel tahta notumu hatırla."] }],
  resolveSource: verifiedCramSources([doc], [page, { ...page, page_number: 1, clean_text: "A = B + C" }]) });

function open(scope = "bir", prepId = "hazirlik") {
  const concepts = cramConcepts(sheet, scope, prepId);
  return render(<CramSheetView sheet={sheet} prepTitle="Kişisel başlık" examDay={null} homeHref="/"
    share={{ url: "/davet/gizli", qrSrc: "/test.png", whatsappHref: "https://example.com/" }} study={{ scope, prepId, concepts }} />);
}
const click = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals(); });

it("K049 · kaynak yalnız özgün ders maddesiyle taşınır, kişisel kayıtlar ve davet kavram olmaz", () => {
  const list = cramConcepts(sheet, "bir", "p");
  expect(sheet.weakSpots).toHaveLength(1);
  expect(sheet.sections.some(s => s.source === "board")).toBe(true);
  expect(list).toHaveLength(3);
  expect(list.find(c => c.kind === "formula")?.source?.page).toBe(1);
  const concept = list.find(c => c.title === row.title)!;
  expect(concept.source).toEqual({ documentId: doc.id, page: 2, fileName: doc.file_name });
  expect(cramPrompt(concept).split("\n")[0]).toContain(row.title);
  expect(cramPrompt(concept)).toContain(text);
  expect(cramPrompt(concept)).not.toMatch(/A =|Solunum|Kişisel|Özel|Ders\.pdf/);
  expect(cramConcepts(sheet, "iki", "p").some(c => c.id === concept.id)).toBe(false);
  expect(cramConcepts(sheet, "bir", "q").some(c => c.id === concept.id)).toBe(false);
});

it("K049 · benzer ad, eş ad, başka belge, eksik sayfa ve ilgisiz metin kaynak sayılmaz", () => {
  const lookup = verifiedCramSources([doc], [page]);
  for (const bad of [{ file: "Ders" }, { ...ref, file: "Başka.pdf" }, { ...ref, page: 3 }, { ...ref, page: 0 }]) {
    expect(lookup(bad, row)).toBeUndefined();
  }
  expect(lookup(ref, { ...row, text: "Bir başka dersin ifadesi." })).toBeUndefined();
  expect(verifiedCramSources([doc], [{ ...page, clean_text: "x = 30" }])(ref,
    { kind: "formula", text: "x = 3", title: null })).toBeUndefined();
  expect(verifiedCramSources([doc, { ...doc, id: "other" }], [page])(ref, row)).toBeUndefined();
  expect(verifiedCramSources([doc], [{ ...page, document_id: "other" }])(ref, row)).toBeUndefined();
  expect(verifiedCramSources([{ ...doc, deleted_at: "2026" }], [page])(ref, row)).toBeUndefined();
  expect(verifiedCramSources([{ ...doc, part_of: "copy" }], [page])(ref, row)).toBeUndefined();
});

it("K049 · boş seçim tümünü basmaz, yeniden açılan işaret hesap ve hazırlığa özeldir", () => {
  open();
  click(/Önemliler/);
  expect(screen.getByRole("status").textContent).toMatch(/Henüz/);
  expect(screen.queryByRole("button", { name: /PDF olarak/ })).toBeNull();
  click(/Kavramlar/);
  expect(screen.getByText("Kaynak sayfa bulunamadı.")).toBeTruthy();
  click(/Önemli · Tilakoit/);
  expect(JSON.stringify(localStorage)).not.toContain("Tilakoit");
  for (const [account, prep] of [["iki", "hazirlik"], ["bir", "diğer"]]) {
    cleanup(); open(account, prep); click(/Önemliler/);
    expect(screen.queryByText(text)).toBeNull();
  }
  cleanup(); open(); click(/Önemliler/);
  expect(screen.getByText(text)).toBeTruthy();
  const href = screen.getByRole("link", { name: "Bilge’ye sor" }).getAttribute("href");
  expect(href).toMatch(/^\/deneme-sinavlari\/hazirlik\/sohbet\?kavram=[a-f0-9]{64}&secim=onemli$/);
  click(/A4 Kağıt/);
  expect(document.body.textContent).not.toMatch(/Solunum|Bağıntı|Kişisel başlık|Kişisel yanılgı|Özel defter/);
  expect(document.querySelector(".cp-cram-qr")).toBeNull();
  expect(screen.getByRole("button", { name: /PDF olarak/ })).toBeTruthy();
  click(/Önemli · Tilakoit/);
  expect(screen.queryByText(text)).toBeNull();
  expect(screen.queryByRole("button", { name: /PDF olarak/ })).toBeNull();
});

it("K049 · kişisel bilgi ve davet izni süzgeç ve yıldız değişikliğine taşınmaz", () => {
  open(); click(/A4 Kağıt/);
  const personal = screen.getByLabelText(/PDF’ye kişisel/) as HTMLInputElement;
  const invite = screen.getByLabelText(/PDF’ye hazırlık davetini/) as HTMLInputElement;
  fireEvent.click(personal); fireEvent.click(invite);
  expect(document.querySelector(".cp-cram-qr")).toBeTruthy();
  expect(document.body.textContent).toContain("Özel defter");
  click(/Kavramlar/);
  expect(personal.checked || invite.checked).toBe(false);
  fireEvent.click(personal); fireEvent.click(invite);
  click(/Önemli · Tilakoit/);
  expect(personal.checked || invite.checked).toBe(false);
  expect(document.querySelector(".cp-cram-qr")).toBeNull();
  expect(document.body.textContent).not.toMatch(/Kişisel başlık|Kişisel yanılgı|Özel defter/);
});

it("K049 · çekmece yanlış dosya yanıtında PDF açmaz", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ page: 2, fileName: "Diğer.pdf", kind: "pdf", signedUrl: "/other" }));
  vi.stubGlobal("fetch", fetch);
  open(); click(/Kavramlar/);
  click(/Kaynak sayfayı gör: sayfa 2/);
  expect((await screen.findByRole("alert")).textContent).toMatch(/doğrulanamadı/);
  expect(fetch).toHaveBeenCalledWith(`/api/documents/${doc.id}/page-preview?page=2`, expect.anything());
  expect(document.querySelector("canvas")).toBeNull();
});

it("8.8 · iki PDF aynı adlıysa analiz maddesi sadece kendi doğrulanmış sayfasını açar", () => {
  const newer = { ...doc, id: "22222222-2222-4222-8222-222222222222" };
  const build = (pages: (typeof page & { extraction_ok?: boolean })[]) => buildCramSheet({
    topics: [{ key:"t", label:"Fotosentez" }], lessons: [],
    examPoints: [{ topicKey:"t", points:[text], documentId:newer.id, pages:[2,3] }],
    resolveSource: verifiedCramSources([doc,newer], [page,...pages]),
  }).sections[0].items[0].source;
  const current = { ...page, document_id:newer.id };
  expect(build([current])).toEqual({ documentId:newer.id, fileName:doc.file_name, page:2 });
  expect(build([])).toBeUndefined();
  expect(build([{...current, extraction_ok:false}])).toBeUndefined();
  expect(build([current,{...current,page_number:3}])).toBeUndefined();
});
