import { expect, it } from "vitest";
import { unclearDeckRequest, deckIssue, readDeckCommand, resolveDeckTopic, type DeckCommand } from "@/lib/tutor/deck-intent";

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
