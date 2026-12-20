/** Yol etkinliği ucunun istek gövdesi (`/api/learning/exam-prep/node`). Alanlar ve varsayılanlar sözleşmedir. */
import "server-only";
import { z } from "zod";
import { PODCAST_LENGTHS } from "@/lib/learning/podcast-episode";

export const bodySchema = z.object({
  prepId: z.string().uuid(),
  nodeId: z.string().uuid(),
  attemptId: z.string().uuid().optional(),
  // "skip" (3 Aralık 2026): etkin adımı 0 Kredi ile atla. Öğrencinin kendi düğümünü seçip açması ve ısınma yazımı
  // kalktı: yol sıralı, hiçbir içerik önceden üretilmez.
  action: z.enum(["start", "complete", "save", "resume", "review", "grade-check", "answer-check", "progress", "skip", "skip-learned"]).default("start"),
  difficulty: z.enum(["kolay", "orta", "ileri"]).optional(),
  voiceMode: z.boolean().optional(),
  // Ders başında sorulan iki sinyal: konuya aşinalık ve o anki ruh hali.
  familiarity: z
    .enum(["new", "heard", "basics", "good", "confident"])
    .optional(),
  mood: z
    .enum(["ready", "curious", "calm", "neutral", "low_energy", "stressed"])
    .optional(),
  answers: z.record(z.string(), z.unknown()).optional(),
  /** Faz 2 (madde 7.3) `answer-check`: kontrol edilen sorunun sırası ve cevabı (test: şık metni/listesi; D/Y: boolean). */
  questionIndex: z.number().int().min(0).max(199).optional(),
  answer: z.union([z.string().max(2000), z.array(z.string().max(2000)).max(10), z.boolean()]).optional(),
  /** `answer-check` (28 Kasım 2026, P0): ekranın gördüğü soru kökü; sunucu başka soruyu notlamasın. */
  questionText: z.string().max(4000).optional(),
  /** `answer-check`: yenilenen sayfada kilitli soruların anahtarını geri al. */
  revealIndexes: z.array(z.number().int().min(0).max(199)).max(60).optional(),
  /** Tek kontrol notlandırma: bölüm indeksi + yanıt. */
  lessonTurn: z.object({
    action: z.enum(["next", "submit", "board", "help", "defer", "teacher"]),
    teacher: z.enum(["auto", "aras", "bilge", "duru"]).optional(),
    revision: z.number().int().min(0).max(32),
  }).strict().optional(),
  sectionIndex: z.number().int().min(0).optional(),
  /** primary = bölüm sorusu; retry = sunucunun kurduğu tekrar varyantı. */
  variant: z.enum(["primary", "retry"]).optional().default("primary"),
  checkAnswer: z
    .object({
      pick: z.number().int().min(0).optional(),
      text: z.string().max(2000).optional(),
    })
    .optional(),
  /** Stage 8 — stable client keys (v2 only). */
  clientRequestId: z.string().uuid().optional(),
  completeRequestId: z.string().uuid().optional(),
  generationId: z.string().uuid().optional(),
  contentVersion: z.number().int().positive().optional(),
  cursorIndex: z.number().int().min(0).optional(),
  /** Sözlü deneme: 3, 5 veya 8 soru. Yoksa derinlik ayarı durur. */
  oralQuestionCount: z.union([z.literal(3), z.literal(5), z.literal(8)]).optional(),
  oralTopicLabel: z.string().max(400).optional(),
  oralScope: z.enum(["topic", "all"]).optional(),
  /**
   * Sözlüde seçilen konuların konu satırı kimlikleri (30 Ekim 2026). Ad birleşimi ("A, B") ayrıştırılamıyordu:
   * seçilen konu üretime, sonuç başlığına ve kayda aynı kimlikle gider. Göndermeyen eski sekme adla çözülür.
   */
  oralTopicIds: z.array(z.string().max(64)).max(30).optional(),
  /** Ders oluşturma merkezi, düğümün konusu dışında bir konu seçtiyse. */
  activityTopicLabel: z.string().max(400).optional(),
  podcastLength: z.enum(PODCAST_LENGTHS).optional(),
  /**
   * Faz 4: bitmiş adımda açık yeni üretim ("Yeni 8 Kart Üret (8 Kredi)"). Yoksa kayıtlı gövde ücretsiz açılır
   * (`free-restudy.ts`).
   */
  regenerate: z.boolean().optional(),
  /**
   * Uzun adım (podcast) kalıcı arka plan işi (3 Aralık 2026): kayıt açılır, üretim yanıttan sonra sunucuda sürer
   * (`after()`); istemci `resume` ile yoklar. Sayfadan ayrılınca iptal olmaz. Göndermeyen eski sekme yanıtı bekler.
   */
  background: z.boolean().optional(),
  /**
   * 3: istemci V3 dersi (ekran → blok) okuyor. Göndermeyen eski sekme V2 paketi
   * alır; yayın sırasında açık kalan sayfada ders boş açılmasın (16 Ekim 2026).
   */
  lessonFormat: z.literal(3).optional(),
  /**
   * true: istemci parça parça açılan dersi okuyor (18 Ekim 2026). İlk denetlenmiş kavram
   * yazılınca yanıt döner, kalanlar `action: "progress"` ile gelir.
   */
  lessonStream: z.boolean().optional(),
  /** "Dersi tekrarla": aynı ders yeniden açılır, yeniden yazılmaz (18 Ekim 2026). */
  replay: z.boolean().optional(),
  /** "Farklı anlat" (?farkli=1, 3 Kasım 2026): yeni anlatım yazılır; belgesiz hazırlıkta havuz dersi yeniden açılmaz. */
  rewrite: z.boolean().optional(),
  /** Öbür sekmenin yazımını bekleyen istek (Paket J2 #9): yazım bitince aynı kayıt açılır. */
  twin: z.boolean().optional(),
  /** Bitmiş adımın kayıtlı gövdesi. Üretim ve kredi yok (25 Ekim 2026). */
  review: z.boolean().optional(),
  /**
   * "Önceki setler" (3 Aralık 2026, kural D): `review` ile bu adımın belirli bir eski seti (deneme kaydı) açılır;
   * 0 Kredi, model yok. Kayıt bu öğrencinin ve bu adımın değilse 404.
   */
  fromAttemptId: z.string().uuid().optional(),
  /**
   * İstemci sonucu yoklayabiliyor (30 Ekim 2026, Paket I): sözlü bitirme yanıttan sonra notlanır,
   * yanıt `grading: true` olur. Göndermeyen eski sekme sonucu eskisi gibi yanıtın içinde alır.
   */
  gradingAsync: z.boolean().optional(),
});
