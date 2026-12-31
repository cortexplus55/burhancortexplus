import { expect, it } from "vitest";
import { unclearDeckRequest, unclearPodcastRequest, deckIssue, readDeckCommand, readPodcastCommand, resolveDeckTopic, type DeckCommand } from "@/lib/tutor/deck-intent";

const here: DeckCommand = { kind: "flashcards", count: 5, topic: null };
const user = (text: string) => ({ role: "user" as const, text });
const teacher = (text: string) => ({ role: "assistant" as const, text });

it("istenen sayı, kart biçimi ve açık konuyu ayırır", () => {
  for (const [message, kind, count, topic] of [
    ["fotosentezden bana beş doğru yanlış kartı oluştur", "true_false", 5, "fotosentez"],
    ["bana mitoz hakkında 5 tane kart hazırlar mısın?", "flashcards", 5, "mitoz"],
    ["bu konudan bana 5 tane kart oluştur", "flashcards", 5, null],
    ["Doğru yanlış olarak bu konudan bana 5 tane kart oluştur", "true_false", 5, null],
    ["Bilge doğru yanlış şeklinde fotosentezden beş kart hazırla", "true_false", 5, "fotosentez"],
    ["bu konudan doğru yanlış olarak 5 tane kart oluştur", "true_false", 5, null],
    ["bu konudan beş doğru yanlış sorusu hazırla", "true_false", 5, null],
    ["Bu konudan 5 tane doğru/yanlış kartı oluştur.", "true_false", 5, null],
    ["bana 5 tane kart oluştur", "flashcards", 5, null],
    ["Bilge, basit makineler konusunda on iki doğru-yanlış sorusu üretir misin?", "true_false", 12, "basit makineler"],
    ["DNA’dan yirmi beş çalışma kartı oluşturabilir misiniz?", "flashcards", 25, "DNA"],
    ["BANA DÖRT TANE KART HAZIRLA!", "flashcards", 4, null],
    ["lütfen benim için mitoz ile ilgili dokuz bilgi kartı yap", "flashcards", 9, "mitoz"],
    ["bununla ilgili on bes tane kart olustur", "flashcards", 15, null],
    ["Şimdi bana bu ders hakkında yirmi doğru yanlış hazırla.", "true_false", 20, null],
  ] as const) {
    const parsed = readDeckCommand(message);
    expect(parsed, message).toEqual({ kind, count, topic });
    expect(deckIssue(parsed!)).toBeNull();
  }
});

it("yanlış adedi değiştirmez, sınırı öğrenciye açıklar", () => {
  for (const [message, count, max] of [
    ["Üç tane kart hazırla", 3, 25],
    ["0 kart oluştur", 0, 25],
    ["yirmi bir doğru yanlış kartı hazırla", 21, 20],
    ["yirmi altı kart hazırla", 26, 25],
    ["99 tane doğru yanlış sorusu oluştur", 99, 20],
    ["yüz kart oluştur", 100, 25],
  ] as const) {
    const parsed = readDeckCommand(message);
    expect(parsed?.count, message).toBe(count);
    expect(deckIssue(parsed!)).toContain(`4 ile ${max}`);
  }
  for (const count of [Number.NaN, Infinity, 4.5, -1]) expect(deckIssue({ ...here, count })).toBeTruthy();
});

