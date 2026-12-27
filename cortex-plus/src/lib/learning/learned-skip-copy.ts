/** Faz 4 madde 3.4 atlamanın istemciye de açık sabitleri (`learned-skip.ts` sunucu okumasını taşır). */

/** Tekrar adımları: kartlarla tekrar, zayıf nokta, odaklı pratik. */
export const LEARNED_SKIP_KINDS: ReadonlySet<string> = new Set(["spaced", "gaps", "focused"]);

export const LEARNED_SKIP_COPY = {
  title: "Bu konuyu öğrendin",
  body: "İstersen tekrarı atlayıp devam edebilirsin.",
  action: "Adımı atla (0 kredi)",
  busy: "Atlanıyor…",
  failed: "Adım şu an atlanamadı. Biraz sonra yeniden dene.",
} as const;


/** Zayıf / Gelişiyor / tuzak konudaki zayıf nokta ve odaklı pratik adımında: önce kayıtlı sorulardan ücretsiz tekrar. */
export const TARGETED_FIRST_KINDS: ReadonlySet<string> = new Set(["gaps", "focused"]);

export const TARGETED_FIRST_COPY = {
  title: "Ücretsiz tekrar",
  body: "Eksiklerini kayıtlı sorularınla çalış.",
  action: "Ücretsiz tekrara başla",
} as const;
