// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ExamPrepCard } from "@/components/parity/exam-prep";
import {
  dayDiff,
  examCardProgressLine,
  examDateColumn,
  examGroupOf,
  examTabLabel,
  groupUpcoming,
  NEW_PREP_OPTIONS,
  relativeDayLabel,
  sortPast,
} from "@/lib/mobile/exam-list";
import { goalMinutesOf, summarizeWeek, weekdayShort, weekLessonsLine } from "@/lib/mobile/profile-week";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/deneme-sinavlari",
}));

afterEach(cleanup);

const root = path.resolve(__dirname, "../..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

/** 2026-12-10 perşembe; hafta 7–13 Aralık (pazartesi–pazar), gelecek hafta 14–20 Aralık. */
const TODAY = "2026-12-10";

const card = (id: string, examDate: string | null, extra: Partial<ExamPrepCard> = {}): ExamPrepCard => ({
  id,
  title: `Hazırlık ${id}`,
  examType: "YKS",
  progressPct: 30,
  daysLabel: "",
  topicsDone: 1,
  topicsTotal: 4,
  targetScore: 75,
  dated: Boolean(examDate),
  examDate,
  continueHref: `/deneme-sinavlari/${id}`,
  next: { kind: "lesson", kindLabel: "Konu anlatımı", heading: "Giriş", minutes: 8, href: `/deneme-sinavlari/${id}/dugum/n` },
  ...extra,
});

describe("Sınavlar listesi: tarih grupları (İstanbul günü, hafta pazartesi başlar)", () => {
  it("bu hafta pazar akşamına kadar, gelecek hafta sonraki pazara kadar, sonrası daha sonra; tarihsiz ayrı", () => {
    expect(examGroupOf("2026-12-10", TODAY)).toBe("this-week");
    expect(examGroupOf("2026-12-13", TODAY)).toBe("this-week");
    expect(examGroupOf("2026-12-14", TODAY)).toBe("next-week");
    expect(examGroupOf("2026-12-20", TODAY)).toBe("next-week");
    expect(examGroupOf("2026-12-21", TODAY)).toBe("later");
    expect(examGroupOf(null, TODAY)).toBe("undated");
    expect(examGroupOf("bozuk", TODAY)).toBe("undated");
  });

  it("pazar günü hafta sınırı kaymaz; pazartesi yeni hafta başlar", () => {
    expect(examGroupOf("2026-12-13", "2026-12-13")).toBe("this-week");
    expect(examGroupOf("2026-12-14", "2026-12-13")).toBe("next-week");
    expect(examGroupOf("2026-12-14", "2026-12-14")).toBe("this-week");
    expect(examGroupOf("2026-12-21", "2026-12-14")).toBe("next-week");
  });

  it("yıl sonu: gün farkı ve hafta takvimden, saat diliminden bağımsız", () => {
    expect(dayDiff("2026-12-31", "2027-01-01")).toBe(1);
    expect(examGroupOf("2027-01-03", "2026-12-31")).toBe("this-week");
    expect(examGroupOf("2027-01-04", "2026-12-31")).toBe("next-week");
  });

  it("tarih sütunu: gün numarası, ay kısaltması, göreli söz", () => {
    expect(examDateColumn("2026-12-11", TODAY)).toEqual({ day: "11", month: "Ara", relative: "Yarın" });
    expect(examDateColumn("2027-01-05", TODAY)).toEqual({ day: "5", month: "Oca", relative: "26 gün sonra" });
    expect(examDateColumn("2026-12-10T09:00:00Z", TODAY)?.relative).toBe("Bugün");
    expect(examDateColumn(null, TODAY)).toBeNull();
    expect(relativeDayLabel(TODAY, "2026-12-09")).toBe("Dün");
    expect(relativeDayLabel(TODAY, "2026-12-01")).toBe("9 gün önce");
  });

  it("gruplar sırayla, tarihliler en yakın önce, tarihsizler sonda gelen sırayla; boş grup yok", () => {
    const groups = groupUpcoming(
      [card("sonra", "2027-02-01"), card("tarihsiz-1", null), card("yarin", "2026-12-11"), card("gelecek", "2026-12-15"), card("bugun", "2026-12-10"), card("tarihsiz-2", null)],
      TODAY,
    );
    expect(groups.map((group) => group.label)).toEqual(["Bu hafta", "Gelecek hafta", "Daha sonra", "Tarih belli değil"]);
    expect(groups[0].cards.map((item) => item.id)).toEqual(["bugun", "yarin"]);
    expect(groups[3].cards.map((item) => item.id)).toEqual(["tarihsiz-1", "tarihsiz-2"]);
    expect(groupUpcoming([card("a", null)], TODAY).map((group) => group.key)).toEqual(["undated"]);
  });

  it("geçmiş en yakın önce; sekme adı sayısıyla; tamamlama ve hedef satırı", () => {
    expect(sortPast([card("eski", "2026-10-01"), card("yeni", "2026-12-01")]).map((item) => item.id)).toEqual(["yeni", "eski"]);
    expect(examTabLabel("upcoming", 3)).toBe("Yaklaşanlar 3");
    expect(examTabLabel("drafts", 0)).toBe("Taslaklar 0");
    expect(examTabLabel("past", 2)).toBe("Geçmiş 2");
    expect(examCardProgressLine(34.4, 80)).toBe("%34 tamamlandı · Hedef %80");
    expect(examCardProgressLine(0, null)).toBe("%0 tamamlandı");
    expect(examCardProgressLine(120, 0)).toBe("%100 tamamlandı");
  });

  it("'Yeni hazırlık başlat' bugünkü üç yol", () => {
    expect(NEW_PREP_OPTIONS.map((option) => option.href)).toEqual([
      "/deneme-sinavlari/olustur",
      "/deneme-sinavlari/mufredat",
      "/deneme-sinavlari/resmi",
    ]);
  });
});

describe("Sınavlar listesi bileşeni", () => {
  it("sayılı sekmeler, tek birincil düğme (ilk kart), durum rozeti yok; sekmeler arası geçiş", async () => {
    const { MobileExamList } = await import("@/components/mobile/mobile-exam-list");
    render(
      <MobileExamList
        cards={[card("b", "2026-12-15"), card("a", "2026-12-11"), card("eski", "2026-12-01", { past: true, next: null })]}
        today={TODAY}
      />,
    );
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Yaklaşanlar 2", "Taslaklar 0", "Geçmiş 1"]);
    const primary = document.querySelectorAll(".cxm-exam-go.is-primary");
    expect(primary).toHaveLength(1);
    expect(primary[0].getAttribute("href")).toBe("/deneme-sinavlari/a/dugum/n");
    expect(screen.queryByText(/Yolunda|Geride/)).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Geçmiş 1" }));
    expect(screen.getByText("9 gün önce")).toBeTruthy();
    expect(document.querySelectorAll(".cxm-exam-go.is-primary")).toHaveLength(0);
  });
});

describe("profilin haftası (mevcut kayıtlardan, yeni tablo yok)", () => {
  it("son 7 gün bugün en sağda; aynı adım bir gün bir kez; ders sayısı farklı ders adımları", () => {
    const week = summarizeWeek(
      [
        { nodeId: "l1", day: "2026-12-04", kind: "lesson" },
        { nodeId: "l1", day: "2026-12-04", kind: "lesson" },
        { nodeId: "q1", day: "2026-12-04", kind: "quiz" },
        { nodeId: "l1", day: "2026-12-10", kind: "lesson" },
        { nodeId: "l2", day: "2026-12-10", kind: "lesson" },
        { nodeId: "eski", day: "2026-12-03", kind: "lesson" },
      ],
      TODAY,
    );
    expect(week.days.map((day) => day.iso)).toEqual([
      "2026-12-04",
      "2026-12-05",
      "2026-12-06",
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
    ]);
    expect(week.days.map((day) => day.count)).toEqual([2, 0, 0, 0, 0, 0, 2]);
    expect(week.days[6]).toMatchObject({ isToday: true, label: "Per" });
    expect(week.lessonsDone).toBe(2);
    expect(weekdayShort("2026-12-07")).toBe("Pzt");
  });

  it("günlük dakika yalnız geçerli aralıkta; yoksa blok çizilmez (null)", () => {
    expect(goalMinutesOf(45)).toBe(45);
    expect(goalMinutesOf(0)).toBeNull();
    expect(goalMinutesOf("45")).toBeNull();
    expect(goalMinutesOf(null)).toBeNull();
    expect(weekLessonsLine(3)).toBe("Son 7 günde 3 ders tamamladın");
    expect(weekLessonsLine(0)).toBe("Son 7 günde henüz bir ders tamamlamadın");
  });
});

describe("bağlantılar: yalnız uygulamada, web değişmez", () => {
  it("Sınavlar ve profil sayfası uygulamayı sunucuda tanır; ek okuma yalnız uygulamada", () => {
    const exams = read("src/app/deneme-sinavlari/page.tsx");
    expect(exams).toContain("readNativeRequest()");
    expect(exams).toMatch(/native=\{native\} today=\{native \? istanbulDay\(\) : null\}/);
    const profile = read("src/app/profil/page.tsx");
    expect(profile).toMatch(/native \? loadProfileWeek\(supabase, user\.id\) : Promise\.resolve\(null\)/);
    expect(profile).toContain("hideSummary={Boolean(week)}");
    expect(read("src/app/ogretmen/page.tsx")).toContain('from "@/lib/platform/native-request"');
  });

  it("profilin okuması cevap anahtarı taşıyan sütunu okumaz", () => {
    const loader = read("src/lib/mobile/profile-week-load.ts");
    expect(loader).toContain('.select("node_id, updated_at, exam_prep_nodes(kind)")');
    expect((loader.match(/\.select\("[^"]*"\)/g) ?? []).join(" ")).not.toMatch(/payload/);
  });

  it("iskeletler ayrı hafif dosyada; uygulamada web iskeleti gizlenir", () => {
    const skeleton = read("src/components/parity/shell-skeleton.tsx");
    expect(skeleton).toContain('from "@/components/mobile/mobile-skeletons"');
    expect(skeleton).not.toMatch(/mobile-exam-list|mobile-profile"/);
    expect(read("src/styles/mobile.css")).toMatch(/html\.cx-native \.cx-skel--web \{\s*display: none;/);
  });
});
