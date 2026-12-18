import { PGlite } from "@electric-sql/pglite";
import { createHash } from "crypto";
import { readFileSync } from "fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  TESTIMONIAL_CONSENT_TEXT,
  TESTIMONIAL_CONSENT_VERSION,
  TESTIMONIAL_SHOWCASE_MIN,
  examLabelFor,
  gradePhrase,
  publicTestimonials,
  testimonialAttribution,
  testimonialBodyProblem,
  testimonialPromptDue,
} from "@/lib/feedback/testimonials";
import {
  loadPublicTestimonials,
  savePromptAnswer,
  setTestimonialConsent,
  testimonialPromptState,
} from "@/lib/feedback/testimonials-server";
import { surveyEligibility } from "@/lib/feedback/weekly-survey-server";
import { EXAM_FEEDBACK_SHOWCASE_CONSENT } from "@/lib/learning/exam-result";
import {
  faqPageJsonLd,
  organizationJsonLd,
  softwareApplicationJsonLd,
  webPageJsonLd,
  websiteJsonLd,
} from "@/lib/seo/structured-data";

/*
  Öğrenci yorumları (11 Aralık 2026, L-4). Kabul: izinsiz ya da onaysız yorum hiçbir sunucu çıktısında yok; 2 onaylı
  yorumla bölüm yok, 3 ile var; 18 yaşından küçüğün adı hiçbir yanıtta dönmez; kart haftalık anketle aynı hafta çıkmaz.
  Örnekler başka derslerden, ad ve cümleler uydurma değil test verisidir.
*/

const read = (path: string) => readFileSync(path, "utf8");

describe("kurallar (saf)", () => {
  it("18 yaşından küçükte altta yalnız sınıf yazar; ad ve sınav yazılmaz", () => {
    expect(testimonialAttribution({ body: "x", display_name: "Zeynep", grade_label: "11. sınıf", exam_label: "TYT", minor: true })).toBe(
      "11. sınıf öğrencisi",
    );
    // Beyan bilinmiyorsa (null) küçük sayılır: en koruyucu.
    expect(testimonialAttribution({ body: "x", display_name: "Zeynep", grade_label: "9. sınıf", exam_label: null, minor: null })).toBe(
      "9. sınıf öğrencisi",
    );
  });

  it("yetişkin ve adını yazmışsa ad + sınav; adsız yetişkinde sınıf + sınav", () => {
    expect(testimonialAttribution({ body: "x", display_name: "Mert", grade_label: "Mezun", exam_label: "KPSS", minor: false })).toBe("Mert · KPSS");
    expect(testimonialAttribution({ body: "x", display_name: null, grade_label: "Mezun", exam_label: "TUS", minor: false })).toBe("Mezun öğrenci · TUS");
    expect(testimonialAttribution({ body: "x", display_name: "  ", grade_label: "Üniversite", exam_label: null, minor: false })).toBe(
      "Üniversite öğrencisi",
    );
  });

  it("sınav etiketi yalnız tanınan kısa adlardan; genel türler yazılmaz", () => {
    expect(examLabelFor("TYT")).toBe("TYT");
    expect(examLabelFor("ayt sayısal")).toBe("AYT");
    expect(examLabelFor("Okul")).toBeNull();
    expect(examLabelFor("Serbest")).toBeNull();
    expect(gradePhrase(null)).toBe("Cortex Plus öğrencisi");
  });

  it("herkese açık liste ancak en az üç yorumla; ikiyle boş", () => {
    const row = (body: string) => ({ body, display_name: null, grade_label: "12. sınıf", exam_label: "AYT", minor: true });
    expect(publicTestimonials([row("Birinci yorum metni."), row("İkinci yorum metni.")])).toEqual([]);
    const three = publicTestimonials([row("Birinci yorum metni."), row("İkinci yorum metni."), row("Üçüncü yorum metni.")]);
    expect(three).toHaveLength(TESTIMONIAL_SHOWCASE_MIN);
    expect(three[0]).toEqual({ body: "Birinci yorum metni.", attribution: "12. sınıf öğrencisi" });
    // Boş gövde sayılmaz: üçten biri boşsa liste yine boş.
    expect(publicTestimonials([row("Birinci yorum metni."), row("İkinci yorum metni."), row("   ")])).toEqual([]);
  });

  it("kart kuralı: en az 5 biten etkinlik, hesap 7 günden eski, bir kez, anketle aynı hafta değil", () => {
    const ok = { hasPromptRow: false, accountAgeDays: 8, completedActivities: 5, surveyRowThisWeek: false };
    expect(testimonialPromptDue(ok)).toBe(true);
    expect(testimonialPromptDue({ ...ok, completedActivities: 4 })).toBe(false);
    expect(testimonialPromptDue({ ...ok, accountAgeDays: 6.9 })).toBe(false);
    expect(testimonialPromptDue({ ...ok, hasPromptRow: true })).toBe(false);
    expect(testimonialPromptDue({ ...ok, surveyRowThisWeek: true })).toBe(false);
    expect(testimonialPromptDue({ ...ok, accountAgeDays: null })).toBe(false);
  });

  it("çok kısa yorum kabul edilmez", () => {
    expect(testimonialBodyProblem("iyi")).toMatch(/en az bir cümle/);
    expect(testimonialBodyProblem("Konuyu ilk kez anladım.")).toBeNull();
  });

  it("izin metni değişirse sürüm de değişir; Başarı Karnesi aynı metni kullanır", () => {
    const fingerprint = createHash("sha256").update(TESTIMONIAL_CONSENT_TEXT).digest("hex").slice(0, 12);
    expect({ fingerprint, version: TESTIMONIAL_CONSENT_VERSION }).toEqual({ fingerprint: "cadb8c217c96", version: "2026-12-11" });
    expect(EXAM_FEEDBACK_SHOWCASE_CONSENT).toBe(TESTIMONIAL_CONSENT_TEXT);
  });
});

