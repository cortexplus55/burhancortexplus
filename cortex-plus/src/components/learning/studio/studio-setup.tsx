"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FileUp, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { DOCUMENT_UPLOAD_ACCEPT } from "@/lib/documents/upload-accept";
import { useUniversalDocumentUpload } from "@/lib/documents/use-universal-upload";
import { postDocumentProcess, requestDocumentProcessing } from "@/lib/documents/process-session";
import { photoSetProgressLine } from "@/lib/learning/exam-wizard-copy";

/**
 * Araçların ortak kurulumu (19 Ekim 2026). Canlıda her aracı ayrı belgeyle denedik ve şunları
 * gördük: kart ve podcast belge seçtirmiyordu (yalnız belge sayfasındaki bağlantıyla), Doğru/Yanlış
 * ve sözlü hiç belge almıyordu, sayı ya da süre seçilemiyordu, yeni belge Araçlar'dan
 * yüklenemiyordu ve belge seçilince örnek konular belgeyle ilgisizdi. Bunların hepsi burada.
 */

export type StudioDocument = { id: string; fileName: string; topics: string[] };
export type StudioSourceMode = "topic" | "document";

/** Belge seçiliyken ilk öneri: belgenin tamamı. Sunucu bu ifadeyi tanır (`isWholeDocumentRequest`). */
export const WHOLE_DOCUMENT_TOPIC = "Belgenin tamamı";

/** Belge seçiliyse önerilen konular: tamamı + belgenin kendi konuları. */
export function documentSuggestions(document: StudioDocument | null | undefined): string[] | undefined {
  if (!document) return undefined;
  return [WHOLE_DOCUMENT_TOPIC, ...document.topics.slice(0, 5)];
}

export function StudioSourcePicker({
  documents,
  mode,
  onModeChange,
  documentId,
  onDocumentChange,
  idPrefix,
}: {
  documents: StudioDocument[];
  mode: StudioSourceMode;
  onModeChange: (mode: StudioSourceMode) => void;
  documentId: string | null;
  onDocumentChange: (id: string | null) => void;
  idPrefix: string;
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const pendingNew = documentId && !documents.some((doc) => doc.id === documentId);

  /*
    Ortak yükleme motoru (31 Ekim 2026, use-universal-upload.ts): araç tek belge alır; birden çok fotoğraf seçilirse
    tek belgede birleşir. Dosya başına 3 yeniden deneme, yükleme ve okuma sürerken ekran uyanık.
  */
  const engine = useUniversalDocumentUpload(
    { lanes: 1, photoSet: true, fastStart: false, single: true },
    {
      process: async ({ documentId }) => {
        onModeChange("document");
        onDocumentChange(documentId);
        setBusy("Belgen okunuyor, konuları çıkarılıyor…");
        const result = await requestDocumentProcessing({ documentId, post: postDocumentProcess });
        if (!result.ok) {
          toast.error(typeof result.body?.error === "string" ? result.body.error : "Belge bu sefer işlenemedi; yeniden dene.");
          return "stop";
        }
        toast.success("Belgen hazır.");
        router.refresh();
        return true;
      },
    },
  );

  async function upload(files: File[]) {
    setBusy("Yükleniyor…");
    try {
      const result = await engine.run(files);
      if (result.failed.length && !result.stopped) toast.error(result.firstError ?? "Belge yüklenemedi.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="ls-setup-block">
      <div className="ls-seg" role="group" aria-label="Kaynak">
        <button type="button" aria-pressed={mode === "topic"} onClick={() => onModeChange("topic")}>
          Konu yaz
        </button>
        <button type="button" aria-pressed={mode === "document"} onClick={() => onModeChange("document")}>
          Belgemden
        </button>
      </div>
      {mode === "document" ? (
        <div className="ls-setup-doc">
          {documents.length ? (
            <>
              <label className="sr-only" htmlFor={`${idPrefix}-document`}>
                Belge
              </label>
              <select
                id={`${idPrefix}-document`}
                className="ls-select"
                value={documentId ?? ""}
                onChange={(event) => onDocumentChange(event.target.value || null)}
                disabled={Boolean(busy)}
              >
                {pendingNew ? <option value={documentId}>Yeni belge hazırlanıyor…</option> : null}
                {documents.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.fileName}
                  </option>
                ))}
              </select>
            </>
          ) : (
            <p className="ls-setup-note">Henüz hazır bir belgen yok. Ders notunu buradan yükleyebilirsin.</p>
          )}
          <button
            type="button"
            className="ls-upload"
            onClick={() => fileRef.current?.click()}
            disabled={Boolean(busy)}
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <FileUp className="h-4 w-4" aria-hidden />}
            {engine.photoProgress ? photoSetProgressLine(engine.photoProgress) : busy ?? "Yeni belge yükle"}
          </button>
          <input
            ref={fileRef}
            type="file"
            multiple
            accept={DOCUMENT_UPLOAD_ACCEPT}
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(event) => {
              const files = event.target.files ? [...event.target.files] : [];
              event.target.value = "";
              if (files.length) void upload(files);
            }}
          />
        </div>
      ) : null}
    </div>
  );
}

