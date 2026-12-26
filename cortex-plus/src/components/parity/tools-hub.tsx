"use client";

import { studioScreen } from "@/lib/studio-screen";
import Link from "next/link";
import {
  ArrowUpRight,
  BookOpen,
  Camera,
  FileText,
  CircleDot,
  FlaskConical,
  Layers,
  LineChart,
  MessageSquare,
  Mic,
  NotebookPen,
  Ruler,
  Sigma,
  Superscript,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Icon3D, type Icon3DName } from "@/components/ui/icon-3d";
import { TOOLS, type Tool } from "@/lib/parity/tools";
import { StudioGallery, StudioShortcut } from "@/components/parity/studio-gallery";
import { PageShell } from "@/components/parity/page-shell";
import { useStudentShellAccount } from "@/lib/student/student-shell-context";
import { Gate } from "@/components/entitlements/gate";
import { useEntitlementUi } from "@/components/entitlements/entitlement-ui";
import type { Action } from "@/lib/entitlements/types";
import { useRef, useState, type KeyboardEvent, type ReactElement, type ReactNode } from "react";

/** K2: kapı yalnız `ui.v2.kullanim` açıkken; kapalıyken çocuğu olduğu gibi döner (DOM aynı). */
function UsageGate({ action, children }: { action: Action; children: ReactElement }) {
  const on = Boolean(useEntitlementUi()?.usage);
  return on ? (
    <Gate action={action} asChild>
      {children}
    </Gate>
  ) : (
    children
  );
}
import { EmojiLabel } from "@/components/ui/emoji-label";

/**
 * Çalışma Stüdyosu sekmesi (eski adı Araçlar; 8 Kasım 2026). Sayfanın ana bölümü sekiz stüdyo (StudioGallery):
 * her biri kendi rengiyle büyük kart ve doğrudan stüdyosunu açar. Altında bu sayfada açılan interaktif
 * laboratuvarlar ve hesap araçları, en altta başka bölüme götüren kısayollar (dışa açılan okla).
 * Önceki sekmeli ve aramalı düzen kalktı: on sekiz araçtan ders filtresiyle arama, öğrencinin asıl işi olan
 * stüdyoları üçüncü sekmenin arkasına saklıyordu.
 */

const ICONS: Record<string, LucideIcon> = {
  denklem: Superscript,
  integral: Sigma,
  periyodik: FlaskConical,
  birim: Ruler,
  "birim-cember": CircleDot,
  parabol: LineChart,
  hucre: FlaskConical,
  "soru-coz": Camera,
  flashcard: Layers,
  quiz: BookOpen,
  deneme: FileText,
  dokuman: FileText,
  ilerleme: LineChart,
  sohbetler: MessageSquare,
  yanlislarim: NotebookPen,
  anlat: Mic,
  "dogru-yanlis": BookOpen,
};

/** P9 (ui.v2.studyoTek): iki sekme; stüdyolar bir sekmede, laboratuvar ve hesap araçları ötekinde. */
export const TOOLS_TABS = [
  { id: "studyolar", label: "Stüdyolar" },
  { id: "araclar", label: "Laboratuvar ve hesap" },
] as const;
type ToolsTab = (typeof TOOLS_TABS)[number]["id"];

