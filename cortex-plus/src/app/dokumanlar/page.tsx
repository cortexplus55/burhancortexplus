import { studioScreen } from "@/lib/studio-screen";
import { FileText, ListTree, MessageCircle, Plus } from "lucide-react";
import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import { DocumentRetryButton } from "@/components/documents/document-retry-button";
import { DocumentCompare } from "@/components/documents/document-compare";
import { DocumentTrash, type TrashEntry } from "@/components/documents/document-trash";
import { DocumentDeleteButton } from "@/components/documents/document-delete-button";
import { DocumentStatusPoller } from "@/components/documents/document-status-poller";
import { DocumentsBrowser, type DocumentBrowserItem } from "@/components/documents/documents-browser";
import { EmptyState } from "@/components/ui-kit/empty-state";
import { requireUser } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { pageCountLabel } from "@/lib/documents/page-count-label";
import { cn } from "@/lib/utils";
import {
  isFeatureEnabled,
  PDF_LEARNING_V2_FLAG,
} from "@/lib/admin/feature-flags";
import { createServiceClient } from "@/lib/supabase/server";
import {
  processErrorLabel,
  topicMapErrorLabel,
} from "@/lib/documents/error-labels";
import { DOCUMENT_EMPTY_DESCRIPTION } from "@/lib/documents/upload-labels";
import { isProcessingStuck } from "@/lib/documents/processing-stale";
import { coverageBadgeText, processedCoverage } from "@/lib/documents/page-coverage";
import { missingColumn } from "@/lib/learning/missing-column";
import { documentKind, documentStatusBucket } from "@/lib/documents/document-filter";

export const metadata = { title: "Belgelerim" };

type DocumentListRow = {
  id: string;
  file_name: string;
  status: string;
  size_bytes: number | null;
  created_at: string;
  updated_at: string | null;
  error_message: string | null;
  topic_map_status: string | null;
  topic_map_error: string | null;
  page_count: number | null;
  source_page_count: number | null;
  scan_pages_skipped: number | null;
  page_range_start?: number | null;
};

const statusLabels: Record<string, string> = {
  pending: "Bekliyor",
  processing: "İşleniyor",
  completed: "Hazır",
  failed: "Başarısız",
};

const processingHints: Record<string, string> = {
  pending: "Dosya yükleniyor; yarıda kaldıysa yeniden yükle",
  processing: "Belgen okunuyor",
  completed: "Belgen hazır",
  failed: "İşlem başarısız",
};

const topicMapLabels: Record<string, string> = {
  none: "Harita yok",
  pending: "Harita çıkarılıyor",
  ready: "Harita hazır",
  reviewed: "Harita gözden geçirildi",
  failed: "Harita hazır değil",
};

function mapReady(status: string | null | undefined) {
  return status === "ready" || status === "reviewed";
}

