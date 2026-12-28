"use client";

import { StudyPrint } from "@/components/learning/study-print";
import { useExamDevice } from "./exam-device";
import { studioScreen } from "@/lib/studio-screen";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, ImagePlus, Loader2, Printer, Smartphone, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { formatDayLong } from "@/lib/format";
import { PAPER_LETTERS, PAPER_MAX_PHOTOS, isChoiceQuestion, paperQuestions, type PaperQuestion } from "@/lib/learning/paper-exam";
import { encodeImage } from "@/lib/upload/compress-image";
import { markProgressStale } from "@/lib/learning/progress-freshness";
import "@/styles/paper-exam.css";
import { useDismiss } from "@/lib/ui/use-dismiss";

type Stage = "sheet" | "solve" | "upload" | "reading";

/**
 * Kâğıdın fotoğraf bütçesi: 10 fotoğraf tek gövdede gider (4,5 MB sınırı), fotoğraf başına en çok ~850 bin karakter.
 * Küçültme tek kaynaktan (`@/lib/upload/compress-image`: döndürme düzeltilir, beyaz zemin, JPEG); yalnız basamaklar
 * bu yüzeyin.
 */
const PAPER_PHOTO_STEPS = [
  { maxSide: 1600, quality: 0.72 },
  { maxSide: 1280, quality: 0.6 },
  { maxSide: 1024, quality: 0.5 },
] as const;
const PAPER_PHOTO_MAX_CHARS = 850_000;

function dataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("read"));
    reader.readAsDataURL(blob);
  });
}

async function compressPhoto(file: File): Promise<string> {
  let url = "";
  for (const step of PAPER_PHOTO_STEPS) {
    const encoded = await encodeImage(file, step);
    if (!encoded) throw new Error("Fotoğraf çözülemedi.");
    url = await dataUrl(encoded.blob);
    if (url.length <= PAPER_PHOTO_MAX_CHARS) break;
  }
  return url;
}