type Row = Record<string, unknown>;

/** Sorgu zincirini taklit eden küçük sahte istemci (yalnız bu dosyanın kullandığı yöntemler). */
function fakeService(tables: Record<string, Row[]>, options: { errorOn?: string } = {}) {
  const writes: { table: string; kind: string; value: Row | null; filters: string[] }[] = [];
  const service = {
    from(name: string) {
      const rows = tables[name] ?? [];
      const filters: ((row: Row) => boolean)[] = [];
      const filterText: string[] = [];
      let head = false;
      let pending: { kind: string; value: Row | null } | null = null;
      const fail = options.errorOn === name ? { code: "42P01", message: "relation does not exist" } : null;
      const matching = () => rows.filter((row) => filters.every((filter) => filter(row)));
      const settle = () => {
        if (pending) {
          writes.push({ table: name, kind: pending.kind, value: pending.value, filters: filterText });
          if (pending.kind === "insert" && pending.value) rows.push(pending.value);
          if (pending.kind === "update" && pending.value) for (const row of matching()) Object.assign(row, pending.value);
        }
        return { data: head ? null : matching(), count: matching().length, error: fail };
      };
      const builder: Record<string, unknown> = {
        select: (_cols?: string, opts?: { head?: boolean }) => {
          head = Boolean(opts?.head);
          return builder;
        },
        eq: (col: string, value: unknown) => {
          filters.push((row) => row[col] === value);
          filterText.push(`${col}=${String(value)}`);
          return builder;
        },
        neq: (col: string, value: unknown) => {
          filters.push((row) => row[col] !== value);
          return builder;
        },
        not: (col: string) => {
          filters.push((row) => row[col] != null);
          return builder;
        },
        gte: (col: string, value: string) => {
          filters.push((row) => String(row[col]) >= value);
          return builder;
        },
        order: () => builder,
        limit: () => builder,
        insert: (value: Row) => {
          if (options.errorOn === `${name}:insert`) {
            return Promise.resolve({ error: { code: "23505", message: "duplicate" } });
          }
          pending = { kind: "insert", value };
          return builder;
        },
        update: (value: Row) => {
          pending = { kind: "update", value };
          return builder;
        },
        maybeSingle: async () => ({ data: matching()[0] ?? null, error: fail }),
        then: (resolve: (value: unknown) => void) => resolve(settle()),
      };
      return builder;
    },
  };
  return { service: service as unknown as SupabaseClient, writes };
}

const NOW = new Date("2026-12-11T09:00:00Z");
const USER = "u1";

