import { describe, expect, it } from "vitest";
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  ACCEPTED_OMISSIONS,
  SELLER,
  isSellerComplete,
  missingSellerFields,
  sellerField,
} from "@/lib/legal/seller";
import {
  CANCELLATION_SECTIONS,
  DELIVERY_SECTIONS,
  DISTANCE_SALES_SECTIONS,
  PRE_INFO_SECTIONS,
} from "@/lib/legal/texts";

/*
  Mesafeli satış için mevzuatın istediği asgari yapı.

  Bu testler metinlerin "güzel" olmasını değil, ÜRÜNÜN GERÇEĞİYLE
  ÇELİŞMEMESİNİ tutuyor. Sözleşmede söz verilip üründe yapılmayan şey, hiç söz
  vermemekten daha büyük sorumluluk doğurur.
*/

describe("zorunlu hukuki sayfalar", () => {
  const pages = [
    "mesafeli-satis",
    "on-bilgilendirme",
    "iptal-iade",
    "teslimat",
    "gizlilik",
    "kvkk",
    "kullanim-kosullari",
    "iletisim",
  ];

  for (const slug of pages) {
    it(`/${slug} sayfası var`, () => {
      expect(existsSync(`src/app/${slug}/page.tsx`)).toBe(true);
    });
  }

  it("dördü de footer'dan erişilebiliyor", () => {
    const footer = readFileSync("src/components/parity/marketing-shell.tsx", "utf8");
    for (const slug of ["mesafeli-satis", "on-bilgilendirme", "iptal-iade", "teslimat"]) {
      expect(footer).toContain(`href="/${slug}"`);
    }
  });
});

describe("satıcı bilgileri", () => {
  it("şahıs işletmesi için gereken alanlar tanımlı", () => {
    for (const key of ["legalName", "address", "phone", "email", "taxOffice", "taxNumber"] as const) {
      expect(SELLER).toHaveProperty(key);
    }
  });

  /*
    Alanlar artık vergi levhasından dolu. Test verinin kendisini değil,
    EKSİKLİĞİN GÖRÜNÜR olmasını tutuyor: uydurulmuş bir adres hiç
    yazmamaktan kötü, sessizce boş kalan bir alan da öyle.
  */
  it("vergi levhasındaki alanlar dolu", () => {
    expect(SELLER.legalName.length).toBeGreaterThan(3);
    expect(SELLER.address).toContain("Bafra");
    expect(SELLER.taxOffice).toBe("Bafra");
    expect(SELLER.email).toBe("cortexplus@cortexplus.app");
    expect(missingSellerFields()).toEqual([]);
  });

  /*
    Şahıs işletmesinde vergi kimlik numarası T.C. kimlik numarasıdır ve
    yayınlanmıyor. Test bunun bir KARAR olduğunu tutuyor: numara koda
    girmesin, ama gerekçesi de kaybolmasın.
  */
  it("T.C. kimlik numarası sitede yayınlanmıyor", () => {
    expect(SELLER.taxNumber).toBe("");
    const labels = ACCEPTED_OMISSIONS.map((item) => item.label);
    expect(labels).toContain("Vergi kimlik numarası");
    expect(labels).not.toContain("Telefon");
    for (const item of ACCEPTED_OMISSIONS) {
      expect(item.reason.length).toBeGreaterThan(30);
    }
  });

  it("bilerek boş alanlar kırmızı uyarıyı tetiklemiyor", () => {
    // Her zaman yanan bir lamba bilgi vermiyor: uyarı gerçek eksiklik için.
    expect(missingSellerFields({ ...SELLER, phone: "", taxNumber: "" })).toEqual(["Telefon"]);
    expect(missingSellerFields({ ...SELLER, taxNumber: "" })).toEqual([]);
    expect(missingSellerFields({ ...SELLER, address: "" })).toContain("Açık adres");
  });

  it("bilerek boş alanlar yönetim panelinde gerekçesiyle görünüyor", () => {
    const page = readFileSync("src/app/admin/sistem/page.tsx", "utf8");
    expect(page).toContain("ACCEPTED_OMISSIONS");
    expect(page).toContain("missingSellerFields");
  });

  it("eksik alanlar tespit ediliyor", () => {
    expect(missingSellerFields({ ...SELLER, legalName: "" })).toContain(
      "Ad soyad / ünvan",
    );
    expect(
      isSellerComplete({
        legalName: "A", address: "B", phone: "C",
        email: "d@e.f", taxOffice: "G", taxNumber: "1", website: "x",
      }),
    ).toBe(true);
  });

  it("boş alan metinde açıkça işaretleniyor", () => {
    expect(sellerField("legalName", { ...SELLER, legalName: "" })).toBe("[doldurulacak]");
  });

  it("eksiklik hukuki sayfalarda uyarıya dönüyor", () => {
    const warn = readFileSync("src/components/layout/seller-warning.tsx", "utf8");
    expect(warn).toContain("missingSellerFields");
    expect(warn).toContain('role="alert"');
  });
});