function ToolsTabs({ studios, tools }: { studios: ReactNode; tools: ReactNode }) {
  const [tab, setTab] = useState<ToolsTab>("studyolar");
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const onKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = TOOLS_TABS.length - 1;
    const next =
      event.key === "ArrowRight" ? (index === last ? 0 : index + 1)
      : event.key === "ArrowLeft" ? (index === 0 ? last : index - 1)
      : event.key === "Home" ? 0
      : event.key === "End" ? last
      : -1;
    if (next < 0) return;
    event.preventDefault();
    setTab(TOOLS_TABS[next].id);
    refs.current[next]?.focus();
  };
  return (
    <>
      <div className="tools-tabs" role="tablist" aria-label="Çalışma Stüdyosu bölümleri">
        {TOOLS_TABS.map((item, index) => (
          <button
            key={item.id}
            ref={(node) => {
              refs.current[index] = node;
            }}
            type="button"
            role="tab"
            id={`tools-tab-${item.id}`}
            aria-controls={`tools-panel-${item.id}`}
            aria-selected={tab === item.id}
            tabIndex={tab === item.id ? 0 : -1}
            className="tools-tab"
            onClick={() => setTab(item.id)}
            onKeyDown={(event) => onKey(event, index)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="tools-panel-studyolar" aria-labelledby="tools-tab-studyolar" hidden={tab !== "studyolar"}>
        {studios}
      </div>
      <div role="tabpanel" id="tools-panel-araclar" aria-labelledby="tools-tab-araclar" hidden={tab !== "araclar"}>
        {tools}
      </div>
    </>
  );
}

export function ToolsHub({
  lesson,
  deck,
  gated = false,
  cram = null,
  studioHrefs = {},
  tabs = false,
}: {
  lesson?: { title: string; page: number; evidence: string; reason?: string; href: string;
    card?: { prompt: string; solution: string } } | null;
  deck?: { dueCount: number; total: number };
  gated?: boolean;
  /** Son hazırlığın sınav sabahı kâğıdı (15 Kasım 2026); hazırlık yoksa kart yok. */
  cram?: { href: string; prepTitle: string } | null;
  /** Hazırlığa bağlı stüdyo bağlantıları (çizimli video son çalışılan hazırlığın video sayfasına; 1 Aralık 2026). */
  studioHrefs?: Partial<Record<string, string>>;
  /** P9 (ui.v2.studyoTek): iki sekme, "Kısayollar" bloğu yok. Kapalıyken DOM bugünkü gibi. */
  tabs?: boolean;
}) {
  const shellAccount = useStudentShellAccount();
  const freeAccount = shellAccount ? shellAccount.showsUpgradeChrome : false;
  // Stüdyolar kendi galerisinde (studios.ts); burada yalnız laboratuvar, hesap aracı ve kısayol.
  const labs = TOOLS.filter((t) => t.category === "simulasyon");
  const calculators = TOOLS.filter((t) => t.category === "odak" && t.kind === "hesap");
  const shortcuts = TOOLS.filter((t) => t.category === "odak" && t.kind === "kisayol");

  return (
    <PageShell
      studioId={68}
      className="tools"
      eyebrow={
        <>
          <span aria-hidden className="tools-kicker-dot" />
          Çalışma Stüdyosu
        </>
      }
      title="Bugün nasıl çalışmak istersin?"
      lead="Bir stüdyo seç; konunu yaz ya da belgeni seç, saniyeler içinde hazır."
    >
      {lesson && <a href={lesson.href} className="tools-deck" data-study-lesson>
        <span className="tools-deck-text">
          <strong>{lesson.title} · s.&nbsp;{lesson.page}</strong>
          <span>{lesson.evidence}</span>
          <span>{lesson.reason}</span>
        </span>
        <span className="tools-deck-go">Derse dön</span>
      </a>}
      {lesson?.card && (
        <section className="tools-deck" data-study-card aria-label="Dersin bilgi kartı">
          <div className="tools-deck-text">
            <strong>Bilgi kartı · s. {lesson.page}</strong>
            <p>{lesson.card.prompt}</p>
            <details onToggle={event => {
              // Keep the revealed solution above the fixed mobile composer.
              const panel = event.currentTarget;
              if (panel.open) panel.closest("[data-study-card]")?.scrollIntoView({block: "center", behavior: "instant"});
            }}>
              <summary className="min-h-11 cursor-pointer py-3 font-semibold">Kartın çözümü</summary>
              <p>{lesson.card.solution}</p>
            </details>
            <span>Bu tekrar ilerlemeni veya sonucunu değiştirmez.</span>
          </div>
        </section>
      )}

      {tabs ? (
        <ToolsTabs
          studios={
            <>
            {deck && deck.total > 0 ? (
              // Genel tekrar destesi (8 Kasım 2026): sohbetten eklenen bilgiler günü gelince burada.
              <Link href="/tekrar" className={cn("tools-deck", deck.dueCount > 0 && "is-due")}>
                <Icon3D name="tekrar" size={52} />
                <span className="tools-deck-text">
                  <strong>Tekrar destem</strong>
                  <span>
                    {deck.dueCount > 0
                      ? `Bugün ${deck.dueCount} kart seni bekliyor`
                      : `Destende ${deck.total} kart; bugün tekrar yok`}
                  </span>
                </span>
                <span className="tools-deck-go">{deck.dueCount > 0 ? "Başla" : "Aç"}</span>
              </Link>
            ) : null}
      
            {cram ? (
              // Sınav sabahı kâğıdı (15 Kasım 2026, ürün sahibi): yalnız öğretmen sohbetinin menüsündeydi.
              // K2: kapılıyken (bayrak) ücretsiz planın kilidi kartta baştan görünür.
              <UsageGate action="cram.export">
              <Link
                href={cram.href}
                {...studioScreen(131)} className="tools-deck tools-cram"
                aria-label={`Sınav Sabahı Kağıdı, ${cram.prepTitle}`}
              >
                <span className="tools-cram-icon" aria-hidden>
                  <Zap size={24} />
                </span>
                <span className="tools-deck-text">
                  <strong>
                  <EmojiLabel text="⚡ Sınav Sabahı Kağıdı" />
                </strong>
                  {/* 1 Aralık 2026 (canlı test): kâğıdın hangi hazırlığa ait olduğu net değildi. */}
                  <span className="tools-cram-prep">
                    Hazırlık: <b>{cram.prepTitle}</b> · son çalıştığın
                  </span>
                  <span>Formüller, tuzaklar ve yanıldığın noktalar tek sayfada</span>
                </span>
                <span className="tools-deck-go">Aç</span>
              </Link>
              </UsageGate>
            ) : null}
      
            <StudioShortcut href={studioHrefs?.flashcard} />
            <StudioGallery freeAccount={freeAccount} gated={gated} hrefs={studioHrefs} />
            </>
          }
          tools={
            <>
      
            <section className="tools-section">
              <h2>
                İnteraktif laboratuvarlar
                <span>{labs.length}</span>
              </h2>
              <div className="tools-grid">
                {labs.map((t) => (
                  <ToolCard key={t.id} tool={t} />
                ))}
              </div>
            </section>
      
            <section className="tools-section">
              <h2>
                Hesap araçları
                <span>{calculators.length}</span>
              </h2>
              <div className="tools-grid">
                {calculators.map((t) => (
                  <ToolCard key={t.id} tool={t} />
                ))}
              </div>
            </section>
      
            </>
          }
        />
      ) : (
        <>
          {deck && deck.total > 0 ? (
            // Genel tekrar destesi (8 Kasım 2026): sohbetten eklenen bilgiler günü gelince burada.
            <Link href="/tekrar" className={cn("tools-deck", deck.dueCount > 0 && "is-due")}>
              <Icon3D name="tekrar" size={52} />
              <span className="tools-deck-text">
                <strong>Tekrar destem</strong>
                <span>
                  {deck.dueCount > 0
                    ? `Bugün ${deck.dueCount} kart seni bekliyor`
                    : `Destende ${deck.total} kart; bugün tekrar yok`}
                </span>
              </span>
              <span className="tools-deck-go">{deck.dueCount > 0 ? "Başla" : "Aç"}</span>
            </Link>
          ) : null}
    
          {cram ? (
            // Sınav sabahı kâğıdı (15 Kasım 2026, ürün sahibi): yalnız öğretmen sohbetinin menüsündeydi.
            // K2: kapılıyken (bayrak) ücretsiz planın kilidi kartta baştan görünür.
            <UsageGate action="cram.export">
            <Link
              href={cram.href}
              {...studioScreen(131)} className="tools-deck tools-cram"
              aria-label={`Sınav Sabahı Kağıdı, ${cram.prepTitle}`}
            >
              <span className="tools-cram-icon" aria-hidden>
                <Zap size={24} />
              </span>
              <span className="tools-deck-text">
                <strong>
                <EmojiLabel text="⚡ Sınav Sabahı Kağıdı" />
              </strong>
                {/* 1 Aralık 2026 (canlı test): kâğıdın hangi hazırlığa ait olduğu net değildi. */}
                <span className="tools-cram-prep">
                  Hazırlık: <b>{cram.prepTitle}</b> · son çalıştığın
                </span>
                <span>Formüller, tuzaklar ve yanıldığın noktalar tek sayfada</span>
              </span>
              <span className="tools-deck-go">Aç</span>
            </Link>
            </UsageGate>
          ) : null}
    
          <StudioShortcut href={studioHrefs?.flashcard} />
          <StudioGallery freeAccount={freeAccount} gated={gated} hrefs={studioHrefs} />
    
          <section className="tools-section">
            <h2>
              İnteraktif laboratuvarlar
              <span>{labs.length}</span>
            </h2>
            <div className="tools-grid">
              {labs.map((t) => (
                <ToolCard key={t.id} tool={t} />
              ))}
            </div>
          </section>
    
          <section className="tools-section">
            <h2>
              Hesap araçları
              <span>{calculators.length}</span>
            </h2>
            <div className="tools-grid">
              {calculators.map((t) => (
                <ToolCard key={t.id} tool={t} />
              ))}
            </div>
          </section>
    
          {/* 8 Kasım 2026 (kurucu turu): kısayollar menüdeki sayfaları tekrar ediyordu, dört büyük kart ekranın yarısını
              alıyordu. Tek satırlık haplar; hepsi yine bir dokunuşta. */}
          <section className="tools-section tools-section--shortcuts" aria-label="Kısayollar">
            <h2>Kısayollar</h2>
            <div className="tools-shortcuts">
              {shortcuts.map((t) => {
                const Icon = ICONS[t.id] ?? Layers;
                return (
                  <Link key={t.id} href={t.href} className="tools-shortcut">
                    <Icon className="h-4 w-4" aria-hidden />
                    {t.title}
                  </Link>
                );
              })}
            </div>
          </section>
        </>
      )}
    </PageShell>
  );
}

/** Hesap araçlarının 3B görseli (tasarım 7. adım); kısayollar düz simgede kalır. */
const ICONS_3D: Partial<Record<string, Icon3DName>> = {
  denklem: "denklem",
  integral: "integral",
  periyodik: "periyodik",
  birim: "birim",
};

function ToolCard({ tool }: { tool: Tool }) {
  const Icon = ICONS[tool.id] ?? Layers;
  const art = ICONS_3D[tool.id];
  const isShortcut = tool.kind === "kisayol";

  return (
    <Link
      href={tool.href}
      className={cn("tool-card", isShortcut && "is-shortcut")}
    >
      <span className={cn("tool-icon", art && "tool-icon--3d")} aria-hidden>
        {art ? <Icon3D name={art} size={44} /> : <Icon className="h-5 w-5" />}
      </span>
      <span className="tool-body">
        <span className="tool-title">
          {tool.title}
          {/* Dışa açılan ok: bu kart seni başka bir bölüme götürüyor. */}
          {isShortcut ? (
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
          ) : null}
        </span>
        <span className="tool-blurb">{tool.blurb}</span>
      </span>
      <span className="tool-meta">
        <span className={cn("tool-kind", isShortcut ? "is-shortcut" : "is-hesap")}>
          {/* Laboratuvar "Hesap" yazıyordu (8 Kasım 2026). */}
          {isShortcut ? "Kısayol" : tool.category === "simulasyon" ? "Laboratuvar" : "Hesap"}
        </span>
        <span className="tool-subject">{tool.subject}</span>
      </span>
    </Link>
  );
}
