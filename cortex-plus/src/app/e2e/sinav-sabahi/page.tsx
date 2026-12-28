import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { CramSheetView } from "@/components/parity/cram-sheet-view";
import { buildCramSheet } from "@/lib/learning/cram-sheet";
import { readLessonV3 } from "@/lib/learning/lesson-v3";
import { TOUR_LESSON, TOUR_PREP } from "@/lib/demo/guest-tour";
import { qrSvgDataUri } from "@/lib/utils/qr-svg";

export const dynamic = "force-dynamic";

/**
 * Uçtan uca fikstür (15 Kasım 2026, sınav sabahı kâğıdı paketi): gerçek bileşen ve gerçek derleyici, veritabanısız.
 * İçerik yer tutucu biçiminde; konuya özgü terim üretim koduna girmez (bu dosya yalnız fikstür).
 * `?tek=1` (29 Kasım 2026, PR B): altı planlı konudan yalnız birinin dersi var; kâğıtta tek formül kartı ve tek
 * bölüm (tam genişlik), kapsam satırı ("1 / 6 konudan derlendi …") ve dersin sık yapılan hatası.
 * `?tekrar=1` (29 Kasım 2026): aynı bağıntı birinci konuda tekil, ikinci konuda birleşik kartta; aynı başlıklı formül
 * üçüncü konuda bir daha. Formül özetinde her bağıntı bir kez çıkar.
 * `?ekran=vitrin` (11 Aralık 2026, L-7 mağaza görselleri): misafir turunun örnek dersinden (`TOUR_LESSON`), aynı
 * derleyiciyle; yer tutucu konu adları mağaza karesinde görünmesin.
 * `?kisisel=1`: baskı kapsamı için örnek başarı değerleri ve bir kişisel tahta notu.
 */
export default async function E2eCramSheetPage({ searchParams }: { searchParams: Promise<{ tek?: string; tekrar?: string; ekran?: string; kisisel?: string }> }) {
  if (!e2eFixturesEnabled()) notFound();
  const params = await searchParams;
  const lesson = (title: string, blocks: unknown[]) =>
    readLessonV3({ format: 3, title, screens: [{ heading: title, blocks }] })!;
  const single = params.tek === "1";
  const repeated = params.tekrar === "1";
  const showcase = params.ekran === "vitrin";
  const sheet = showcase
    ? buildCramSheet({ topics: [{ key: "tur", label: TOUR_PREP.topic }], lessons: [{ topicKey: "tur", lesson: TOUR_LESSON }] })
    : repeated
    ? buildCramSheet({
        topics: [
          { key: "t1", label: "Birinci konu" },
          { key: "t2", label: "İkinci konu" },
          { key: "t3", label: "Üçüncü konu" },
        ],
        lessons: [
          { topicKey: "t1", lesson: lesson("Birinci ders", [{ type: "formula", formula: { title: "Birinci bağıntı", expression: "A = B \\cdot C" } }]) },
          {
            topicKey: "t2",
            lesson: lesson("İkinci ders", [
              { type: "formula", formula: { title: "Birleşik bağıntı", expression: "A = B \\cdot C; G = H + I" } },
              { type: "formula", formula: { title: "İkinci bağıntı", expression: "D = E / F" } },
            ]),
          },
          { topicKey: "t3", lesson: lesson("Üçüncü ders", [{ type: "formula", formula: { title: "İkinci Bağıntı", expression: "D = E \\div F" } }]) },
        ],
      })
    : single
    ? buildCramSheet({
        topics: ["Birinci", "İkinci", "Üçüncü", "Dördüncü", "Beşinci", "Altıncı"].map((word, index) => ({
          key: `t${index + 1}`,
          label: `${word} konu`,
        })),
        lessons: [
          {
            topicKey: "t1",
            lesson: readLessonV3({
              format: 3,
              title: "Birinci ders",
              screens: [
                {
                  heading: "Birinci ders",
                  blocks: [
                    { type: "formula", formula: { title: "Birinci bağıntı", expression: "A = B \\cdot C" } },
                    { type: "note", note: { title: "Akılda tut", body: "C sıfırsa A da sıfırdır.", tone: "remember" } },
                  ],
                },
              ],
              commonMistake: { claim: "Öğrenci A ile B'nin aynı büyüklük olduğunu düşünür.", correction: "A, B ile C'nin çarpımıdır." },
            })!,
          },
        ],
      })
    : buildCramSheet({
    topics: [
      { key: "t1", label: "Birinci konu" },
      { key: "t2", label: "İkinci konu" },
    ],
    lessons: [
      {
        topicKey: "t1",
        lesson: lesson("Birinci ders", [
          { type: "formula", formula: { title: "Birinci bağıntı", expression: "A = B \\cdot C" } },
          { type: "exam_trap_card", trap: { title: "Karıştırma", wrong: "A ile B aynı büyüklüktür.", right: "A, B ile C'nin çarpımıdır." } },
          { type: "memory_hook_card", hook: { kind: "shortcut", title: "Kısa yol", body: "C artarsa A da artar." } },
        ]),
      },
      {
        topicKey: "t2",
        lesson: lesson("İkinci ders", [
          { type: "formula", formula: { title: "İkinci bağıntı", expression: "D = E / F" } },
          { type: "note", note: { title: "Akılda tut", body: "F sıfır olamaz; bölme tanımsız kalır.", tone: "remember" } },
        ]),
      },
    ],
    examPoints: [{ topicKey: "t2", points: ["Birim yüzeye etki eden niceliğe D denir.", "E ile F sık karıştırılır."] }],
    weakSpots: [{ text: "E büyüdükçe D de büyür; F büyüdükçe D küçülür.", topic: "İkinci konu" }],
    ...(params.kisisel === "1" ? {
      focusTopics: [{ label: "Birinci konu", percent: 42 }, { label: "İkinci konu", percent: 89, openWrongs: 3 }],
      boardNotes: [{ title: "Özel defterim", lines: ["Öğleden sonra çizdiğim şemayı tekrar incele."] }],
    } : {}),
    teacherRules: ["Hesaplarda sabit değer 10 olarak alınacaktır."],
  });
  const url = "https://cortexplus.app/davet/abcdefghjk";
  const share = { url, whatsappHref: `https://wa.me/?text=${encodeURIComponent(url)}`, qrSrc: qrSvgDataUri(url, { size: 160, margin: 2 }) };
  return (
    <main className="dark" style={{ padding: 0 }}>
      <CramSheetView
        sheet={sheet}
        prepTitle={showcase ? TOUR_PREP.title : "Örnek hazırlık"}
        examDay={showcase ? null : "20 Kasım 2026"}
        homeHref="/e2e/sinav-sabahi"
        share={share}
      />
    </main>
  );
}
