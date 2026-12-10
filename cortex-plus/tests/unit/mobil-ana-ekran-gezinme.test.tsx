// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { CockpitPrep } from "@/lib/learning/home-cockpit-model";
import { nextPrepStep, nextPrepSteps, type PrepCardNode } from "@/lib/learning/prep-cards";
import { askTopicFromConversations, homePrepsFromCockpit } from "@/lib/mobile/home-server";
import { isPlusPath, studentBottomTabs } from "@/components/parity/student-shell-nav";
import { HOME_SEND_EVENT, isHomeSendKind } from "@/lib/ui/home-events";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/ogretmen" }));

afterEach(cleanup);

const root = path.resolve(__dirname, "../..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

const prep = (id: string, extra: Partial<CockpitPrep> = {}): CockpitPrep => ({
  id,
  title: `Hazırlık ${id}`,
  subject: "Biyoloji",
  examDate: null,
  daysLeft: null,
  behind: false,
  progress: { done: 1, total: 4, pct: 25 },
  next: null,
  upcoming: [
    { kind: "lesson", kindLabel: "Konu anlatımı", heading: "A", minutes: 12, href: `/deneme-sinavlari/${id}/dugum/a` },
    { kind: "quiz", kindLabel: "Konu testi", heading: "A", minutes: null, href: `/deneme-sinavlari/${id}/dugum/b` },
    { kind: "cards", kindLabel: "Kartlar", heading: "A", minutes: 4, href: `/deneme-sinavlari/${id}/dugum/c` },
  ],
  topics: [],
  currentTopic: 0,
  href: `/deneme-sinavlari/${id}`,
  createdAt: null,
  ...extra,
});

describe("ana ekranın hazırlık kartları (sunucu, yeni sorgu yok)", () => {
  it("son çalışılan önce, sonra ana ekranın sırası, sınavı geçmişler en sonda; en çok iki adım", () => {
    const rows = homePrepsFromCockpit(
      [prep("eski", { daysLeft: -3 }), prep("a", { daysLeft: 5 }), prep("b"), prep("son", { daysLeft: 20 })],
      "son",
    );
    expect(rows.map((row) => row.prepId)).toEqual(["son", "a", "b", "eski"]);
    expect(rows[0].steps).toHaveLength(2);
    expect(rows[0].steps[1].minutes).toBeNull();
    expect(rows[0]).toMatchObject({ href: "/deneme-sinavlari/son", progressPct: 25, status: null });
  });

  it("son çalışılan bilinmiyorsa ana ekranın sırası korunur", () => {
    expect(homePrepsFromCockpit([prep("a"), prep("b")], null).map((row) => row.prepId)).toEqual(["a", "b"]);
  });

  it("sor çubuğunun konusu: son 7 günün en yeni konu başlıklı konuşması; varsayılan başlık sayılmaz", () => {
    const now = new Date("2026-12-10T12:00:00Z");
    expect(
      askTopicFromConversations(
        [
          { title: "Yeni sohbet", updatedAt: "2026-12-10T10:00:00Z" },
          { title: "[Biyoloji] Hücre bölünmesi", updatedAt: "2026-12-09T10:00:00Z" },
        ],
        now,
      ),
    ).toBe("Hücre bölünmesi");
    expect(askTopicFromConversations([{ title: "Türev", updatedAt: "2026-11-20T10:00:00Z" }], now)).toBeNull();
  });
});

describe("sıradaki adımlar", () => {
  const nodes: PrepCardNode[] = [
    { id: "n3", status: "locked", kind: "quiz", title: "Test", sortOrder: 3 },
    { id: "n1", status: "done", kind: "lesson", title: "Ders 1", sortOrder: 1 },
    { id: "n2", status: "ready", kind: "lesson", title: "Ders 2", sortOrder: 2 },
  ];

  it("ilk adım nextPrepStep ile aynı; ikincisi sıradaki geçilmemiş adım", () => {
    const steps = nextPrepSteps("p", nodes);
    expect(steps.map((step) => step.href)).toEqual(["/deneme-sinavlari/p/dugum/n2", "/deneme-sinavlari/p/dugum/n3"]);
    expect(nextPrepStep("p", nodes)).toEqual(steps[0]);
    expect(nextPrepSteps("p", nodes, new Set(["quiz"]))).toHaveLength(1);
  });
});

describe("gezinme", () => {
  it("dört öğe: Stüdyo sekmesi yok; araçlar \"+\" bölgesinde", () => {
    expect(studentBottomTabs.map((tab) => tab.id)).toEqual(["home", "exams", "profile"]);
    for (const page of ["/araclar", "/studio/quiz", "/soru-coz", "/quizler", "/flashcardlar/x"]) expect(isPlusPath(page), page).toBe(true);
    for (const page of ["/ogretmen", "/deneme-sinavlari", "/dokumanlar", "/profil"]) expect(isPlusPath(page), page).toBe(false);
  });

  it("alt çubuk: \"+\" bölgesinde hiçbir sekme etkin değil, + etkin; Kütüphane paneli açar", async () => {
    const { StudentBottomNav } = await import("@/components/parity/student-bottom-nav");
    const onLibrary = vi.fn();
    const onPlus = vi.fn();
    const { container } = render(
      <StudentBottomNav pathname="/studio/quiz" profileIcon={<span>P</span>} profileLabel="Profil" onLibrary={onLibrary} onPlus={onPlus} />,
    );
    expect(container.querySelectorAll(".cp-sor-bottomnav-tray > .cp-sor-bottomnav-link")).toHaveLength(4);
    expect(container.querySelector('[aria-current="page"]')?.className).toContain("cp-sor-bottomnav-plus");
    expect(container.querySelector(".cp-sor-bottomnav-plus")?.getAttribute("data-on")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Kütüphane" }));
    fireEvent.click(screen.getByRole("button", { name: "Yeni" }));
    expect(onLibrary).toHaveBeenCalledTimes(1);
    expect(onPlus).toHaveBeenCalledTimes(1);
  });

  it("öğretmene gönder: türler ve sohbetin dinleyicisi (aynı dokunuşta kamera/galeri, gelişte dosya penceresi)", () => {
    expect(["kamera", "foto", "dosya", "yaz"].every(isHomeSendKind)).toBe(true);
    expect(isHomeSendKind("oyun")).toBe(false);
    const panel = read("src/components/chat/chat-panel.tsx");
    expect(panel).toContain("window.addEventListener(HOME_SEND_EVENT, onSend);");
    expect(panel).toMatch(/if \(detail\.arrived \|\| detail\.kind === "dosya"\) \{\s*setUploadOpen\(true\);/);
    expect(panel).toContain('if (detail.kind === "kamera") cameraInputRef.current?.click();');
    const shell = read("src/components/parity/sor-shell.tsx");
    expect(shell).toContain('const kind = params.get("gonder");');
    expect(shell).toContain("new CustomEvent(HOME_SEND_EVENT, { detail: { kind, arrived: true } })");
    expect(HOME_SEND_EVENT).toBe("cp:home-send");
  });
});

describe("ana ekran sayfası", () => {
  const page = read("src/app/ogretmen/page.tsx");

  it("mobil ana ekran yalnız uygulamada (tarayıcı kimliği) ve sohbet açık değilken; yeni sorgu yalnız son çalışılan", () => {
    expect(page).toContain("const native = !hasConversation && (await readNativeRequest());");
    // 10 Aralık 2026 (PR-5): tanıma ortak yardımcıda (Sınavlar ve profil de kullanır).
    expect(read("src/lib/platform/native-request.ts")).toContain("isNativeUserAgent((await headers()).get(\"user-agent\"))");
    expect(page).toContain("native && withPreps ? loadLastStudiedPrepId(supabase, user.id) : Promise.resolve(null)");
    expect(page).toMatch(/<ChatPanel\s+mobileHome=\{mobileHome\}/);
  });

  it("sohbet paneli: aşama varken selam/gösterge yok; ek seçilince aşama kalkar; yazma alanı aşamayla gizli", () => {
    const panel = read("src/components/chat/chat-panel.tsx");
    expect(panel).toContain("const mobileHomeMode = Boolean(mobileHome) && showParityEmpty && !examChrome && !pendingFile && !pendingRemote;");
    expect(read("src/styles/mobile.css")).toMatch(/\.cp-sor-root:has\(\.cxm-home-stage\) \.cp-sor-composer-zone \{\s*display: none;/);
  });

  it("iskelet: uygulamada mobil ana ekranın blokları (CSS seçer)", () => {
    const skeleton = read("src/components/parity/shell-skeleton.tsx");
    expect(skeleton).toContain('<MobileHomeSkeleton className="cxm-skel-native" />');
    expect(skeleton).toContain("<StudentBottomNav");
    expect(read("src/styles/mobile.css")).toMatch(/html\.cx-native \.cx-skel--home \{\s*display: none;/);
  });
});