it("alıntı, örnek, öneri, belirsiz sayı, olumsuzluk ve birden çok isteği işleme almaz", () => {
  for (const message of [
    "", "merhaba", "bana kart hazırla", "beş kart", "kart oluşturabilir misin?",
    "Bu konudan 5 tane yanlış soru hazırla", "bana 5 soru hazırla", "beş örnek kart oluştur",
    "Bana 5 kart oluşturma", "Bana 5 kart hazırlama lütfen", "5 kart oluşturmanı istemiyorum",
    "İptal, 5 kart oluştur", "Dur, 5 kart oluştur", "5 kart oluştur ama bekle", "Sakın 5 kart hazırla",
    "“Bana 5 kart oluştur”", "'5 kart hazırla'", "Örneğin 5 kart hazırla", "5 kart hazırla desem?",
    "Şöyle yazıyor: 5 kart hazırla", "5 kart oluştur cümlesini açıkla", "Öğretmen 5 kart oluştur dedi",
    "5 tane kart hazırlar mısın diye sorarsam ne olur?", "5 kart için kaç kredi?", "5 kart nasıl oluşturulur?",
    "5 kart hazırlamayı önerir misin?", "Kaç kart oluşturabilirim?", "5 kart oluşturmak mantıklı mı?",
    "5 veya 6 kart oluştur", "5 tane kart ve 5 doğru yanlış sorusu oluştur", "5 kart hazırla, 6 kart oluştur",
    "4-5 kart oluştur", "4/5 kart oluştur", "5,5 kart hazırla", "-5 kart hazırla", "beş altı kart oluştur",
    "yirmi beş bin kart oluştur", "yaklaşık 10 kart yap", "en az 10 kart yap", "5 tane doğru yanlış ve bilgi kartı oluştur",
    "20 tane doğru yanlış 5 tane kart oluştur", "3 sorudan 5 kart oluştur", "Bu konudan 5 kredi kartı oluştur",
    "Kimin için 5 kart oluştur", "Ödeme yapmadan 5 kart oluştur", "5 kart oluştur. Bunu yapma.", "5 kart oluştur\n5 kart oluştur", "Bana önce 5 kart hazırla",
  ]) expect(readDeckCommand(message), message).toBeNull();
});

it("açık konuyu korur, bu konu denince en son ders sorusunu bulur", () => {
  const history = [
    user("Fotosentez nedir?"), teacher("Bitkiler ışık enerjisini kullanarak besin üretir."),
    user("Mitoz bölünme nasıl gerçekleşir?"), teacher("Hücre, bölünmeye hazırlanırken DNA’sını eşler."),
    user("Daha basit anlat"), user("Tamam"), user("Bu konudan 5 kart hazırla"),
  ];
  expect(resolveDeckTopic(here, history)).toBe("Mitoz bölünme nasıl gerçekleşir?");
  expect(resolveDeckTopic({ ...here, topic: "DNA" }, history)).toBe("DNA");
  expect(resolveDeckTopic(here, [user("Newton yasaları")])).toBe("Newton yasaları");
  const explanation = "Solunum sırasında besinlerdeki enerji hücrenin kullanabileceği biçime dönüşür.";
  expect(resolveDeckTopic(here, [teacher(explanation)])).toBe(explanation);
  expect(resolveDeckTopic(here, [teacher(explanation.repeat(10))])).toHaveLength(300);
});

it("ders kanıtı yoksa selamlamadan, kişisel bilgiden ya da eski emirden konu türetmez", () => {
  expect(resolveDeckTopic(here, [])).toBeNull();
  for (const text of ["Merhaba", "Selam hocam", "Günaydın", "Nasılsın?", "Teşekkürler", "Tamam", "Anlamadım",
    "Sesim geliyor mu?", "Başlayalım mı?", "Sana bir şey sorabilir miyim?", "Hadi anlat", "Seni seviyorum", "Bir dakika", "Beni duyuyor musun?", "mitozdan 5 kart oluştur",
    "doğru yanlış olarak 5 tane kart oluştur", "Bununla ilgili", "a@example.com", "05551234567"]) {
    expect(resolveDeckTopic(here, [user(text)]), text).toBeNull();
  }
  expect(resolveDeckTopic(here, [teacher("Merhaba, ben Bilge. Bugün hangi konuyu öğrenmek istersin?")])).toBeNull();
  expect(resolveDeckTopic(here, [user("Fotosentez nedir?"), ...Array(8).fill(user("Peki"))])).toBeNull();
});

