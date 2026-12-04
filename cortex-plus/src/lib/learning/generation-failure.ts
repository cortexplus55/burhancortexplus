/**
 * Üretim başarısız olduğunda öğrenciye ne diyeceğiz.
 *
 * Tek bir cümle vardı: "Ders şu anda oluşturulamadı. Yeniden
 * deneyebilirsin." Hiçbir şey söylemiyordu — kaynak mı okunamadı, kalite
 * kontrolü mü düştü, kredi mi bitti, hepsi aynı ekrandı. Sebep bizde
 * kayıtlı; öğrenci ne yapacağını bilmeli.
 *
 * `retryMintsNewId`, düğmenin gerçekten yeniden deneyip denemeyeceğini
 * söylüyor. Bu bir görünüm ayrıntısı değil, canlıda yaşanan bir çıkmazın
 * kaynağıydı: istemci istek kimliğini yalnızca tek bir hata kodunda
 * yeniliyordu, o yüzden gerçek bir hatadan sonra ilk iki tıklama hiçbir
 * şey yapmıyor, üçüncüsü deniyordu. Öğrenci için bu "düğme bozuk" demek.
 *
 * Üretim HÂLÂ SÜRÜYORSA kimlik yenilenmez: yenilemek ikinci bir üretim
 * başlatır ve öğrenci iki kez ödeyebilir.
 */
import { INSUFFICIENT_CREDITS_LINE } from "@/lib/credits/credit-events";
import { PROVIDER_UNAVAILABLE_CODE, PROVIDER_UNAVAILABLE_LINE } from "@/lib/learning/provider-unavailable";

/** Merkezi Kredi (3 Aralık 2026): yetersiz kredinin çıkışı; ödeme ekranı Ek Kredi ve paketleri birlikte gösterir. */
const CREDIT_ACTION = { href: "/pay", label: "Kredi al" } as const;

export type GenerationFailure = {
  message: string;
  /** Yeniden deneme yeni bir istek kimliğiyle mi yapılmalı? */
  retryMintsNewId: boolean;
  /** Yeniden deneme şu an anlamlı mı? */
  canRetryNow: boolean;
  /**
   * Yeniden denemek işe yaramıyorsa öğrencinin gidebileceği yer.
   *
   * "Hakkın bitti" deyip ekranda yalnızca çalışmayan bir düğme bırakmak,
   * öğrenciyi düğmeye basmaya devam ettiriyor. Çıkışı da göstermek gerek.
   */
  action?: { href: string; label: string };
};

/**
 * API `{ error: türkçe, code: makine }` döner. İstemci uzun süre `error`
 * alanını koda sandı; "source_unavailable" hiç eşleşmedi ve öğrenci her
 * sebepten aynı cümleyi gördü.
 */
export function generationFailureCode(body: { code?: unknown; error?: unknown }): unknown {
  if (typeof body.code === "string" && body.code.trim()) return body.code;
  return body.error;
}

function sourceUnavailableMessage(reason: unknown): {
  message: string;
  action?: { href: string; label: string };
} {
  switch (reason) {
    case "documents_processing":
      return {
        message:
          "Bu konunun kaynak sayfaları okunamadı. Belgen hâlâ işleniyor olabilir; birkaç dakika sonra yeniden dene.",
      };
    case "no_prep_documents":
      return {
        message:
          "Bu hazırlığa bağlı okunabilir belge bulunamadı. Belge ekleyip yeniden dene.",
        action: { href: "/dokumanlar", label: "Belgelerime git" },
      };
    case "no_topic_mapping":
      return {
        message:
          "Bu konu belgelerinde eşleşmedi. Konu haritasını yenileyip yeniden dene.",
        action: { href: "/dokumanlar", label: "Konu haritasını yenile" },
      };
    case "pages_unusable":
      return {
        message:
          "Bu konunun işaretli sayfalarından okunabilir metin çıkmadı. Belgeyi yeniden işle veya başka sayfa seç.",
        action: { href: "/dokumanlar", label: "Belgelerime git" },
      };
    case "search_error":
      return {
        message:
          "Kaynak araması geçici olarak başarısız oldu. Biraz sonra yeniden dene.",
      };
    case "search_no_match":
    default:
      return {
        message:
          "Bu konu belgelerinde eşleşmedi. Konu haritasını yenileyip yeniden dene.",
        action: { href: "/dokumanlar", label: "Konu haritasını yenile" },
      };
  }
}