function clock(sec: number): string {
  const s = Math.max(0, sec);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * Kâğıtta çöz (17 Ekim 2026, kıyas ürünündeki gibi). Çalışma kâğıdı → yazdır → Başla →
 * halka sayaç → "Bitir ve çözümlerini yükle" → fotoğraflar → okuma + not.
 */
export function PaperExamRunner({
  examId,
  prepId,
  title,
  questions: source,
  excludedCount = 0,
  startAtUpload = false,
}: {
  examId: string;
  prepId: string;
  title: string;
  questions: PaperQuestion[];
  excludedCount?: number;
  /** Telefonda QR'dan açıldıysa doğrudan yükleme adımı. */
  startAtUpload?: boolean;
}) {
  const router = useRouter();
  const device = useExamDevice();
  const finishAt = useRef<number | null>(null);
  const posting = useRef(false);
  const questions = paperQuestions(source);
  const excluded = excludedCount + source.length - questions.length;
  const [stage, setStage] = useState<Stage>(startAtUpload ? "upload" : "sheet");
  const [printed, setPrinted] = useState(false);
  const [excerpt, setExcerpt] = useState(false);
  const [timeLeft, setTimeLeft] = useState<number | null>(null);
  const [totalTime, setTotalTime] = useState<number | null>(null);
  const [untimed, setUntimed] = useState(false);
  const [photos, setPhotos] = useState<{ id: string; url: string }[]>([]);
  const [adding, setAdding] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  useDismiss(Boolean(qr), () => setQr(null));
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const cameraInput = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (excerpt) return;
    const done = () => setPrinted(true);
    window.addEventListener("afterprint", done);
    return () => window.removeEventListener("afterprint", done);
  }, [excerpt]);

  function print() {
    window.print();
    // Bazı tarayıcılar afterprint göndermiyor; yazdırma penceresi kapanınca Başla açılsın.
    window.setTimeout(() => setPrinted(true), 1500);
  }

  async function begin(challenge?: string) {
    try {
      const payload = await device.open(examId, prepId, challenge);
      if (!payload) return;
      if (payload.frozen || stage === "upload" || stage === "reading") {
        setStage("upload");
        await submit(Boolean(payload.frozen));
        return;
      }
      setUntimed(payload.untimed === true);
      const left = typeof payload.timeLeftSec === "number" ? payload.timeLeftSec : null;
      finishAt.current = left == null ? null : Date.now() + left * 1000;
      setTimeLeft(left);
      setTotalTime(left);
      setStage("solve");
    } catch {
      toast.error("Deneme başlatılamadı. Yeniden dene.");
    }
  }

  useEffect(() => {
    if (stage !== "solve" || timeLeft == null || untimed) return;
    if (timeLeft <= 0) {
      toast.message("Süre doldu. Çözümlerini yükle.");
      setStage("upload");
      return;
    }
    const sync = () => {
      if (finishAt.current !== null) setTimeLeft(Math.max(0, Math.ceil((finishAt.current - Date.now()) / 1000)));
    };
    const id = window.setTimeout(sync, 1000);
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [stage, timeLeft, untimed]);

  const addFiles = useCallback(async (files: FileList | File[]) => {
    const list = [...files].filter((file) => file.type.startsWith("image/"));
    if (!list.length) return;
    setAdding(true);
    try {
      const room = PAPER_MAX_PHOTOS - photos.length;
      if (list.length > room) toast.message(`En fazla ${PAPER_MAX_PHOTOS} fotoğraf; ilk ${Math.max(room, 0)} tanesi eklendi.`);
      const next: { id: string; url: string }[] = [];
      for (const file of list.slice(0, Math.max(room, 0))) {
        next.push({ id: crypto.randomUUID(), url: await compressPhoto(file) });
      }
      setPhotos((prev) => [...prev, ...next].slice(0, PAPER_MAX_PHOTOS));
    } catch {
      toast.error("Fotoğraf eklenemedi.");
    } finally {
      setAdding(false);
    }
  }, [photos.length]);

  async function phone() {
    try {
      const QRCode = (await import("qrcode")).default;
      const url = `${window.location.origin}/deneme-sinavlari/${prepId}/deneme/${examId}?kagit=1&yukle=1`;
      setQr(await QRCode.toDataURL(url, { margin: 1, width: 220 }));
    } catch {
      toast.error("Kod oluşturulamadı.");
    }
  }

  async function submit(frozen = false) {
    if (posting.current) return;
    const credentials = device.next(examId);
    if (!credentials) return void await begin();
    posting.current = true;
    setStage("reading");
    try {
      if (!frozen) {
        const read = await fetch("/api/learning/exam/paper-read", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ examId, ...credentials, questionIds: questions.map((q) => q.id), photos: photos.map((item) => item.url) }),
        });
        const body = (await read.json().catch(() => ({}))) as { answers?: Record<string, string | string[]>; unread?: number[] };
        if (read.status === 409 && device.interrupt(body, examId, prepId)) {
          setStage("upload");
          return;
        }
        if (read.status === 409 || read.status === 422) {
          toast.error("Soru listesi değişti. Sayfayı yenileyip güncel çalışma kâğıdını kullan.");
          setStage("sheet");
          return;
        }
        if (!read.ok || !body.answers) throw new Error("read");
        if (body.unread?.length) {
          toast.message(`${body.unread.length} sorunun cevabı okunamadı; boş sayıldı (${body.unread.slice(0, 6).join(", ")}).`);
        }
      }
      const graded = await fetch("/api/learning/exam/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ examId, ...device.next(examId), answers: {} }),
      });
      if (!graded.ok) {
        const failure = await graded.json().catch(() => ({}));
        if (!device.interrupt(failure, examId, prepId)) device.interrupt({ code: "restart" }, examId, prepId);
        return;
      }
      markProgressStale(prepId);
      router.push(`/deneme-sinavlari/${prepId}/sonuc?examId=${examId}`);
    } catch {
      toast.error("Fotoğraflar okunamadı. Daha net, tam sayfa fotoğraflarla yeniden dene.");
      setStage("upload");
    } finally {
      posting.current = false;
    }
  }

  if (device.prompt) return device.panel(prepId, begin);
  if (!questions.length) return <p role="status">Bu denemede geçerli soru kalmadı.</p>;
  const notice = excluded > 0 ? (
    <p className="cp-paper-hint" role="status">
      {excluded} soru çıkarıldı. Yalnızca {questions.length} soruluk güncel kâğıdı kullan.
    </p>
  ) : null;
  const ring = totalTime && timeLeft != null ? Math.max(0, Math.min(1, timeLeft / totalTime)) : 1;

  return (
    <div {...studioScreen(stage === "sheet" ? 65 : stage === "solve" ? 66 : 67)} className="cp-paper">
      {!excerpt && <Worksheet title={title} questions={questions} />}

      {stage === "sheet" ? (
        <section className="cp-paper-step" aria-labelledby="paper-ready-title">
          <h1 id="paper-ready-title">Çalışma kâğıdın hazır</h1>
          {notice}
          <StudyPrint title={title + " · Seçili sorular"} onToggle={setExcerpt}
            items={questions.map((question,index) => ({
              id: question.id, title: "Soru " + (index+1),
              text: [question.text, ...(isChoiceQuestion(question)
                ? question.options.map((choice,i) => PAPER_LETTERS[i] + ". " + choice)
                : ["_________________________", "_________________________"])].join("\n"),
            }))} />
          {excerpt ? <p className="cp-paper-hint">Bu çıktı yalnızca tekrar içindir. Süreli çözüm için önizlemeyi kapatıp tüm kâğıdı yazdır.</p> : <>
          <article className="cp-paper-preview" aria-label="Çalışma kâğıdı önizlemesi">
            <p className="cp-paper-preview-kicker">Çalışma kâğıdı · {questions.length} soru</p>
            <h2>{title}</h2>
            <ol>
              {questions.slice(0, 3).map((question) => (
                <li key={question.id}>{question.text.slice(0, 90)}</li>
              ))}
            </ol>
            {questions.length > 3 ? <p className="cp-paper-preview-more">+ {questions.length - 3} soru daha</p> : null}
          </article>
          <button type="button" className="cp-paper-secondary" onClick={print}>
            <Printer className="h-4 w-4" aria-hidden />
            Yazdır
          </button>
          {printed ? null : <p className="cp-paper-hint">Önce çalışma kâğıdını yazdır.</p>}
          <button type="button" className="cp-paper-primary" disabled={!printed} onClick={() => void begin()}>
            Başla
          </button>
          </>}
        </section>
      ) : null}

      {stage === "solve" ? (
        <section className="cp-paper-step" aria-labelledby="paper-solve-title">
          <p className="exam-paper-subject">{title} · {questions.length} soru</p>
          <h1 id="paper-solve-title" className="cp-paper-quiet">{untimed || timeLeft == null ? "Kâğıt üzerinde çözüm" : "Kalan süre"}</h1>
          <p className="cp-paper-lead">Bitirdiğinde çözümlerini değerlendirme için gönder.</p>
          <div className="cp-paper-ring" role="timer" aria-live="off">
            <svg viewBox="0 0 120 120" aria-hidden>
              <circle cx="60" cy="60" r="52" className="cp-paper-ring-track" />
              <circle
                cx="60"
                cy="60"
                r="52"
                className="cp-paper-ring-fill"
                strokeDasharray={2 * Math.PI * 52}
                strokeDashoffset={(1 - ring) * 2 * Math.PI * 52}
              />
            </svg>
            <span>
              <strong>{untimed || timeLeft == null ? "Süresiz" : clock(timeLeft)}</strong>
              {untimed || timeLeft == null ? null : <small>kaldı</small>}
            </span>
          </div>
          {totalTime != null && timeLeft != null && !untimed ? (
            <div className="exam-paper-elapsed">
              <span>Bu oturumda geçen</span>
              <span>{clock(totalTime - timeLeft)} / {clock(totalTime)}</span>
            </div>
          ) : null}
          <button type="button" className="cp-paper-primary" onClick={() => setStage("upload")}>
            Bitir ve çözümlerini yükle
          </button>
        </section>
      ) : null}

      {stage === "upload" || stage === "reading" ? (
        <section className="cp-paper-step" aria-labelledby="paper-upload-title">
          <h1 id="paper-upload-title">{photos.length ? "Çözümünü kontrol et" : "Çözdüğün çalışma kâğıdını yükle"}</h1>
          {notice}
          <p className="cp-paper-lead">
            {photos.length ? "Fotoğraflarda sayfanın tamamı görünsün." : "Çözdüğün kâğıdın her sayfasının fotoğrafını çek. El yazını okuyup çözümlerini değerlendirir ve not veririz."}
          </p>
          <div
            className={`cp-paper-drop${dragging ? " is-over" : ""}`}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              void addFiles(event.dataTransfer.files);
            }}
          >
            <ImagePlus className="h-6 w-6" aria-hidden />
            <p>Fotoğrafları buraya bırak</p>
            <span>Sayfa başına bir fotoğraf, en fazla {PAPER_MAX_PHOTOS}.</span>
            <div className="cp-paper-drop-actions">
              <button type="button" className="cp-paper-secondary" disabled={adding || stage === "reading"} onClick={() => fileInput.current?.click()}>
                Dosya seç
              </button>
              <button type="button" className="cp-paper-secondary" disabled={adding || stage === "reading"} onClick={() => cameraInput.current?.click()}>
                <Camera className="h-4 w-4" aria-hidden />
                Fotoğraf çek
              </button>
              <button type="button" className="cp-paper-secondary" onClick={() => void phone()}>
                <Smartphone className="h-4 w-4" aria-hidden />
                Telefonundan yükle
              </button>
            </div>
            <input
              ref={fileInput}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              hidden
              onChange={(event) => {
                if (event.target.files) void addFiles(event.target.files);
                event.target.value = "";
              }}
            />
            <input
              ref={cameraInput}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              capture="environment"
              hidden
              onChange={(event) => {
                if (event.target.files) void addFiles(event.target.files);
                event.target.value = "";
              }}
            />
          </div>
          {photos.length ? (
            <progress className="exam-level-meter" max={PAPER_MAX_PHOTOS} value={photos.length}
              aria-label={`Yükleme kapasitesi, ${PAPER_MAX_PHOTOS} fotoğraftan ${photos.length} eklendi`} />
          ) : null}
          {photos.length ? (
            <ul className="cp-paper-photos" aria-label="Eklenen fotoğraflar">
              {photos.map((item, index) => (
                <li key={item.id}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- yerel veri adresi */}
                  <img src={item.url} alt={`${index + 1}. sayfa`} />
                  <button
                    type="button"
                    aria-label={`${index + 1}. sayfayı kaldır`}
                    disabled={stage === "reading"}
                    onClick={() => setPhotos((prev) => prev.filter((photo) => photo.id !== item.id))}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {photos.length ? (
            <label className="exam-paper-count">
              Eklenen sayfa <span>{photos.length} / {PAPER_MAX_PHOTOS}</span>
              <progress value={photos.length} max={PAPER_MAX_PHOTOS} />
            </label>
          ) : null}
          {adding ? <p className="cp-paper-hint">Fotoğraflar hazırlanıyor…</p> : null}
          <button
            type="button"
            className="cp-paper-primary"
            disabled={!photos.length || adding || stage === "reading"}
            onClick={() => void submit()}
          >
            {stage === "reading" ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                Çözümlerin okunuyor…
              </>
            ) : photos.length ? (
              "Değerlendir"
            ) : (
              "En az bir fotoğraf ekle"
            )}
          </button>
        </section>
      ) : null}

      {qr ? (
        <div className="cp-paper-qr-back" role="dialog" aria-modal="true" aria-labelledby="paper-qr-title" onClick={() => setQr(null)}>
          <div className="cp-paper-qr" onClick={(event) => event.stopPropagation()}>
            <button type="button" className="cp-paper-qr-close" aria-label="Kapat" onClick={() => setQr(null)}>
              <X className="h-4 w-4" aria-hidden />
            </button>
            <h2 id="paper-qr-title">Telefonundan yükle</h2>
            <p>Kodu telefonunla tara; aynı hesapla açılan sayfada fotoğrafları çekip gönder.</p>
            {/* eslint-disable-next-line @next/next/no-img-element -- QR veri adresi */}
            <img src={qr} alt="Telefonda açılacak yükleme bağlantısının kodu" width={220} height={220} />
          </div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Yalnız baskıda görünen çalışma kâğıdı (kıyas ürününün kâğıdı: başlık, tarih · soru sayısı,
 * Ad soyad / Tarih / Puan, yönerge, numaralı sorular; şıklı soruda kutucuk, yazılı
 * cevapta satır).
 */
function Worksheet({ title, questions }: { title: string; questions: PaperQuestion[] }) {
  return (
    <div className="cp-paper-sheet" aria-hidden>
      <header>
        <p className="cp-paper-sheet-brand">cortex</p>
        <h1>{title}</h1>
        <p>
          {formatDayLong(new Date().toISOString().slice(0, 10))} · {questions.length} soru
        </p>
        <div className="cp-paper-sheet-fields">
          <span>Ad soyad:</span>
          <span>Tarih:</span>
          <span>Puan:</span>
        </div>
      </header>
      <p className="cp-paper-sheet-rule">
        Tüm soruları cevapla. Her çoktan seçmeli soruda tek kutucuğu işaretle. Yer kalmazsa kendi
        kâğıdında devam et ve cevabının yanına soru numarasını yaz.
      </p>
      <ol>
        {questions.map((question) => (
          <li key={question.id}>
            <p className="cp-paper-sheet-q">{question.text}</p>
            {isChoiceQuestion(question) ? (
              <ul className="cp-paper-sheet-options">
                {question.options.map((option, index) => (
                  <li key={`${question.id}-${index}`}>
                    <span className="cp-paper-sheet-box" />
                    <strong>{PAPER_LETTERS[index]}.</strong> {option}
                  </li>
                ))}
              </ul>
            ) : (
              <div className={question.question_type === "open" ? "cp-paper-sheet-lines is-long" : "cp-paper-sheet-lines"} />
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
