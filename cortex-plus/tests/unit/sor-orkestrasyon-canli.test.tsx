// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";

/*
  Sor ekranı orkestrasyonu, canlı testte bulunan üç kusur (30 Kasım 2026, #759 sonrası):
  1. "Bu Dosyadan Ders Yolu Oluştur" kurulumu dosya ekli açmak yerine yarım kalmış başka bir taslağa dönüyordu.
  2. Çok sorulu fotoğrafta çözüm kartı "fotoğrafı yeniden seç ve numarasını yaz" diyordu; sohbet ise kalan soruları
     teklif kartıyla soruyordu (iki yol birbirini söylüyordu).
  3. Ana ekranda "+" menüsünün "Fotoğraf çek"i hiçbir şey yapmıyordu: kamera girişi yalnız sohbet ekranındaydı.
*/

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/deneme-sinavlari/olustur",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), message: vi.fn() }) }));
vi.mock("@/lib/student/student-shell-context", () => ({
  useStudentShellAccount: () => ({ audience: "plus" }),
  useDocumentLimits: () => ({ isAdmin: false }),
  useIsFounder: () => true,
}));

Element.prototype.scrollIntoView = vi.fn();
Element.prototype.scrollTo = vi.fn() as unknown as typeof Element.prototype.scrollTo;
window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;

const { ExamCreateWizard } = await import("@/components/parity/exam-create-wizard");
const { setExamWizardDraftOwner, writeExamWizardDraft } = await import("@/lib/learning/exam-wizard-draft");
const { SolutionView } = await import("@/components/learning/question-solver");
const { ChatPanel } = await import("@/components/chat/chat-panel");

const OLD = "11111111-1111-4111-8111-111111111111";
const NEW = "22222222-2222-4222-8222-222222222222";

function oldDraft(materialId: string) {
  writeExamWizardDraft({
    v: 1,
    step: "plan",
    subject: "7. Sınıf Matematik",
    examDate: "2026-12-14",
    target: 75,
    language: "tr",
    modality: "auto",
    modalities: [],
    familiarity: "heard",
    equalFocus: true,
    focusTopics: [],
    materials: [{ id: materialId, fileName: "eski.pdf", sizeBytes: null, pageCount: 2 }],
    failedMaterials: [],
    processing: null,
    title: "",
    orderEdited: false,
    updatedAt: new Date().toISOString(),
  });
}

beforeEach(() => {
  localStorage.clear();
  // Taslak hesap başına saklanır: sahip yoksa okunmaz (test boşuna geçmesin).
  setExamWizardDraftOwner("ogrenci-1");
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ documents: [] }), { status: 200 })) as typeof fetch;
});
afterEach(() => {
  cleanup();
});

describe("1. dosyayla açılan kurulum başka taslağa dönmez", () => {
  it("başka dosyanın yarım taslağı varken yeni dosyayla sıfırdan açılır", async () => {
    oldDraft(OLD);
    render(<ExamCreateWizard initialDocumentId={NEW} onUseChat={() => undefined} />);
    await waitFor(() => expect(screen.queryByText(/Kaldığın yerden devam ediyorsun/)).toBeNull());
    expect(screen.queryByText("Çalışma planın hazır!")).toBeNull();
  });

  it("aynı dosyanın taslağı sürdürülür; dosyasız açılışta taslak bugünkü gibi", async () => {
    oldDraft(NEW);
    const first = render(<ExamCreateWizard initialDocumentId={NEW} onUseChat={() => undefined} />);
    expect(await screen.findByText(/Kaldığın yerden devam ediyorsun/)).toBeTruthy();
    first.unmount();
    oldDraft(OLD);
    render(<ExamCreateWizard onUseChat={() => undefined} />);
    expect(await screen.findByText(/Kaldığın yerden devam ediyorsun/)).toBeTruthy();
  });
});

const SOLUTION = {
  readable: true,
  subject: "Matematik",
  question: "1. Bir sayının 3 katının 5 fazlası 26'dır. Bu sayı kaçtır?",
  options: [],
  kind: "open" as const,
  intro: "",
  given: [],
  asked: "sayı",
  steps: [{ title: "Denklem kur", math: "3x + 5 = 26", say: "Sayıya x dersek." }],
  answer: { value: "7", text: "x = 7" },
  optionsWhy: [],
  trap: "",
  tip: "",
  check: "",
  questionNumber: "1",
  otherQuestions: ["2"],
};

describe("2. sohbet kalanları teklif ederken eski cümle yok", () => {
  const phase = { kind: "done" as const, solution: SOLUTION, status: "agreed" as const, ms: 900, verifying: false };

  it("sequenced: 'fotoğrafı yeniden seç' cümlesi çizilmez", () => {
    render(<SolutionView phase={phase as never} sequenced />);
    expect(screen.queryByText(/fotoğrafı yeniden seç/)).toBeNull();
  });

  it("Soru Çöz sayfasında (teklif yok) cümle durur", () => {
    render(<SolutionView phase={phase as never} />);
    expect(screen.getByText(/fotoğrafı yeniden seç/)).toBeTruthy();
  });
});

describe("4. karşılamada yazılan iş isteği 'anlattığın için teşekkürler' almaz", () => {
  it("haplar ve kendini anlatma karşılama cevabıdır", async () => {
    const { welcomeAnswerApplies } = await import("@/lib/teacher/welcome-turn");
    expect(welcomeAnswerApplies("En iyi pratik yaparak öğreniyorum")).toBe(true);
    expect(welcomeAnswerApplies("Bazı konularda zorlanıyorum")).toBe(true);
    expect(welcomeAnswerApplies("Hocam nelere odaklanmamız gerektiğini söyledi")).toBe(true);
    expect(welcomeAnswerApplies("Kısa adımlarla öğreniyorum, grafik sorularında zorlanıyorum")).toBe(true);
  });

  it("araç, ders yolu, defter, sırayla çözüm isteği ve soru karşılama cevabı değildir", async () => {
    const { welcomeAnswerApplies } = await import("@/lib/teacher/welcome-turn");
    expect(welcomeAnswerApplies("Fotosentez için 8 kavram kartı ve doğru yanlış hazırla")).toBe(false);
    expect(welcomeAnswerApplies("Bu konunun özetini çıkar")).toBe(false);
    expect(welcomeAnswerApplies("Bu PDF'i ders yoluna dönüştür")).toBe(false);
    expect(welcomeAnswerApplies("Yanlışlar defterimdeki soruları çalıştır ve ilerlememi göster")).toBe(false);
    expect(welcomeAnswerApplies("Soruları sırayla çöz")).toBe(false);
    expect(welcomeAnswerApplies("Özdeşlik nedir?")).toBe(false);
    expect(welcomeAnswerApplies("   ")).toBe(false);
  });
});

describe("3. ana ekranda da arka kamera girişi var", () => {
  it("öğretmen v3 ana ekranı (mesaj yok): capture=environment girişi çizilir", () => {
    const { container } = render(
      <ChatPanel variant="parity" composerMode="parity" hasDocuments={false} showSubjectPicker={false} teacherV2 />,
    );
    expect(container.querySelector('.cx-v3-capsule')).toBeTruthy();
    expect(container.querySelector('input[type="file"][capture="environment"]')).toBeTruthy();
  });
});