export function describeGenerationFailure(
  code: unknown,
  /** Eski çağıranların yenilenme saati; Merkezi Kredi'den beri yazılmaz (geri sayım yok). */
  _resetsAtLabel?: string,
  kind?: string,
  options: {
    isAdmin?: boolean;
    /** Sunucu iade ettiyse true. Yoksa / false ise iade cümlesi yok. */
    refunded?: boolean;
    /** source_unavailable alt sebebi. */
    reason?: unknown;
  } = {},
): GenerationFailure {
  const podcast = kind === "podcast";
  // refunded=true → iade cümlesi; false → yok; undefined → eski ekranlar
  // (podcast vb.) generation_failed'da iade varsayar.
  const showRefund =
    options.isAdmin !== true &&
    (options.refunded === true ||
      (options.refunded === undefined &&
        (code === "generation_failed" || code === "content_verification_failed")));
  const refundNote = showRefund ? " Kredin iade edildi." : "";
  switch (code) {
    case "generation_in_progress": {
      const preparing =
        podcast || kind === "podcast"
          ? "Podcast"
          : kind === "quiz" || kind === "true_false" || kind === "final_check" || kind === "focused" || kind === "gaps"
            ? "Test"
            : kind === "flashcards" || kind === "cards" || kind === "spaced"
              ? "Kartlar"
              : kind === "oral"
                ? "Sözlü"
                : kind === "video"
                  ? "Video"
                  : kind === "written_exam"
                    ? "Deneme"
                    : "Ders";
      return {
        message: `${preparing} hazırlanıyor. Biraz bekleyip yeniden dene; ikinci bir üretim başlatılmayacak.`,
        retryMintsNewId: false,
        canRetryNow: false,
      };
    }

    case "source_unavailable": {
      const detail = sourceUnavailableMessage(options.reason);
      return {
        message: detail.message,
        retryMintsNewId: true,
        canRetryNow: true,
        action: detail.action,
      };
    }

    case "content_verification_failed":
      return {
        message: podcast
          ? `Podcast kalite kontrolünden geçemedi; yanlış bilgi yayınlamamak için durduk.${refundNote} Yeniden denemek genelde işe yarıyor.`
          : `Hazırlanan ders kalite kontrolünden geçemedi; yanlış bilgi göstermemek için yayınlamadık.${refundNote} Yeniden denemek genelde işe yarıyor.`,
        retryMintsNewId: true,
        canRetryNow: true,
      };

    case "invalid_ai_response":
    case "podcast_script_rejected":
      return {
        message: podcast
          ? "Podcast metni doğrulanamadı; tutmayan sayı veya biçim yüzünden yayınlamadık. Yeniden deneyebilirsin."
          : "Hazırlanan metin beklenen biçime uymadı. Yeniden deneyebilirsin.",
        retryMintsNewId: true,
        canRetryNow: true,
      };

    // 19 Ekim 2026: ekran bu kodlarda bir kez kendiliğinden yeniden dener; bu cümle ancak
    // ikinci deneme de düşünce görünür (ürün sahibi: "oluşturulamadı" gibi uyarılar olmasın).
    case "generation_failed":
      return {
        message: `Hazırlık sürüyor.${refundNote} Birkaç saniye sonra yeniden dene.`,
        retryMintsNewId: true,
        canRetryNow: true,
      };

    // 4 Aralık 2026: sağlayıcının hesabı yanıt vermiyor (kredisi bitti ya da hizmet kesik). Kendiliğinden yeniden deneme
    // yok (AUTO_RETRY_CODES'ta değil): birkaç dakika bir şey değiştirmez, ekran boşuna ikinci istek atmasın.
    case PROVIDER_UNAVAILABLE_CODE:
      return {
        message: PROVIDER_UNAVAILABLE_LINE,
        retryMintsNewId: true,
        canRetryNow: true,
      };

    // Faz 3.2 (19 Ekim 2026): ekran ~3 dk sırada bekledi, yer açılmadı. Kredi düşmedi (yuva krediden önce).
    case "generation_busy":
      return {
        message: "Şu an çok yoğun; sıradaydın ama yer açılmadı. Birkaç dakika sonra yeniden dene. Hakkından düşülmedi.",
        retryMintsNewId: true,
        canRetryNow: true,
      };

    case "premium_required":
      return {
        message: "Bu içerik Plus üyeliğe özel. Yeniden denemek açmaz.",
        retryMintsNewId: false,
        canRetryNow: false,
        action: { href: "/pay", label: "Paketlere bak" },
      };

    /**
     * HAK BİTTİĞİNDE "YENİDEN DENE" DEMEK YANLIŞ.
     *
     * Bu kodun burada karşılığı yoktu; hakkı biten öğrenci genel mesajı
     * ("Ders şu anda oluşturulamadı. Yeniden deneyebilirsin.") görüyordu.
     * Yeniden denemek hiçbir zaman işe yaramıyor — hak ertesi gün 03:00'te
     * geliyor. Öğrenci düğmeye basıp duruyordu.
     *
     * Yenilenme zamanı biliniyorsa yazılıyor: beklemek de bir çözüm ve
     * bunu saklamak öğrenciyi yalnızca ödemeye itmek olur.
     */
    // 11 Kasım 2026 akşamı: ücretsiz hesap = tek ders; beklemek çözmez, yenilenme saati yazılmaz. Merkezi Kredi
    // (3 Aralık 2026): paket kilidi yok, eski kod da kredi diliyle söylenir (402 metniyle aynı cümle).
    case "free_lesson_limit":
      return {
        message: INSUFFICIENT_CREDITS_LINE,
        retryMintsNewId: false,
        canRetryNow: false,
        action: CREDIT_ACTION,
      };

    case "free_chat_limit":
    case "free_photo_limit":
    case "free_included_limit":
      return {
        message: "Bugünkü ücretsiz hakkın bitti. Gece yarısı yenilenir; dilersen Plus'a geçip beklemeden devam edebilirsin.",
        retryMintsNewId: false,
        canRetryNow: false,
        action: { href: "/pay", label: "Plus'a bak" },
      };

    // Lansman zırhı (5 Kasım 2026): günlük harcama sigortası attı; ücretsiz hesap hazır müfredata yönlenir, yeniden denemek açmaz.
    case "spend_cap_free":
      return {
        message:
          "⚡ Yoğun sınav trafiği nedeniyle şu an yalnız Hazır Müfredat Havuzu ve Plus üyelerimiz için anlık AI üretimi aktiftir.",
        retryMintsNewId: false,
        canRetryNow: false,
        action: { href: "/mufredat", label: "Hazır müfredata git" },
      };

    case "free_photo_abuse_limit":
      return {
        message: "Bugün 3 fotoğraf okunamadı; ücretsiz hesapta fotoğraf denemesi yarın yenilenir. Net bir fotoğrafla yeniden dene ya da Plus'a geç.",
        retryMintsNewId: false,
        canRetryNow: false,
        action: { href: "/pay", label: "Plus'a bak" },
      };

    // Merkezi Kredi (3 Aralık 2026): Paket Kredisi dönem bitince sıfırlanır, yenilenmez; geri sayım yazılmaz. Ek Kredi
    // ya da paket hemen devam ettirir (istek gözlemcisi "Yetersiz Kredi" penceresini de açar).
    case "insufficient_credits":
    case "INSUFFICIENT_CREDITS":
      return {
        message: INSUFFICIENT_CREDITS_LINE,
        retryMintsNewId: false,
        canRetryNow: false,
        action: CREDIT_ACTION,
      };

    case "topic_map_unavailable":
      return {
        message:
          "Belgenin konu haritası çıkarılamadı. Belge sayfasından haritayı yeniden oluşturup tekrar dene.",
        retryMintsNewId: true,
        canRetryNow: true,
      };

    default:
      return {
        message: `Hazırlık sürüyor.${refundNote} Birkaç saniye sonra yeniden dene.`,
        retryMintsNewId: true,
        canRetryNow: true,
      };
  }
}