/*
  Onay kapısı TEK bir yerde değil, ödemeyi başlatan HER yerde olmalı.

  17 Eylül 2026: create-token ucu `legalAccepted` zorunlu hâle getirildi ama
  `paket-list.tsx` bunu göndermiyordu — yani o bileşenden ödeme hiç
  başlamayacaktı. Bileşen arayüzden erişilemediği için (ölü kod) canlıda
  görünmezdi; silindi. Bu test bir sonrakini erken yakalasın diye duruyor:
  uca POST atan her istemci bileşeni onayı da göndermek zorunda.
*/
describe("ödeme başlatan her yer onay gönderiyor", () => {
  // `globSync` bu @types/node sürümünde tanımlı değil; projedeki mevcut
  // yürüyüş kalıbı kullanılıyor (bkz. loading-fallbacks.test.ts).
  function tsxFiles(dir: string, out: string[] = []): string[] {
    for (const entry of readdirSync(dir)) {
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) tsxFiles(path, out);
      else if (entry.endsWith(".tsx")) out.push(path);
    }
    return out;
  }

  const callers = tsxFiles("src").filter((file) =>
    readFileSync(file, "utf8").includes("payments/paytr/create-token"),
  );

  it("en az bir ödeme başlatan bileşen var", () => {
    expect(callers.length).toBeGreaterThan(0);
  });

  for (const file of callers) {
    it(`${file} legalAccepted gönderiyor`, () => {
      expect(readFileSync(file, "utf8")).toContain("legalAccepted");
    });
  }
});

/*
  17 Eylül 2026'da yayına çıkan gerçek hata.

  Telefon ve vergi numarası ürün kararıyla boş bırakıldı ve
  missingSellerFields() bunları eksik saymıyordu — yani kırmızı uyarı yoktu
  ve her şey yolunda görünüyordu. Ama sözleşme metni yine
  "Telefon: [doldurulacak]" basıyordu ve bu canlıya gitti.

  Müşteriye sunulan bağlayıcı metinde yer tutucu görünmesi, hem yarım
  duruyor hem de gözü tam olarak yayınlamamayı seçtiğimiz alana çekiyor.
  Bu test o durumu kilitliyor: eksik zorunlu alan YOKSA, metinlerde yer
  tutucu da OLMAYACAK.
*/
describe("hukuki metinlerde yer tutucu kalmadı", () => {
  const allText = [
    ...PRE_INFO_SECTIONS,
    ...DISTANCE_SALES_SECTIONS,
    ...CANCELLATION_SECTIONS,
    ...DELIVERY_SECTIONS,
  ]
    .flatMap((section) => [section.heading, ...section.body])
    .join("\n");

  it("zorunlu alan eksik değilse yer tutucu da yok", () => {
    expect(missingSellerFields()).toEqual([]);
    expect(allText).not.toContain("[doldurulacak]");
  });

  it("bilerek boş alanın satırı hiç yazılmıyor", () => {
    // Telefon PayTR canlı onayı için yayınlanıyor.
    expect(allText).toMatch(/Telefon:/);
    expect(allText).toContain(SELLER.phone);
    // Vergi numarası yayınlanmıyor: eğik çizgili biçim yerine yalnız daire.
    expect(allText).toContain("Vergi dairesi: Bafra");
    expect(allText).not.toMatch(/Vergi dairesi \/ numarası/);
  });

  it("satıcı kimliği yine metinde duruyor", () => {
    expect(allText).toContain("Mukadder Önder");
    expect(allText).toContain("cortexplus@cortexplus.app");
  });
});

