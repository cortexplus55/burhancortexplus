/**
 * Öğretmen karakterleri (10 Aralık 2026, PR-3; Burhan'ın kararı): öğrenci öğretmeninin sesinin cinsiyetini değil,
 * **kim olduğunu** seçer. Karakter iki şeyi birlikte değiştirir: yazılı öğretmenin üslubu (`promptLine`) ve
 * seslendirmenin sesi ile tonu (`voice`, `speechInstructions`). Doğruluğu, kaynağa sadakati, pedagojiyi ve anlatım
 * yöntemini (Adım Adım Öğret / Hızlı Özet) **değiştirmez**; o eksen ayrıdır.
 *
 * Varsayılan `bilge` bugünkü davranışın aynısıdır: ses `marin`, ton `TUTOR_SPEECH_STYLE`. Bilge'nin üslup satırı
 * (P5, 17 Aralık 2026) yalnız `teacher_face` bayrağı açıkken yazılı öğretmenin istemine girer
 * (`characterPromptLine(id, { withDefault: true })`); bayrak kapalıyken seçim yapmamış öğrencinin istemleri ve ses
 * önbelleği anahtarı bayt bayt aynı kalır (bekçi). Aras ve Duru üstüne satır ekler. Karakter ders, test, kart, podcast, video ve deneme motorlarına girmez (ortak, denetimli içerik).
 *
 * Saf dosya: tarayıcıda ve sunucuda çalışır.
 */

export type TeacherCharacterId = "aras" | "duru" | "bilge";

export type TeacherCharacter = {
  id: TeacherCharacterId;
  name: string;
  /** Kısa etiket (seçicide adın altında). */
  tag: string;
  /** Öğrenciye tarif. */
  blurb: string;
  /** Yazılı öğretmenin üslup yönergesi (en çok 400 karakter). Varsayılan karakterinki yalnız bayrakla okunur. */
  promptLine: string;
  /** Kısa hâli: test içi "Eğitmene Sor" ve adımı "Farklı anlat" (en çok 160 karakter); varsayılanda boş. */
  shortLine: string;
  /** Seslendirme sesi (OpenAI TTS; `OPENAI_TTS_MODEL`). */
  voice: string;
  /** Seslendirme tonu (TTS `instructions`). */
  speechInstructions: string;
  /** Aynı kısa soruya bu karakterin cevabı (en çok 2 cümle; ses örneği bu metin). */
  sample: string;
  /** Örneğin sesi (statik dosya; çalışma anında model çağrısı yok). */
  sampleAudio: string;
  /** Kurdele biçiminin ton ağırlığı (seçicideki soyut görsel). */
  hue: { from: string; to: string };
};

/** Tıbbi, bilimsel ve yabancı terimlerin okunuşu: her karakterin tonunda aynı. */
export const TERM_PRONUNCIATION =
  "Tıbbi, bilimsel ve yabancı kökenli terimleri (ilaç, hastalık, anatomi, hukuk ve mühendislik terimleri) Türkiye'deki " +
  "hekimlerin ve öğretmenlerin söylediği doğal telaffuzla oku; Latince ve İngilizce kökenli adları harf harf heceleme.";

/**
 * Öğretmen sohbetinin bugünkü sesi ("tutor" üslubu, 21 Kasım 2026). Varsayılan karakterin (Bilge) tonu; metin bayt bayt
 * eskisiyle aynı (bekçi). `speech.ts` buradan okur.
 */
export const TUTOR_SPEECH_STYLE =
  "Türkçe konuşan, sıcak, sabırlı ve samimi bir özel ders öğretmenisin; öğrencine birebir anlatıyorsun. Doğal hızda, " +
  "akıcı ve canlı konuş: takdir ve cesaretlendirme cümlelerinde sesine içten bir gülümseme kat, açıklamada sakin ve net ol, " +
  "soruyu merak uyandıran bir tonla sor. " +
  TERM_PRONUNCIATION +
  " Ses yüksekliğini sabit tut.";

/** Örnek cevapların sorusu (seçicide öğrencinin baloncuğu). */
export const CHARACTER_SAMPLE_QUESTION = "Mitoz ile mayoz arasındaki fark ne?";

export const DEFAULT_TEACHER_CHARACTER: TeacherCharacterId = "bilge";