export default async function DokumanlarPage() {
  const { supabase, user } = await requireUser();
  const service = createServiceClient();
  const pdfLearningV2 = await isFeatureEnabled(service, PDF_LEARNING_V2_FLAG);

  const listDocuments = (columns: string) =>
    supabase
      .from("documents")
      .select(columns)
      .eq("user_id", user.id)
      .is("deleted_at", null)
      // Hızlı başlatmanın gizli baş kopyası listelenmez (document-head.ts).
      .is("part_of", null)
      // Geri yükleme updated_at alanını yeniler. Eski bir dosya da ilk 30'a geri gelsin.
      .order("updated_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(30)
      .returns<DocumentListRow[]>();
  const baseColumns =
    "id, file_name, status, size_bytes, created_at, updated_at, error_message, topic_map_status, topic_map_error, page_count, source_page_count, scan_pages_skipped";
  // Faz 2 (madde 5): seçilen aralığın başı kapsam rozeti için okunur; sütun göçten önce yoksa eski okuma.
  const [firstList, trash] = await Promise.all([
    listDocuments(`${baseColumns}, page_range_start`),
    service.from("document_trash")
      .select("document_id,file_name,ticket,expires_at,prep_ids")
      .eq("user_id", user.id)
      .gt("expires_at", new Date().toISOString())
      .order("expires_at")
      .returns<TrashEntry[]>(),
  ]);
  let documents = firstList.data;
  if (firstList.error && missingColumn(firstList.error)) {
    documents = (await listDocuments(baseColumns)).data;
  }

  // Her belgenin kendi yolu (3 Ekim 2026). Düğme eskiden her basışta yeni
  // hazırlık kuruyordu; aynı belgenin üç ayrı yolu olmuştu.
  const documentIds = (documents ?? []).map((d) => d.id);
  const { data: prepRows } = documentIds.length
    ? await service
        .from("exam_preps")
        .select("id, document_id, created_at")
        .eq("user_id", user.id)
        .in("document_id", documentIds)
        .order("created_at", { ascending: false })
    : { data: [] };
  const prepByDocument = new Map<string, string>();
  for (const row of prepRows ?? []) {
    const documentId = row.document_id as string | null;
    if (documentId && !prepByDocument.has(documentId)) prepByDocument.set(documentId, row.id as string);
  }

  const activeDocumentIds = (documents ?? []).filter(
    (d) =>
      (d.status === "processing" && d.topic_map_status !== "failed") ||
      (pdfLearningV2 && d.status === "completed" && d.topic_map_status === "pending"),
  ).map((d) => d.id);

  const brandDocumentId = documents?.find(
    (document) =>
      document.status === "completed" && (!pdfLearningV2 || mapReady(document.topic_map_status)),
  )?.id;

  return (
    <AppShell
      title="Belgelerim"
      lead="Her belge kendi sınav yoluna bağlı. Yeni belgeyi sınav hazırlığı kurarken yükle."
      actions={
        <Link href="/deneme-sinavlari/olustur" className="cx-page-btn cx-glass">
          <Plus className="h-4 w-4" aria-hidden />
          Yeni sınav hazırlığı
        </Link>
      }
    >
      <DocumentStatusPoller documentIds={activeDocumentIds} />
      {/* 3 Ekim 2026: Belgeler artık "Daha fazla" menüsünde ve sınav sayfalarıyla
          aynı tasarımda. Yeni belge sınav hazırlığı kurulurken o derse
          yüklenir (kıyas ürünü); burada ayrı yükleme formu yok. 13 Kasım 2026: açıklama ve "Yeni sınav
          hazırlığı" sayfa iskeletinin başlığında. */}
      <div {...studioScreen(73)} className="cp-docs">

        {trash.error ? (
          <p className="cp-docs-note" role="status">Çöp kutusuna şu anda ulaşılamıyor.</p>
        ) : <DocumentTrash entries={trash.data ?? []} />}
        <DocumentCompare pdfs={(documents ?? [])
          .filter(item => item.status === "completed" && documentKind(item.file_name) === "pdf")
          .map(item => ({ id: item.id, name: item.file_name, date: formatDate(item.created_at), prepId: prepByDocument.get(item.id) }))} />
        {documents?.length ? (
          /* 20 Kasım 2026 (Faz 3): kartlar burada çizilir; arama ve süzgeç tarayıcıda (`DocumentsBrowser`). */
          <DocumentsBrowser
            items={documents.map((document): DocumentBrowserItem => {
              // Ekranda tek marka düğmesi (13 Kasım 2026): yalnız hazır olan ilk belgenin birincil düğmesi.
              const brandPrimary = document.id === brandDocumentId;
              const ready =
                document.status === "completed" &&
                (!pdfLearningV2 || mapReady(document.topic_map_status));
              const completed = document.status === "completed";
              // Out of map attempts: a calm "Tekrar dene", never an error.
              const mapStopped =
                pdfLearningV2 &&
                (document.status === "processing" || document.status === "completed") &&
                document.topic_map_status === "failed";
              const prepId = prepByDocument.get(document.id);
              const coverage = processedCoverage({
                pageCount: document.page_count,
                sourcePageCount: document.source_page_count,
                rangeStart: document.page_range_start,
              });
              const meta = [
                document.page_count
                  ? pageCountLabel(document.file_name, document.page_count)
                  : `${Math.round((document.size_bytes ?? 0) / 1024)} KB`,
                formatDate(document.created_at),
                mapStopped
                  ? "Belgen kaydedildi"
                  : document.status !== "completed"
                  ? processingHints[document.status] ?? statusLabels[document.status]
                  : null,
                processErrorLabel(document.error_message),
                pdfLearningV2 && document.topic_map_status && document.topic_map_status !== "ready"
                  ? topicMapLabels[document.topic_map_status] ?? document.topic_map_status
                  : null,
                // Only a stopped map carries a hint, and it has its button.
                mapStopped && document.topic_map_error ? topicMapErrorLabel(document.topic_map_error) : null,
              ].filter(Boolean);

              return {
                id: document.id,
                fileName: document.file_name,
                status: documentStatusBucket({ status: document.status, mapStopped }),
                kind: documentKind(document.file_name),
                card: (
                <li key={document.id} className="cp-docs-card">
                  <div className="cp-docs-head">
                    <span className="cp-docs-icon" aria-hidden>
                      <FileText className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="cp-docs-name">{document.file_name}</p>
                      <p className="cp-docs-meta">{meta.join(" · ")}</p>
                      {/* Faz 2 (madde 5): kısmen işlenen belge sessizce geçilmez (hak ya da seçilen aralık). */}
                      {coverage ? (
                        <p className="cp-docs-note" data-coverage-badge>
                          {coverageBadgeText(coverage)}{" "}
                          {document.page_range_start == null ? (
                            <Link href="/pay?returnTo=%2Fdokumanlar">Tamamı için Plus</Link>
                          ) : null}
                        </p>
                      ) : null}
                      {document.scan_pages_skipped ? (
                        <p className="cp-docs-note">
                          {document.scan_pages_skipped} resim sayfası okunmadı; bu ayki taranmış sayfa hakkın doldu.
                        </p>
                      ) : null}
                    </div>
                    <span className={cn("cp-docs-status", `cp-docs-status--${document.status}`)}>
                      {mapStopped ? "Bekliyor" : (statusLabels[document.status] ?? document.status)}
                    </span>
                  </div>

                  <div className="cp-docs-actions">
                    {ready ? (
                      <Link
                        href={prepId ? `/deneme-sinavlari/${prepId}` : `/deneme-sinavlari/olustur?documentId=${document.id}`}
                        className={cn("cp-docs-primary", !brandPrimary && "is-weak")}
                      >
                        {prepId ? "Yoluna devam et" : "Sınav hazırlığı kur"}
                      </Link>
                    ) : null}
                    {completed ? (
                      <>
                        <Link href={`/ogretmen?belge=${document.id}`} className="cp-docs-link">
                          <MessageCircle className="h-4 w-4" aria-hidden />
                          Belgeye soru sor
                        </Link>
                        <Link href={`/dokumanlar/${document.id}`} className="cp-docs-link">
                          <ListTree className="h-4 w-4" aria-hidden />
                          {ready ? "Belge detayı" : "Konu haritasını aç"}
                        </Link>
                      </>
                    ) : null}
                    <span className="cp-docs-tools">
                      {document.status === "failed" ||
                      mapStopped ||
                      (document.status === "processing" &&
                        isProcessingStuck(document.status, document.updated_at)) ? (
                        <DocumentRetryButton documentId={document.id} />
                      ) : null}
                      <DocumentDeleteButton documentId={document.id} />
                    </span>
                  </div>
                </li>
                ),
              };
            })}
          />
        ) : (
          <EmptyState
            variant="parity"
            icon={FileText}
            illustration="bos-belge"
            title="Henüz bir belgen yok."
            description={DOCUMENT_EMPTY_DESCRIPTION}
            actionHref="/deneme-sinavlari/olustur"
            actionLabel="Sınav hazırlığı kur"
          />
        )}
      </div>
    </AppShell>
  );
}