it("eksik bir kart isteğinde sayı sorar, örnek ve fiyat sorularını işlem saymaz", () => {
  for (const text of ["Bana kart oluştur", "Beş veya altı kart hazırla", "Doğru yanlış kartları yap"]) {
    expect(readDeckCommand(text)).toBeNull();
    expect(unclearDeckRequest(text)).toBe(true);
  }
  for (const text of ["5 kart oluştur dersem kaç kredi gider?", "Kredi kartı hazırla", "Mesela 5 kart hazırla"]) {
    expect(unclearDeckRequest(text)).toBe(false);
  }
});

it("doğal söz dizimiyle son dersin kartlarını isterken giriş ve kapanışı başlığa katmaz", () => {
  for (const text of [
    "Peki bu konudan bana 5 tane kart oluştur",
    "Bu konuda bana beş tane kart oluştur",
    "Bu konu üzerinden 5 tane kart oluştur",
    "Bana 5 tane kart oluştur bu konudan",
    "Bana 5 kart oluştur, bu konudan lütfen.",
    "O zaman 5 kart hazırla",
    "Peki, o zaman bana beş kart hazırlar mısın?",
  ]) expect(readDeckCommand(text), text).toEqual(here);
  for (const text of [
    "Bana doğru, yanlış olarak beş kart hazırla",
    "Bilge, peki doğru yanlış olarak bu konuda 5 kart hazırla.",
    "O zaman bana 5 doğru, yanlış kartı hazırla bu konudan.",
  ]) expect(readDeckCommand(text), text).toEqual({ ...here, kind: "true_false" });
  expect(readDeckCommand("Peki, DNA’dan 5 kart hazırla")).toEqual({ ...here, topic: "DNA" });
  expect(readDeckCommand("Su döngüsü hakkında 5 kart oluştur")).toEqual({ ...here, topic: "Su döngüsü" });
});

it("aktarılan sözü, belirsiz ön eki veya erişemediği belgeyi açık konu saymaz", () => {
  for (const text of [
    "Öğretmen der ki bu konudan 5 tane kart oluştur",
    "Bana bu PDF'ten 5 tane kart oluştur",
    "Bana PDF’den 5 tane kart oluştur",
    "Belgeden 5 kart oluştur",
    "Koşul olarak şunu söyledim bu konudan beş kart hazırla",
    "Karışık sözler bu konudan 5 kart hazırla",
    "Birileri bu konu üzerinden 5 kart hazırla",
    "Karışık sözler bu konu hakkında 5 kart hazırla",
    "Karışık sözler bu konuda 5 kart hazırla",
    "Mitozdan 5 kart hazırla bu konudan",
    "Bu konudan 5 kart hazırla bu konuda",
  ]) expect(readDeckCommand(text), text).toBeNull();
});

it("ses denemesi veya kısa cevap ders konusunu değiştirmez", () => {
  const lesson = user("Mitoz bölünme nasıl gerçekleşir?");
  const reply = teacher("Bu mesajın yazıya döküldü. Doğru duyduğumu ekrandaki yazıdan kontrol edebilirsin.");
  const check = [user("Sesim geliyor mu?"), reply];
  expect(resolveDeckTopic(here, check)).toBeNull();
  expect(resolveDeckTopic(here, [lesson, ...check])).toBe(lesson.text);
  for (const text of [
    "Ses testi", "Ses denemesi", "Ses kontrolü", "Test", "Duyabiliyor musun?", "Sesimi alıyor musun?", "Burada mısın?", "Orada mısın?", "Beni duyabiliyor musun?",
    "bence doğru", "dört", "yanlış", "teşekkürler", "Cevabım B şıkkı", "Yirmi üç", "Cevap 4",
  ]) {
    expect(resolveDeckTopic(here, [user(text)]), text).toBeNull();
    expect(resolveDeckTopic(here, [lesson, user(text)]), text).toBe(lesson.text);
  }
  expect(resolveDeckTopic(here, [user("Doğru orantı nedir?")])).toBe("Doğru orantı nedir?");
});