describe("kart ve haftalık anket", () => {
  const base = (): Record<string, Row[]> => ({
    feature_flags: [{ key: "weekly_survey", enabled: true }],
    student_testimonials: [],
    weekly_surveys: [],
    profiles: [{ id: USER, created_at: "2026-11-20T00:00:00Z", grade_level: "11. sınıf" }],
    exam_prep_node_attempts: Array.from({ length: 5 }, (_, at) => ({
      user_id: USER,
      status: "completed",
      created_at: `2026-12-0${at + 1}T10:00:00Z`,
    })),
    consent_records: [],
  });

  it("koşullar tutunca kart açılır, ad sorulmaz (yaş beyanı yok) ve haftalık anket o hafta çıkmaz", async () => {
    const tables = base();
    const state = await testimonialPromptState(fakeService(tables).service, USER, NOW);
    expect(state).toEqual({ show: true, claimsWeek: true, nameAllowed: false });
    const survey = await surveyEligibility(fakeService(tables).service, USER, NOW);
    expect(survey).toMatchObject({ show: false, reason: "testimonial_week" });
  });

  it("dört etkinlikte kart yok, anket çıkar", async () => {
    const tables = base();
    tables.exam_prep_node_attempts = tables.exam_prep_node_attempts!.slice(0, 4);
    expect((await testimonialPromptState(fakeService(tables).service, USER, NOW)).show).toBe(false);
    expect(await surveyEligibility(fakeService(tables).service, USER, NOW)).toMatchObject({ show: true });
  });

  it("bu hafta anket cevaplandıysa kart beklemez (sonraki haftaya kalır)", async () => {
    const tables = base();
    tables.weekly_surveys = [{ user_id: USER, week_key: "2026-W50" }];
    expect((await testimonialPromptState(fakeService(tables).service, USER, NOW)).show).toBe(false);
  });

  it("kart bir kez: cevaplandıysa ya da kapatıldıysa açılmaz; o hafta anket yine çıkmaz, sonraki hafta çıkar", async () => {
    const tables = base();
    tables.student_testimonials = [{ user_id: USER, source: "bir_cumle", prompt_week: "2026-W50" }];
    expect(await testimonialPromptState(fakeService(tables).service, USER, NOW)).toEqual({ show: false, claimsWeek: true, nameAllowed: false });
    const nextWeek = new Date("2026-12-15T09:00:00Z");
    expect(await testimonialPromptState(fakeService(tables).service, USER, nextWeek)).toEqual({ show: false, claimsWeek: false, nameAllowed: false });
  });

  it("tablo yoksa (göç uygulanmadı) kart açılmaz ve anket bugünkü gibi çıkar", async () => {
    const tables = base();
    expect((await testimonialPromptState(fakeService(tables, { errorOn: "student_testimonials" }).service, USER, NOW)).show).toBe(false);
  });

  it("yetişkin beyanında ad sorulur", async () => {
    const tables = base();
    tables.consent_records = [{ user_id: USER, consent_type: "yas_beyani", evidence: { minor: false } }];
    expect((await testimonialPromptState(fakeService(tables).service, USER, NOW)).nameAllowed).toBe(true);
  });
});

