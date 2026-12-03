import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

/*
  Merkezi Kredi (3 Aralık 2026, Burhan'ın kararı): kesim noktaları ve paket kilitlerinin kaldırılması (A1).
  Ders-bağımsız: hiçbir örnek bir derse ya da senaryoya özel kelime taşımaz.
*/

const reserveCredits = vi.fn<(...args: unknown[]) => unknown>();
const commitCredits = vi.fn(async (..._args: unknown[]) => undefined);
const refundCredits = vi.fn(async (..._args: unknown[]) => undefined);
vi.mock("@/lib/credits/service", () => ({
  reserveCredits: (...args: unknown[]) => reserveCredits(...args),
  commitCredits: (...args: unknown[]) => commitCredits(...args),
  refundCredits: (...args: unknown[]) => refundCredits(...args),
}));

const root = path.resolve(__dirname, "../..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

/** Zincirlenebilir sahte sorgu: her çağrı kendini döndürür, sonunda `result` çözülür. */
function query(result: { data: unknown; error?: unknown }) {
  const chain: Record<string, unknown> = {};
  for (const name of ["select", "eq", "in", "like", "limit", "order", "contains", "is", "neq"]) {
    chain[name] = () => chain;
  }
  chain.maybeSingle = async () => ({ data: Array.isArray(result.data) ? result.data[0] ?? null : result.data, error: result.error ?? null });
  chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve({ data: result.data, error: result.error ?? null }).then(resolve);
  return chain;
}

function serviceWith(results: Array<{ data: unknown; error?: unknown }>) {
  let index = 0;
  return { from: vi.fn(() => query(results[Math.min(index++, results.length - 1)] ?? { data: null })) } as never;
}

beforeEach(() => {
  reserveCredits.mockReset();
  commitCredits.mockClear();
  refundCredits.mockClear();
});

describe("eylem kodu eşlemesi (tarife config.ts'ten)", () => {
  it("yol adımı türü doğru koda gider", async () => {
    const { actionForKind, poolActionForKind } = await import("@/lib/learning/node/shared");
    expect(actionForKind("lesson")).toBe("STUDY_PLAN_GENERATE");
    expect(actionForKind("quiz")).toBe("QUIZ_GENERATE");
    expect(actionForKind("flashcards")).toBe("FLASHCARD_GENERATE");
    expect(actionForKind("true_false")).toBe("TRUE_FALSE_GENERATE");
    expect(actionForKind("spaced")).toBe("SPACED_REVIEW_GENERATE");
    expect(actionForKind("podcast")).toBe("PODCAST_GENERATE");
    expect(actionForKind("oral")).toBe("ORAL_EXAM_GENERATE");
    for (const kind of ["qa", "gaps", "focused", "final_check"] as const) {
      expect(actionForKind(kind)).toBe("PRACTICE_SET_GENERATE");
    }
    expect(poolActionForKind("lesson")).toBe("POOL_LESSON_VIEW");
    expect(poolActionForKind("flashcards")).toBe("POOL_CARDS");
    expect(poolActionForKind("quiz")).toBe("POOL_QUIZ");
  });

  it("bedeller tek kaynaktan", async () => {
    const { actionCreditCost } = await import("@/lib/credits/config");
    expect(actionCreditCost("STUDY_PLAN_GENERATE")).toBe(5);
    expect(actionCreditCost("QUIZ_GENERATE")).toBe(4);
    expect(actionCreditCost("FLASHCARD_GENERATE")).toBe(3);
    expect(actionCreditCost("TRUE_FALSE_GENERATE")).toBe(3);
    expect(actionCreditCost("SPACED_REVIEW_GENERATE")).toBe(3);
    expect(actionCreditCost("PODCAST_GENERATE")).toBe(15);
    expect(actionCreditCost("ORAL_EXAM_GENERATE")).toBe(4);
    expect(actionCreditCost("PRACTICE_SET_GENERATE")).toBe(4);
    expect(actionCreditCost("PRACTICE_EXAM_GENERATE")).toBe(12);
    expect(actionCreditCost("VIDEO_GENERATE")).toBe(20);
    expect(actionCreditCost("SKETCH_VIDEO_GENERATE")).toBe(8);
    expect(actionCreditCost("DUEL_GENERATE")).toBe(4);
    expect(actionCreditCost("STEP_REEXPLAIN")).toBe(1);
    expect(actionCreditCost("AI_CHAT_STANDARD")).toBe(1);
    expect(actionCreditCost("ROADMAP_CREATE")).toBe(2);
    expect(actionCreditCost("CRAM_SHEET_GENERATE")).toBe(3);
    expect(actionCreditCost("POOL_LESSON_VIEW")).toBe(5);
    expect(actionCreditCost("POOL_CARDS")).toBe(3);
    expect(actionCreditCost("POOL_QUIZ")).toBe(4);
  });

  it("ödül tutarları REWARD_CREDITS'ten okunur", async () => {
    const { REWARD_CREDITS } = await import("@/lib/credits/config");
    const { REPORT_GIFT_CREDITS } = await import("@/lib/learning/question-report/copy");
    const { CLONE_REWARD_CREDITS } = await import("@/lib/learning/class-share");
    const { REFERRAL_GIFT_CREDITS } = await import("@/lib/billing/free-meters");
    expect(REPORT_GIFT_CREDITS).toBe(REWARD_CREDITS.questionReport);
    expect(CLONE_REWARD_CREDITS).toBe(REWARD_CREDITS.classClone);
    expect(REFERRAL_GIFT_CREDITS).toBe(REWARD_CREDITS.referral);
  });
});

describe("standart 402 gövdesi", () => {
  it("yetersiz kredi INSUFFICIENT_CREDITS ve eksik tutarı söyler", async () => {
    const { creditRefusalResponse } = await import("@/lib/api/guards");
    const response = creditRefusalResponse({ reason: "insufficient_credits", required: 5, available: 2, deficit: 3 });
    expect(response.status).toBe(402);
    const body = await response.json();
    expect(body).toMatchObject({ code: "INSUFFICIENT_CREDITS", required: 5, available: 2, deficit: 3 });
    expect(typeof body.error).toBe("string");
  });

  it("maliyet sigortası, süren iş ve 150 sayfa sınırı ayrı kodla", async () => {
    const { creditRefusalResponse } = await import("@/lib/api/guards");
    const cap = creditRefusalResponse({ reason: "insufficient_credits", refusal: { kind: "spend_cap" } });
    expect(cap.status).toBe(402);
    expect((await cap.json()).code).toBe("spend_cap_free");
    expect(creditRefusalResponse({ reason: "operation_in_progress" }).status).toBe(409);
    const large = creditRefusalResponse({ reason: "document_too_large" });
    expect(large.status).toBe(422);
    expect((await large.json()).error).toContain("150");
  });
});

describe("belge kademesi", () => {
  it("toplam sayfadan tek kredi; 150'yi aşan belge aralık ister", async () => {
    const { documentSummary, affordablePages } = await import("@/lib/documents/document-charge-preview");
    expect(documentSummary(1)).toMatchObject({ credits: 2, tooLarge: false });
    expect(documentSummary(10)).toMatchObject({ credits: 2 });
    expect(documentSummary(11)).toMatchObject({ credits: 5 });
    expect(documentSummary(150)).toMatchObject({ credits: 10, tooLarge: false });
    expect(documentSummary(151)).toMatchObject({ credits: 10, tooLarge: true, maxPages: 150 });
    expect(affordablePages(100, 40)).toBeNull();
    expect(affordablePages(100, 400)).toBe(150);
    expect(affordablePages(4, 40)).toBe(10);
    expect(affordablePages(1, 5)).toBe(0);
  });

  it("anahtar belgeye bağlı; eski anahtar da okunur", async () => {
    const { documentReservationKey, parseDocumentReservationKey } = await import("@/lib/documents/document-reservation-key");
    const id = "11111111-2222-4333-8444-555555555555";
    expect(documentReservationKey(id)).toBe(`doc:${id}`);
    expect(parseDocumentReservationKey(`doc:${id}`)).toEqual({ documentId: id, firstPage: 1 });
    expect(parseDocumentReservationKey(`document_process_${id}_p41`)).toEqual({ documentId: id, firstPage: 41 });
    expect(parseDocumentReservationKey("başka")).toBeNull();
  });

  it("150 sayfayı aşan belge kredi düşmeden reddedilir", async () => {
    const { chargeDocumentUpload } = await import("@/lib/documents/document-credits");
    const result = await chargeDocumentUpload(serviceWith([{ data: [] }]), { userId: "u", documentId: "d", pages: 151 });
    expect(result).toMatchObject({ ok: false, reason: "document_too_large", maxPages: 150 });
    expect(reserveCredits).not.toHaveBeenCalled();
  });

  it("ilk okuma DOCUMENT_UPLOAD'u sayfa kademesiyle bir kez ayırır", async () => {
    reserveCredits.mockResolvedValue({ ok: true, reservationId: "r1", cost: 5 });
    const { chargeDocumentUpload } = await import("@/lib/documents/document-credits");
    const result = await chargeDocumentUpload(serviceWith([{ data: [] }, { data: [] }]), {
      userId: "u",
      documentId: "d",
      pages: 30,
    });
    expect(result).toMatchObject({ ok: true, reservationId: "r1", credits: 5, alreadyCharged: false });
    expect(reserveCredits).toHaveBeenCalledWith(expect.anything(), "u", "DOCUMENT_UPLOAD", "doc:d", 30, expect.objectContaining({ amount: 5 }));
  });

  it("aynı belge (süren okuma, pencere) ikinci kez ücretlenmez", async () => {
    const { chargeDocumentUpload } = await import("@/lib/documents/document-credits");
    const committed = await chargeDocumentUpload(serviceWith([{ data: [{ id: "r1", status: "committed" }] }, { data: [] }]), {
      userId: "u",
      documentId: "d",
      pages: 30,
    });
    expect(committed).toMatchObject({ ok: true, reservationId: null, alreadyCharged: true, credits: 0 });
    const legacy = await chargeDocumentUpload(serviceWith([{ data: [] }, { data: [{ id: "old", status: "pending" }] }]), {
      userId: "u",
      documentId: "d",
      pages: 30,
    });
    expect(legacy).toMatchObject({ ok: true, reservationId: "old", alreadyCharged: true });
    expect(reserveCredits).not.toHaveBeenCalled();
  });
});

describe("Sınav Sabahı Kağıdı: ilk açılış 3 Kredi, sonra 0", () => {
  it("anahtar hazırlığa bağlı; ilk açılış ayırır ve kesinleştirir", async () => {
    reserveCredits.mockResolvedValue({ ok: true, reservationId: "c1", cost: 3 });
    const { cramSheetCreditKey, unlockCramSheet } = await import("@/lib/learning/cram-sheet-unlock");
    expect(cramSheetCreditKey("p")).toBe("cram:p");
    const result = await unlockCramSheet({} as never, "u", "p");
    expect(result).toEqual({ ok: true, charged: 3, alreadyOpen: false });
    expect(reserveCredits).toHaveBeenCalledWith(expect.anything(), "u", "CRAM_SHEET_GENERATE", "cram:p", 1, expect.anything());
    expect(commitCredits).toHaveBeenCalledWith(expect.anything(), "c1");
  });

  it("zaten açıksa 0 Kredi; kredi yetmezse ret", async () => {
    const { unlockCramSheet } = await import("@/lib/learning/cram-sheet-unlock");
    reserveCredits.mockResolvedValueOnce({ ok: false, reason: "operation_completed" });
    expect(await unlockCramSheet({} as never, "u", "p")).toEqual({ ok: true, charged: 0, alreadyOpen: true });
    reserveCredits.mockResolvedValueOnce({ ok: false, reason: "insufficient_credits", required: 3, available: 1, deficit: 2 });
    const refused = await unlockCramSheet({} as never, "u", "p");
    expect(refused.ok).toBe(false);
    expect(commitCredits).not.toHaveBeenCalled();
  });
});

describe("podcast sesi yalnız öğrencinin kendi senaryosunda ücretsiz", () => {
  it("bilinmeyen senaryo kendi sayılmaz; kayıttaki satırların hepsi eşleşirse sayılır", async () => {
    const { isOwnedPodcastScript } = await import("@/lib/learning/podcast-ownership");
    const lines = [
      { speaker: "Ada", text: "Birinci cümle." },
      { speaker: "Kerem", text: "İkinci cümle." },
    ];
    expect(await isOwnedPodcastScript(serviceWith([{ data: [] }]), "u", lines)).toBe(false);
    const owned = serviceWith([{ data: [{ chapters: [{ lines }] }] }]);
    expect(await isOwnedPodcastScript(owned, "u", lines)).toBe(true);
    const partial = serviceWith([{ data: [{ chapters: [{ lines: [lines[0]] }] }] }, { data: [] }, { data: [] }]);
    expect(await isOwnedPodcastScript(partial, "u", lines)).toBe(false);
  });
});

describe("paket kilitleri kalktı (kaynak taraması)", () => {
  it("silinen kilit modülleri depoda yok", () => {
    for (const file of [
      "src/lib/billing/free-topic-gate.ts",
      "src/lib/billing/free-topic-rule.ts",
      "src/lib/billing/first-lesson-cycle.ts",
      "src/lib/billing/free-lesson-gate.ts",
      "src/lib/billing/free-prep-limit.ts",
      "src/lib/documents/free-pages.ts",
      "src/lib/learning/duel-daily.ts",
      "src/components/parity/plus-only-gate.tsx",
    ]) {
      expect(() => read(file)).toThrow();
    }
  });

  it("belge okuması sayfa başı ya da taranmış sayfa ücreti yazmaz", () => {
    const ingestion = read("src/lib/documents/pdf-ingestion.ts");
    expect(ingestion).toContain("chargeDocumentUpload");
    expect(ingestion).not.toContain("DOCUMENT_SCAN_PAGE\", `document_scan");
    expect(ingestion).not.toContain("freePagesRemaining");
    const route = read("src/app/api/documents/process/route.ts");
    expect(route).not.toContain("chargeNow");
    expect(route).toContain("chargeDocumentUpload");
  });

  it("belgesiz ders yolu ROADMAP_CREATE ile ücretlenir, kurulum düşerse iade", () => {
    const create = read("src/app/api/learning/exam-prep/create/route.ts");
    expect(create).toContain('"ROADMAP_CREATE"');
    expect(create).toMatch(/refundCredits\(service, roadmapReservation\)/);
  });

  it("yönetim kredi kuralları salt okunur, config'ten", () => {
    const page = read("src/app/admin/kredi-kurallari/page.tsx");
    expect(page).toContain("creditCostTable");
    expect(page).not.toContain('from("credit_rules")');
    expect(read("src/app/admin/actions.ts")).not.toContain("updateCreditRule");
  });
});