describe("sözleşme metinleri ürünle çelişmiyor", () => {
  const all = [
    ...PRE_INFO_SECTIONS, ...DISTANCE_SALES_SECTIONS,
    ...CANCELLATION_SECTIONS, ...DELIVERY_SECTIONS,
  ].flatMap((s) => s.body).join("\n");

  it("her bölümün başlığı ve gövdesi var", () => {
    for (const set of [PRE_INFO_SECTIONS, DISTANCE_SALES_SECTIONS, CANCELLATION_SECTIONS, DELIVERY_SECTIONS]) {
      expect(set.length).toBeGreaterThan(2);
      for (const sec of set) {
        expect(sec.heading.trim().length).toBeGreaterThan(3);
        expect(sec.body.length).toBeGreaterThan(0);
      }
    }
  });

  /* Cayma hakkı: dijital hizmet anında ifa ediliyor (m.15/1-ğ). */
  it("cayma hakkının bulunmadığı ve dayanağı yazılı", () => {
    expect(all).toContain("15");
    expect(all).toContain("cayma hakkı kullanılamaz");
  });

  /*
    auto_renew varsayılanı false. Sözleşme "otomatik yenilenir" deseydi
    üründe olmayan bir şeyi vaat etmiş olurduk.
  */
  it("otomatik yenileme YOK diyor ve kod da öyle", () => {
    expect(all).toContain("otomatik olarak yenilenmez");
    const sql = readFileSync(
      "supabase/migrations/20260906130000_subscription_billing.sql", "utf8",
    );
    expect(sql).toContain("auto_renew boolean NOT NULL DEFAULT false");
  });

  /* Kredi iadesi sözünün kodda karşılığı var mı? */
  it("kredi iadesi sözünün karşılığı kodda", () => {
    expect(all).toContain("kredi düşülmez");
    const route = readFileSync("src/app/api/ai/chat/route.ts", "utf8");
    expect(route).toContain("saidNoSource");
  });

  it("kart bilgisinin saklanmadığı yazılı", () => {
    expect(all).toContain("saklanmaz");
  });
});

/*
  En ciddi eksik buydu: ödeme doğrudan başlıyordu, hiçbir teyit yoktu.
  Mesafeli Sözleşmeler Yönetmeliği m.5 siparişten ÖNCE teyit istiyor.
*/
describe("ödeme öncesi onay", () => {
  const cards = readFileSync("src/components/parity/subscription-cards.tsx", "utf8");
  const route = readFileSync(
    "src/app/api/payments/paytr/create-token/route.ts", "utf8",
  );

  it("arayüzde onay kutusu var ve iki belgeye de bağlanıyor", () => {
    expect(cards).toContain("legalAccepted");
    // 7 Kasım 2026 (uyum paketi): kutu iki metni bir pencerede açtırır, okunmadan işaretlenmez; pencere iki
    // belgenin sayfasına da bağlanır.
    expect(cards).toContain('docId="satis_sozlesmeleri"');
    const docs = readFileSync("src/lib/legal/legal-docs.ts", "utf8");
    expect(docs).toContain('href: "/on-bilgilendirme"');
    expect(docs).toContain('href: "/mesafeli-satis"');
  });

  it("onaysız ödeme başlamıyor", () => {
    expect(cards).toContain("if (!legalAccepted");
  });

  /*
    İstemci kapısı tek başına yetmez: istek doğrudan da atılabilir. Ödemeyi
    BAŞLATAN uç sunucuda, teyidin son duracağı yer orası.
  */
  it("sunucu da onayı zorunlu tutuyor", () => {
    expect(route).toContain("legalAccepted: z.literal(true)");
    expect(route).toContain("legal_consent_required");
  });

  it("onay kanıt olarak kaydediliyor", () => {
    // Denetim kaydı 29 Ekim 2026'dan beri ortak kabukta (`createPaytrCheckout`): hem öğrencinin
    // kendi ödemesi hem velinin bağlantıyla ödemesi aynı yerden geçer. Rota kabuğu çağırır.
    expect(route).toContain("createPaytrCheckout(service, {");
    const shell = readFileSync("src/lib/payments/checkout.ts", "utf8");
    const meta = shell.slice(shell.indexOf("legal_consent: {"));
    expect(meta.length).toBeGreaterThan(0);
    expect(meta.slice(0, 300)).toContain("at:");
    expect(meta.slice(0, 300)).toContain("ip: input.userIp");
    expect(meta.slice(0, 300)).toContain("documents:");
  });
});