describe("yazım", () => {
  it("küçüğün yazdığı ad saklanmaz; izin işaretsizse kapalı ve metni yazılmaz", async () => {
    const { service, writes } = fakeService({ profiles: [{ id: USER, grade_level: "10. sınıf" }], exam_preps: [], consent_records: [], student_testimonials: [] });
    const out = await savePromptAnswer(service, { userId: USER, body: "Kartlarla tekrar çok işime yaradı.", displayName: "Elif", consent: false }, NOW);
    expect(out).toEqual({ ok: true });
    const row = writes.find((write) => write.table === "student_testimonials")!.value!;
    expect(row).toMatchObject({ display_name: null, minor: true, consent_public: false, consent_text: null, status: "pending", source: "bir_cumle" });
  });

  it("yetişkin izin verince metin ve sürüm kayda geçer", async () => {
    const { service, writes } = fakeService({
      profiles: [{ id: USER, grade_level: "Mezun" }],
      exam_preps: [{ user_id: USER, exam_type: "KPSS" }],
      consent_records: [{ user_id: USER, consent_type: "yas_beyani", evidence: { minor: false } }],
      student_testimonials: [],
    });
    await savePromptAnswer(service, { userId: USER, body: "Anayasa notlarım derse dönüştü.", displayName: "Mert", consent: true }, NOW);
    const row = writes.find((write) => write.table === "student_testimonials")!.value!;
    expect(row).toMatchObject({
      display_name: "Mert",
      minor: false,
      exam_label: "KPSS",
      consent_public: true,
      consent_text: TESTIMONIAL_CONSENT_TEXT,
      consent_version: TESTIMONIAL_CONSENT_VERSION,
    });
  });

  it("ikinci gönderim 409 (kart bir kez)", async () => {
    const { service } = fakeService({ profiles: [], exam_preps: [], consent_records: [], student_testimonials: [] }, { errorOn: "student_testimonials:insert" });
    expect(await savePromptAnswer(service, { userId: USER, dismiss: true }, NOW)).toEqual({ ok: false, status: 409, code: "already_answered" });
  });

  it("izni geri çekmek bütün yorumlarda ve Başarı Karnesi'nde kapatır", async () => {
    const tables: Record<string, Row[]> = {
      student_testimonials: [
        { user_id: USER, body: "Bir", consent_public: true },
        { user_id: USER, body: "İki", consent_public: true },
      ],
      exam_feedback_testimonials: [{ user_id: USER, allow_public_showcase: true }],
    };
    const { service } = fakeService(tables);
    expect(await setTestimonialConsent(service, USER, false, NOW)).toEqual({ ok: true });
    expect(tables.student_testimonials!.every((row) => row.consent_public === false)).toBe(true);
    expect(tables.exam_feedback_testimonials![0]!.allow_public_showcase).toBe(false);
  });

  it("ana sayfa listesi herkese açık işlevden; okunamazsa boş", async () => {
    const rows = [1, 2, 3].map((n) => ({ body: `Yorum metni ${n}.`, display_name: null, grade_label: "12. sınıf", exam_label: "AYT", minor: true }));
    const ok = { rpc: async (name: string) => ({ data: name === "public_testimonials" ? rows : null, error: null }) } as unknown as SupabaseClient;
    expect(await loadPublicTestimonials(ok)).toHaveLength(3);
    const missing = { rpc: async () => ({ data: null, error: { code: "PGRST202" } }) } as unknown as SupabaseClient;
    expect(await loadPublicTestimonials(missing)).toEqual([]);
  });
});