it("açık ders isteğinde çıkarma ve nazik konuşma kalıplarını ayırır", () => {
  for (const text of [
    "Bu konudan beş kart hazırlar mısın acaba?",
    "Bu konudan 5 tane kart yapabilir miyiz?",
    "Bana 5 kart yap olur mu?", "Bu dersle ilgili beş kart oluştur",
    "Son anlattığın konudan beş kart oluştur", "Son anlattıklarından 5 kart çıkar",
  ]) expect(readDeckCommand(text), text).toEqual(here);
  expect(readDeckCommand("Bu konudan 5 tane doğru yanlış kartı çıkarır mısın?"))
    .toEqual({ ...here, kind: "true_false" });
  expect(readDeckCommand("Mitozdan beş bilgi kartı çıkarabilir misin?"))
    .toEqual({ ...here, topic: "Mitoz" });

  for (const text of ["5 kartı çıkar", "Listeden 5 kart çıkar", "Deste içinden 5 kart çıkar",
    "Mitozdan 5 kart çıkarma", "Sakın mitozdan 5 kart çıkarma", "5 ya da 6 kart çıkar",
    "Bu konudan beş kart hazırlar mısın acaba, yok vazgeçtim"]) {
    expect(readDeckCommand(text), text).toBeNull();
  }
});

it.each(["Yanlış yaptığım konulardan", "Yanlış defterimden", "Yanlışlar Defterimden", "Yanlışlarımdan",
  "Hata yaptığım konulardan", "Yaptığım hatalardan"])("açık defter isteği yalnız sunucu kaynağını seçer · %s", source => {
  for (const [task, kind] of [["beş kart oluştur", "flashcards"], ["5 doğru yanlış sorusu hazırla", "true_false"]]) {
    const message = "Bilge, " + source + " bana " + task;
    expect(readDeckCommand(message)).toEqual({ fromMistakes: true, count: 5, kind, topic: "Yanlışlar Defteri · Açık konular" });
    expect(resolveDeckTopic(here, [user(message)])).toBeNull();
  }
  expect(readPodcastCommand(source + " kısa bir podcast hazırlar mısın?")).toBeNull();
  for (const blocked of ["Ali " + source, "İptal, " + source, "PDF'den " + source, source + " ve son dersten"]) {
    expect(readDeckCommand(blocked + " beş kart oluştur")).toBeNull();
  }
  expect(readDeckCommand(source + " 5 kartı çıkar")).toBeNull();
});

it.each(["Zorlandığım konular hakkında", "Sonuçlarımdan",
  "Denemelerimden", "Notlarımdan", "Ders notlarımdan", "Cevaplarımdan", "Sınav sonuçlarımdan",
  "Yapamadığım sorulardan", "Çalıştığım konulardan",
  "Dünkü dersten", "Defterden", "Kitabımdan"])("kişisel kaynağa konu uydurmaz · %s", source => {
  const deck = source + " beş kart oluştur";
  const podcast = source + " kısa bir podcast hazırlar mısın?";
  expect(readDeckCommand(deck)).toBeNull();
  expect(readPodcastCommand(podcast)).toBeNull();
  expect(unclearDeckRequest(deck)).toBe(true);
  expect(unclearPodcastRequest(podcast)).toBe(true);
  expect(resolveDeckTopic(here, [user(deck), user(podcast)])).toBeNull();
});

it("aktarılan sözü, ücreti ve iptali yeni bir görev olarak netleştirmez", () => {
  for (const text of ["Ali podcast hazırla dedi", "Ali diyor ki podcast oluştur", "Podcast hazırlama",
    "Podcast istemiyorum", "İptal, podcast oluştur", "Örneğin podcast oluştur", "Kaç krediye podcast hazırlarsın?",
    "“Podcast oluştur”", "Bekle, podcast oluştur", "Bu konudan podcast oluştur", "Anlamadım ve podcast hazırla"]) {
    expect(unclearPodcastRequest(text), text).toBe(false);
  }
  expect(unclearPodcastRequest("Üç veya dört podcast hazırla")).toBe(true);
  expect(unclearPodcastRequest("PDF'den bir podcast oluştur")).toBe(true);
  expect(readPodcastCommand("Kütüphaneden podcast çıkar")).toBeNull();
  for (const text of ["Sakın beş kart çıkar", "Örneğin beş kart oluştur", "Ali diyor ki 5 kart hazırla",
    "İstemiyorum, bu konudan 5 kart çıkar", "Kaç krediye beş kart hazırla", "Beş kartı çıkarma"]) {
    expect(unclearDeckRequest(text), text).toBe(false);
  }
});