export function StudioChoices<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="ls-setup-block">
      <p className="ls-setup-label">{label}</p>
      <div className="ls-seg" role="group" aria-label={label}>
        {options.map((option) => (
          <button
            key={String(option.value)}
            type="button"
            aria-pressed={option.value === value}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Sesli görüşmenin dökümünden hazırlanan setin notu (4 Aralık 2026, görüşme sonu kısayolu). */
export const CONVERSATION_SOURCE_NOTICE = "Sesli görüşmenin dökümünden hazırlandı.";

/** Belge kaynağının durumu ve kullanılan kapsam, üretimden sonra tek satır. */
export function sourceNotice(source?: { kind?: string; wholeDocument?: boolean; matched?: boolean; fileName?: string | null }): string | null {
  if (source?.kind === "conversation") return CONVERSATION_SOURCE_NOTICE;
  if (!source || source.kind !== "document") return null;
  if (source.matched === false) return "Yazdığın konuyu belgede bulamadım; belgenin tamamından hazırladım.";
  if (source.wholeDocument) return "Belgenin tamamından hazırlandı.";
  return null;
}

/** Stüdyo sohbet kaynağıyla açıldığında (`?sohbet=`) kaynak seçicinin yerinde duran satır. */
export type StudioConversationSource = { id: string; topic: string };

export function StudioConversationLine({ conversation, resetHref }: { conversation: StudioConversationSource; resetHref: string }) {
  return (
    <div className="ls-conversation-source" data-conversation-source="">
      <p className="ls-source-notice">
        Kaynak: <strong>Sesli görüşme</strong> · {conversation.topic}
      </p>
      <Link className="ls-conversation-reset" href={resetHref}>
        Konu ya da belge seç
      </Link>
    </div>
  );
}

/**
 * `?baslat=1` ile açılan stüdyonun tek seferlik kendiliğinden başlatması (4 Aralık 2026): adresten `baslat` hemen
 * silinir ki sayfa yenilenince ikinci kez kredi harcanmasın.
 */
export function consumeAutoStartParam(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.get("baslat") !== "1") return false;
    url.searchParams.delete("baslat");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    return true;
  } catch {
    return false;
  }
}

/**
 * `?baslat=1` ile açılan stüdyo üretimi bir kez kendiliğinden başlatır (4 Aralık 2026 sesli görüşme kısayolu; 10 Aralık
 * 2026'dan beri "Ne hakkında olsun?" akışının son düğmesi de, konu ve belgeyle). Parametre hemen silinir (yenilemede
 * ikinci kredi yok). Kaynak hazır değilse (belge listede yok) ya da konu boşsa başlamaz; öğrenci sayfayı görür.
 * Aynı uç ve aynı kredi yolu: düğmeye basmakla aynı `start`.
 */
export function useStudioAutoStart(enabled: boolean, topic: string, ready: boolean, start: (topic: string) => void): void {
  const done = useRef(false);
  useEffect(() => {
    if (!enabled || done.current) return;
    done.current = true;
    if (!consumeAutoStartParam()) return;
    const text = topic.trim();
    if (!ready || text.length < 3) return;
    start(text);
    // Yalnız açılışta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

/** Konu modunda "belgenin tamamı" bir konu değildir: belge yoksa kendiliğinden başlatma yok. */
export function autoStartReady(input: { conversation: boolean; sourceMode: StudioSourceMode; hasDocument: boolean; topic: string }): boolean {
  if (input.conversation) return true;
  if (input.sourceMode === "document") return input.hasDocument;
  return input.topic.trim() !== WHOLE_DOCUMENT_TOPIC;
}

export function StudioSetup({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("ls-setup", className)}>{children}</div>;
}
