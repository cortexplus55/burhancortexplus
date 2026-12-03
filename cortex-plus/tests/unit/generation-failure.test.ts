import { describe, expect, it } from "vitest";
import { describeGenerationFailure } from "@/lib/learning/generation-failure";

/**
 * Üretim başarısız olduğunda ne olacağı.
 *
 * Canlıda yaşanan çıkmaz: ders üretimi düştü, "Yeniden deneyebilirsin"
 * yazdı, tıkladım, aynı ekran. Üç kez. Sebebi istemcinin istek kimliğini
 * yalnızca TEK bir hata kodunda yenilemesiydi; gerçek bir hatadan sonra
 * ilk iki tıklama sunucuya "aynı isteği" gönderiyor ve sunucu onu
 * reddediyordu.
 */
describe("describeGenerationFailure", () => {
  it("mints a new id after a real failure, so the button actually retries", () => {
    for (const code of [
      "content_verification_failed",
      "source_unavailable",
      "generation_failed",
      "lesson_missing",
      undefined,
    ]) {
      expect(describeGenerationFailure(code).retryMintsNewId).toBe(true);
    }
  });

  it("does NOT mint a new id while generation is still running", () => {
    // Yenilemek ikinci bir üretim başlatır ve öğrenci iki kez ödeyebilir.
    const failure = describeGenerationFailure("generation_in_progress");
    expect(failure.retryMintsNewId).toBe(false);
    expect(failure.canRetryNow).toBe(false);
  });

  it("says what went wrong, not just that something did", () => {
    expect(
      describeGenerationFailure("source_unavailable", undefined, undefined, {
        reason: "documents_processing",
      }).message,
    ).toContain("kaynak sayfaları okunamadı");
    expect(
      describeGenerationFailure("content_verification_failed").message,
    ).toContain("kalite kontrolünden geçemedi");
    expect(describeGenerationFailure("topic_map_unavailable").message).toContain(
      "konu haritası",
    );
  });

  it("source_unavailable: hâlâ işleniyor yalnız documents_processing'te", () => {
    expect(
      describeGenerationFailure("source_unavailable", undefined, undefined, {
        reason: "documents_processing",
      }).message,
    ).toMatch(/hâlâ işleniyor/);
    for (const reason of [
      "no_topic_mapping",
      "search_no_match",
      "pages_unusable",
      "search_error",
      "no_prep_documents",
    ]) {
      expect(
        describeGenerationFailure("source_unavailable", undefined, undefined, {
          reason,
        }).message,
      ).not.toMatch(/hâlâ işleniyor/);
    }
  });

  it("isAdmin veya refunded=false iken iade cümlesi yok; undefined eski davranış", () => {
    expect(
      describeGenerationFailure("generation_failed", undefined, undefined, {
        isAdmin: true,
        refunded: true,
      }).message,
    ).not.toContain("Kredin iade edildi");
    expect(
      describeGenerationFailure("generation_failed", undefined, undefined, {
        refunded: false,
      }).message,
    ).not.toContain("Kredin iade edildi");
    expect(
      describeGenerationFailure("generation_failed", undefined, undefined, {
        refunded: true,
      }).message,
    ).toContain("Kredin iade edildi");
    // Podcast vb. refunded geçirmeyen ekranlar: generation_failed'da iade varsay.
    expect(describeGenerationFailure("generation_failed").message).toContain(
      "Kredin iade edildi",
    );
    expect(
      describeGenerationFailure("generation_failed", undefined, "podcast").message,
    ).toContain("Kredin iade edildi");
    expect(
      describeGenerationFailure("content_verification_failed", undefined, undefined, {
        refunded: true,
      }).message,
    ).toContain("Kredin iade edildi");
    expect(
      describeGenerationFailure("content_verification_failed", undefined, undefined, {
        refunded: false,
      }).message,
    ).not.toContain("Kredin iade edildi");
  });

  it("does not invite a retry that cannot help", () => {
    expect(describeGenerationFailure("premium_required").canRetryNow).toBe(false);
  });

  it("still answers for a code it has never seen", () => {
    const failure = describeGenerationFailure("kim_bilir_ne");
    expect(failure.message.length).toBeGreaterThan(10);
    expect(failure.retryMintsNewId).toBe(true);
  });
});

describe("hak bittiğinde", () => {
  it("yeniden denemeyi ÖNERMEZ — denemek işe yaramıyor", () => {
    // Bu kodun karşılığı yoktu; öğrenci genel mesajı görüyordu:
    // "Ders şu anda oluşturulamadı. Yeniden deneyebilirsin." Oysa hak
    // ertesi gün geliyor; öğrenci düğmeye basıp duruyordu.
    const f = describeGenerationFailure("insufficient_credits");
    expect(f.canRetryNow).toBe(false);
    expect(f.retryMintsNewId).toBe(false);
    expect(f.message).not.toContain("Yeniden dene");
  });

  it("Merkezi Kredi (3 Aralık 2026): geri sayım yazılmaz, kredi cümlesi; yeni ve eski kod aynı", () => {
    const f = describeGenerationFailure(
      "insufficient_credits",
      "12 Eylül 2026 03:00",
    );
    expect(f.message).not.toContain("12 Eylül 2026 03:00");
    expect(f.message).toContain("Ek Kredi");
    expect(f.message).not.toMatch(/Plus|yenilen|Hakkın doldu/);
    expect(describeGenerationFailure("INSUFFICIENT_CREDITS")).toEqual(f);
  });

  it("çıkış yolunu gösterir", () => {
    expect(describeGenerationFailure("insufficient_credits").action).toEqual({
      href: "/pay",
      label: "Kredi al",
    });
    expect(describeGenerationFailure("premium_required").action?.href).toBe(
      "/pay", // 6 Kasım 2026: /paketler yalnız /pay'e yönlenen eski rota
    );
  });
});