describe("göç (PGlite)", () => {
  const db = new PGlite();
  const migration = read("supabase/migrations/20261211150000_ogrenci_yorumlari.sql");
  const adult = "11111111-1111-4111-8111-111111111111";
  const minor = "22222222-2222-4222-8222-222222222222";
  const other = "33333333-3333-4333-8333-333333333333";

  beforeAll(async () => {
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);
      CREATE TABLE public.exam_feedback_testimonials(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid);
      INSERT INTO auth.users(id) VALUES ('${adult}'), ('${minor}'), ('${other}');`);
    await db.exec(migration);
    // İki kez çalıştırmak zararsız.
    await db.exec(migration);
  }, 60_000);
  afterAll(() => db.close());

  const insert = (values: string) =>
    db.exec(`INSERT INTO student_testimonials(user_id, source, body, display_name, minor, grade_label, exam_label, consent_public, status)
      VALUES ${values}`);
  const shown = async () =>
    (await db.query<{ body: string; display_name: string | null; minor: boolean }>("SELECT * FROM public_testimonials(6)")).rows;

  it("küçüğün adı yazılamaz (kısıt)", async () => {
    await expect(insert(`('${minor}', 'basari_karnesi', 'Metin', 'Elif', true, '10. sınıf', null, true, 'pending')`)).rejects.toThrow(/minor_name/);
  });

  it("bir cümle kartı öğrenci başına bir kez", async () => {
    await db.exec(`INSERT INTO student_testimonials(user_id, source, status, prompt_week) VALUES ('${other}', 'bir_cumle', 'dismissed', '2026-W50')`);
    await expect(
      db.exec(`INSERT INTO student_testimonials(user_id, source, status, body) VALUES ('${other}', 'bir_cumle', 'pending', 'İkinci deneme')`),
    ).rejects.toThrow(/duplicate|unique/i);
  });

  it("iki onaylı izinli yorumla işlev hiçbir şey döndürmez; üçüncüyle döndürür", async () => {
    await insert(`('${adult}', 'basari_karnesi', 'Birinci onaylı yorum', 'Mert', false, 'Mezun', 'KPSS', true, 'approved'),
      ('${minor}', 'basari_karnesi', 'İkinci onaylı yorum', null, true, '11. sınıf', 'TYT', true, 'approved')`);
    // Onaysız, gizlenmiş ve izinsiz yorumlar sayılmaz.
    await insert(`('${adult}', 'basari_karnesi', 'Bekleyen yorum', 'Mert', false, 'Mezun', 'KPSS', true, 'pending'),
      ('${adult}', 'basari_karnesi', 'Gizlenen yorum', 'Mert', false, 'Mezun', 'KPSS', true, 'hidden'),
      ('${adult}', 'basari_karnesi', 'İzni olmayan onaylı yorum', 'Mert', false, 'Mezun', 'KPSS', false, 'approved')`);
    expect(await shown()).toEqual([]);

    await insert(`('${minor}', 'basari_karnesi', 'Üçüncü onaylı yorum', null, true, '12. sınıf', 'AYT', true, 'approved')`);
    const rows = await shown();
    expect(rows.map((row) => row.body).sort()).toEqual(["Birinci onaylı yorum", "Üçüncü onaylı yorum", "İkinci onaylı yorum"].sort());
    expect(rows.every((row) => row.minor === false || row.display_name === null)).toBe(true);
    expect(rows.some((row) => ["Bekleyen yorum", "Gizlenen yorum", "İzni olmayan onaylı yorum"].includes(row.body))).toBe(false);
  });

  it("izin geri çekilince yorum hemen çıkar (üçün altına düşünce bölüm biter)", async () => {
    await db.exec(`UPDATE student_testimonials SET consent_public = false WHERE body = 'Üçüncü onaylı yorum'`);
    expect(await shown()).toEqual([]);
    await db.exec(`UPDATE student_testimonials SET consent_public = true WHERE body = 'Üçüncü onaylı yorum'`);
  });

  it("tarayıcı rolleri tabloyu okuyamaz; herkese açık işlev çalışır", async () => {
    await db.exec("GRANT USAGE ON SCHEMA public TO anon, authenticated");
    await db.exec("SET ROLE anon");
    try {
      await expect(db.query("SELECT body FROM student_testimonials")).rejects.toThrow(/permission denied/);
      const rows = (await db.query<{ body: string }>("SELECT body FROM public_testimonials(6)")).rows;
      expect(rows).toHaveLength(3);
    } finally {
      await db.exec("RESET ROLE");
    }
  });
});

describe("sunucu çıktıları ve kaynak", () => {
  it("ana sayfanın yapılandırılmış verisinde puan ya da yorum yok", () => {
    const page = read("src/app/page.tsx");
    const graph = JSON.stringify([
      organizationJsonLd(),
      websiteJsonLd(),
      softwareApplicationJsonLd([]),
      webPageJsonLd({ name: "Cortex Plus", description: "x", path: "/", about: "software" }),
      faqPageJsonLd([{ question: "Soru?", answer: "Cevap." }], "/"),
    ]);
    expect(graph).not.toMatch(/aggregateRating|"Review"|reviewRating|ratingValue|reviewCount/i);
    // Yorumlar yalnız bölüme gider, JSON-LD'ye verilmez.
    expect(page).toMatch(/<LandingPage prices=\{prices\} testimonials=\{testimonials\}[^>]*\/>/);
    const jsonLdBlock = page.slice(page.indexOf("<JsonLd"), page.indexOf("/>", page.indexOf("<JsonLd")));
    expect(jsonLdBlock).not.toContain("testimonial");
  });

  it("onay kuyruğunda metin düzenlenemez: sayfada yazı alanı yok, eylem yalnız durumu yazar", () => {
    const page = read("src/app/admin/yorumlar/page.tsx");
    expect(page).not.toMatch(/<textarea|<input/);
    const action = read("src/app/admin/testimonial-actions.ts");
    expect(action).toMatch(/\.update\(\{ status: parsed\.data\.decision, reviewed_by: actorId, reviewed_at:/);
    expect(action).not.toMatch(/body:/);
    expect(action).toContain("requireAdminActor");
  });

  it("hesap silinince yorumlar da gider", () => {
    const purge = read("src/lib/privacy/account-deletion.ts");
    expect(purge.match(/"student_testimonials"/g)?.length).toBe(2);
  });

  it("göç yalnız ekler", () => {
    const sql = read("supabase/migrations/20261211150000_ogrenci_yorumlari.sql")
      .split("\n")
      .filter((line) => !line.trim().startsWith("--"))
      .join("\n");
    // "ON DELETE CASCADE" yabancı anahtar kuralıdır, silme komutu değil: yalnız komut başları sayılır.
    expect(sql).not.toMatch(/^\s*(DROP|DELETE|UPDATE|TRUNCATE)\b|ALTER TABLE [^;]*\bDROP\b/im);
  });
});