it("cevap, ses tercihi, öğretmenin görev yanıtı ve açıklama talebi son dersin yerine geçmez", () => {
  const lesson = user("Üslü sayılar?");
  const prompt = teacher("Üslü sayılar tekrar eden çarpımı gösterir.");
  for (const follow of [user("D seçeneği"), user("A seçeneğini işaretledim"), user("Yavaş konuşur musun?"),
    user("Kısalt"), user("Örnekle"), user("Hocam örnekle anlat"), user("Cevabım ışık enerjisi"),
    user("Bence ışık enerjisi"), user("Aynı konuyu anlat"), user("Sıradaki ne?"), user("Ne demek istedin?"),
    user("Örnekle açıklar mısın?"), user("Bir örnek vererek açıkla"), user("Konuşmayı bitir"),
    teacher("Podcast isteğini aldım. Konuyu ve ücreti kontrol edip onaylayabilirsin.")]) {
    expect(resolveDeckTopic(here, [follow]), follow.text).toBeNull();
    expect(resolveDeckTopic(here, [lesson, prompt, follow]), follow.text).toBe(lesson.text);
  }
  expect(resolveDeckTopic(here, [lesson, user("Ses hızını açıkla")])).toBe("Ses hızını açıkla");
  const podcast = readPodcastCommand("Peki, bu konudan bir podcast hazırla")!;
  expect(podcast).toMatchObject({ kind: "podcast", topic: null });
  const next = user("Bilge, fotosentez nasıl gerçekleşir?");
  expect(resolveDeckTopic(podcast, [lesson, next, user("Örnekle anlat")])).toBe(next.text);
});

it.each(["Kaydettiğim notlardan", "Geçen dersten", "Geçen haftaki derslerden",
  "Başarısız olduğum konulardan", "Yanlış çıkanlardan", "Kaynaklarımdan", "Hocanın notlarından"])(
  "erişilemeyen bir kaynağı genel konuya çevirmek yerine netleştirir · %s", source => {
    const deck = source + " beş kart oluştur";
    const podcast = source + " kısa bir podcast hazırla";
    expect(readDeckCommand(deck)).toBeNull();
    expect(unclearDeckRequest(deck)).toBe(true);
    expect(readPodcastCommand(podcast)).toBeNull();
    expect(unclearPodcastRequest(podcast)).toBe(true);
    expect(resolveDeckTopic(here, [user(source)])).toBeNull();
  },
);

it.each(["Sanırım kloroplast", "Galiba ışık enerjisi", "Fikrim yok", "Çözemedim", "Yanlış oldu", "Bir daha söyle"])(
  "öğrencinin yanıtı veya tekrar isteği kart ve podcast konusu olmaz · %s", answer => {
    const lesson = user("Fotosentez nasıl gerçekleşir?");
    const check = teacher("Fotosentez hangi organelde gerçekleşir?");
    const history = [lesson, check, user(answer), teacher("Fotosentez kloroplastlarda gerçekleşir.")];
    expect(resolveDeckTopic(here, [user(answer)])).toBeNull();
    expect(resolveDeckTopic(here, history)).toBe(lesson.text);
    expect(resolveDeckTopic(readPodcastCommand("Bu konudan bir podcast hazırla")!, history)).toBe(lesson.text);
  },
);