/** Seçicideki sıra: varsayılan ortada. */
export const TEACHER_CHARACTERS: readonly TeacherCharacter[] = [
  {
    id: "aras",
    name: "Aras",
    tag: "Net ve öz",
    blurb: "Kısa konuşur, doğrudan sonuca gider. Gereksiz söz yok.",
    promptLine:
      "ÜSLUP (Aras, net ve öz): Kısa cümleler kur ve asıl noktaya ilk iki cümlede gel. Giriş, dolgu ve tekrar yok; " +
      "benzetmeyi yalnız gerçekten gerekiyorsa kullan. Takdirin kısa ve sade olsun (\"Tamam, oturdu.\"). " +
      "Öğrenci daha fazlasını isterse o zaman aç.",
    shortLine: "Üslup: kısa ve net cümleler, giriş ve dolgu yok.",
    voice: "cedar",
    speechInstructions:
      "Türkçe konuşan, net ve öz bir özel ders öğretmenisin; öğrencine birebir anlatıyorsun. Doğal hızda, sakin ve " +
      "kendinden emin konuş; cümle sonlarını kararlı bitir, gereksiz vurgu ve uzatma yapma. " +
      TERM_PRONUNCIATION +
      " Ses yüksekliğini sabit tut.",
    sample: "Mitoz aynısından iki hücre verir. Mayoz kromozomu yarıya indirir, dört hücre çıkarır.",
    sampleAudio: "/ornek/ogretmen-aras.mp3",
    hue: { from: "#3B82F6", to: "#22D3EE" },
  },
  {
    id: "bilge",
    name: "Bilge",
    tag: "Sakin ve sabırlı",
    blurb: "Acele etmez. Takıldığın adımı başka bir yoldan bir daha anlatır.",
    promptLine:
      "ÜSLUP (Bilge, sakin ve sabırlı): Acele etme; sakin ve sıcak bir tonla, kısa paragraflarla ilerle. Takıldığı " +
      "yerde aynı cümleyi tekrarlama, aynı fikri başka bir yoldan ya da daha küçük bir adımla anlat. Takdirin yumuşak " +
      "ve içten olsun (\"Güzel, yavaş yavaş oturuyor.\"). Öğrenci acele ederse bir adım geri çekilip toparla.",
    shortLine: "",
    voice: "marin",
    speechInstructions: TUTOR_SPEECH_STYLE,
    sample: "Yavaş gidelim: mitozda hücre ikiye bölünür. Mayozu sonra birlikte açarız.",
    sampleAudio: "/ornek/ogretmen-bilge.mp3",
    hue: { from: "#8B5CF6", to: "#3B82F6" },
  },
  {
    id: "duru",
    name: "Duru",
    tag: "Canlı ve neşeli",
    blurb: "Enerjik anlatır, günlük benzetme kullanır, işi eğlenceli tutar.",
    promptLine:
      "ÜSLUP (Duru, canlı ve neşeli): Enerjik ve sıcak konuş; anlatımın ortasına gündelik hayattan kısa bir benzetme " +
      "koy. Cümlelerin canlı ama kısa olsun, ünlem az ve yerinde. Başarıyı içten bir sevinçle karşıla; takıldığında " +
      "moral veren tek bir cümle kur. Şaka konuyu bölmesin.",
    shortLine: "Üslup: canlı ve sıcak, gündelik bir benzetmeyle.",
    voice: "coral",
    speechInstructions:
      "Türkçe konuşan, canlı ve neşeli bir özel ders öğretmenisin; öğrencine birebir anlatıyorsun. Enerjik, gülümseyen " +
      "bir sesle ve doğal hızda konuş, acele etme; benzetmelerde sesine oyunbaz bir merak kat. " +
      TERM_PRONUNCIATION +
      " Ses yüksekliğini sabit tut.",
    sample: "Mitoz fotokopi gibi: aynısından iki tane! Mayoz kartları karıştırıp dört yeni hücre yapar.",
    sampleAudio: "/ornek/ogretmen-duru.mp3",
    hue: { from: "#FFA45C", to: "#F0508A" },
  },
] as const;

export const TEACHER_CHARACTER_IDS = TEACHER_CHARACTERS.map((character) => character.id) as [
  TeacherCharacterId,
  ...TeacherCharacterId[],
];

export function isTeacherCharacterId(value: unknown): value is TeacherCharacterId {
  return typeof value === "string" && (TEACHER_CHARACTER_IDS as readonly string[]).includes(value);
}

/** Bilinmeyen değer varsayılana düşer. */
export function teacherCharacter(value: unknown): TeacherCharacter {
  const id = isTeacherCharacterId(value) ? value : DEFAULT_TEACHER_CHARACTER;
  return TEACHER_CHARACTERS.find((character) => character.id === id)!;
}

/**
 * Eski ses tercihi (4 Aralık 2026, canlı sesli öğretmen: "Kadın Hoca" `marin`, "Erkek Hoca" `cedar`) ve bir karakterin
 * sesi → karakter. Kimse ayarını kaybetmez: `marin` Bilge (aynı ses), `cedar` Aras (aynı ses).
 */
export function teacherCharacterByVoice(voice: unknown): TeacherCharacter {
  return TEACHER_CHARACTERS.find((character) => character.voice === voice) ?? teacherCharacter(DEFAULT_TEACHER_CHARACTER);
}

/** Bütün karakter sesleri (sunucunun kabul ettiği liste). */
export const TEACHER_CHARACTER_VOICES = TEACHER_CHARACTERS.map((character) => character.voice);

/** Hesaptaki seçimin adı (oturum kaydının kullanıcı bilgisi; göç yok). */
export const TEACHER_CHARACTER_METADATA_KEY = "teacher_character";

/** Açık Bilge tercihi ile hiç seçim yapılmamasını ayır. */
export function preferredTeacher(metadata: unknown): TeacherCharacterId | null {
  const value = metadata && typeof metadata === "object" ? (metadata as Record<string, unknown>)[TEACHER_CHARACTER_METADATA_KEY] : null;
  return isTeacherCharacterId(value) ? value : null;
}

export function teacherCharacterFromMetadata(metadata: unknown): TeacherCharacterId {
  return preferredTeacher(metadata) ?? DEFAULT_TEACHER_CHARACTER;
}

/**
 * Sohbet isteminin üslup bloğuna eklenen satır. Varsayılan karakterde (Bilge) yalnız `withDefault` ile (P5 bayrağı
 * `teacher_face`); yoksa boş: istem bugünkü gibi.
 */
export function characterPromptLine(id: unknown, options: { withDefault?: boolean } = {}): string {
  const character = teacherCharacter(id);
  if (character.id === DEFAULT_TEACHER_CHARACTER && !options.withDefault) return "";
  return character.promptLine;
}

/** Kısa hâli (Eğitmene Sor, adımı Farklı anlat). */
export function characterShortLine(id: unknown): string {
  return teacherCharacter(id).shortLine;
}