it("kavrama sorusunun kısa cevabını yeni konu sanmaz, açık konu değişikliğini korur", () => {
  const lesson = user("Fotosentez nasıl gerçekleşir?");
  const check = teacher("Fotosentez hangi organelde gerçekleşir?");
  expect(resolveDeckTopic(here, [lesson, check, user("Kloroplast")])).toBe(lesson.text);
  expect(resolveDeckTopic(here, [check, user("Kloroplast")])).toBeNull();
  expect(resolveDeckTopic(here, [lesson, check, user("Mitozu anlatır mısın?")])).toBe("Mitozu anlatır mısın?");
  expect(resolveDeckTopic(here, [teacher("Hangi konuyu çalışalım?"), user("Newton yasaları")])).toBe("Newton yasaları");
  expect(resolveDeckTopic(here, [user("Işık enerjisi")])).toBe("Işık enerjisi");
});

it.each([
  ["Doğru veya yanlış olarak bu konudan bana beş tane kart oluştur", "true_false"],
  ["Bu dersten beş doğru ya da yanlış sorusu hazırla", "true_false"],
  ["Bu konudan beş tane soru-cevap kartı oluşturur musun?", "flashcards"],
  ["Bu konudan beş tane kart çıkartır mısın?", "flashcards"],
  ["Bu konuyla alakalı beş bilgi kartı hazırla", "flashcards"],
] as const)("türü ve açık adedi korur · %s", (message, kind) => {
  expect(readDeckCommand(message)).toEqual({ ...here, kind });
});

it.each([
  "Favorilerden 5 kartı çıkar", "Favorilerimden beş kart çıkartır mısın?",
  "Çalışma setimden 5 kart çıkar", "Tekrar setinden beş kartı çıkar", "Setten beş kart çıkart",
  "Arşivden beş kart çıkar", "Çöpten beş kartı çıkart", "Sıradan beş kart çıkar",
  "Sistemden 5 kart çıkar", "Listemden beş kart çıkartır mısın?", "Beş kartı çıkart",
  "On, beş kart hazırla", "Bilge, yirmi, beş tane kart hazırla",
  "Beş veya altı doğru ya da yanlış sorusu oluştur",
  "Doğru veya yanlış olarak beş kart hazırlama", "Mitozdan beş kart çıkartma",
  "Reddet, mitozdan beş kart hazırla", "Sormadan mitozdan beş kart oluştur",
])("silme, belirsiz adet veya olumsuzlukta kart teklif etmez · %s", message => {
  expect(readDeckCommand(message)).toBeNull();
});

it("önceki düşünceden vazgeçildiğinde açık yeni dersin konusuna geçiş sözünü katmaz", () => {
  expect(readDeckCommand("Boş ver, mitozdan beş kart hazırla")).toEqual({ ...here, topic: "mitoz" });
  expect(readDeckCommand("Boş ver, beş kart hazırlama")).toBeNull();
  expect(readDeckCommand("Mitozdan beş kart hazırla, boş ver")).toBeNull();
  expect(readDeckCommand("Sindirim sisteminden beş kart çıkar")).toMatchObject({ count: 5, kind: "flashcards" });
});

it.each(["İstemiyorum", "Şimdi değil", "Boş ver", "Boşver hocam", "Yapma lütfen",
  "Gerek yok", "Onaylamıyorum", "Reddet", "Onayla", "Bitti", "Yeter"])(
  "tek başına onay veya vazgeçme sözü sonraki kart isteğinin konusu olmaz · %s", text => {
    const lesson = user("Mitozu anlatır mısın?");
    expect(resolveDeckTopic(here, [user(text)])).toBeNull();
    expect(resolveDeckTopic(here, [lesson, user(text)])).toBe(lesson.text);
  },
);

it("eksik veya belirsiz doğru yanlış sayısında ücretli sohbet yerine netleştirir", () => {
  for (const text of ["Bu konudan doğru veya yanlış sorusu hazırla",
    "On,, beş doğru ya da yanlış sorusu hazırla", "Beş veya altı doğru mu yanlış mı sorusu hazırla"]) {
    expect(readDeckCommand(text)).toBeNull();
    expect(unclearDeckRequest(text)).toBe(true);
  }
});
