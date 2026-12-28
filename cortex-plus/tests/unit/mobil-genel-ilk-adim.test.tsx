// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MobileFirstScreen } from "@/components/mobile/mobile-first-screen";
import { FirstStepLauncher } from "@/components/parity/first-step-launcher";
import { GENERAL_LEARNING_GOAL } from "@/lib/parity/signup";
import { HOME_SEND_EVENT, type HomeSendDetail } from "@/lib/ui/home-events";
import { firstStepPlan } from "@/lib/student/first-step";
import { EMPTY_ANSWERS, FIRST_RUN_ANSWERS_KEY } from "@/lib/platform/first-run";
import { onboardingSteps } from "@/lib/platform/native-onboarding";
import { syncFirstRunAfterLogin } from "@/lib/platform/first-run-sync";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/platform/native", () => ({ isNativeApp: () => true }));
vi.mock("@/lib/teacher/character-client", () => ({ saveTeacherCharacter: vi.fn() }));
vi.mock("@/lib/platform/native-reminders", () => ({ REMINDERS_CHANGED_EVENT: "test" }));

const plan = firstStepPlan({ goalText: GENERAL_LEARNING_GOAL, gradeLevel: null });
const handoffs: string[] = [];
function onSend(event: Event) {
  handoffs.push((event as CustomEvent<HomeSendDetail>).detail.kind);
  event.preventDefault();
}
afterEach(() => {
  window.removeEventListener(HOME_SEND_EVENT, onSend);
  handoffs.length = 0;
  cleanup();
  sessionStorage.clear();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("sınavsız öğrencinin ilk dersi", () => {
  it("başka telefonda da sınıfı yeniden sormaz, bildirim reddi dersi engellemez", () => {
    const facts = {
      hasStart: false, done: false, hasFirstRunAnswers: false,
      profile: { gradeLevel: null, learningGoal: GENERAL_LEARNING_GOAL, hasPrep: false },
    };
    expect(onboardingSteps({ ...facts, permission: "denied" })).toEqual([]);
    expect(onboardingSteps({ ...facts, permission: "prompt" })).toEqual([2]);
    expect(onboardingSteps({ ...facts, profile: { ...facts.profile, learningGoal: null }, permission: "granted" })).toEqual([0, 1]);
    expect(plan.general).toBe(true);
    expect(plan.chips).toEqual([]);
    expect(firstStepPlan({ goalText: GENERAL_LEARNING_GOAL, gradeLevel: "Mezun" }).general).toBeFalsy();
    expect(firstStepPlan({ goalText: "YKS hazırlık" }).curriculumHref).toContain("sinav=yks");
  });

  it("öğrenci seçmediği için hatırlatma saati veya karakter yazılmaz", async () => {
    const post = vi.fn();
    vi.stubGlobal("fetch", post);
    localStorage.setItem(FIRST_RUN_ANSWERS_KEY, JSON.stringify({ ...EMPTY_ANSWERS, name: "Ela", goal: "genel" }));
    await syncFirstRunAfterLogin();
    expect(post).not.toHaveBeenCalled();
  });

  it.each([true, false])("eski sınavı göstermeden yazı, PDF ve kamerayı öğretmene iletir (ekler %s)", (extras) => {
    localStorage.setItem(FIRST_RUN_ANSWERS_KEY, JSON.stringify({
      ...EMPTY_ANSWERS, name: "Ece", goal: "yks", detail: "tyt", examDate: "hafta",
    }));
    window.addEventListener(HOME_SEND_EVENT, onSend);
    const { container } = render(
      <MobileFirstScreen general={plan.general} levelLabel={plan.targetLabel}
        curriculumHref={plan.curriculumHref} giftGranted extras={extras} />,
    );
    expect(container.textContent).not.toMatch(/Lise|TYT|YKS|sınavın|Hazır müfredat|bu hafta/i);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(container.querySelector("a, button")).toBe(screen.getByRole("link", { name: /Konunu yaz/ }));
    fireEvent.click(screen.getByRole("link", { name: /Konunu yaz/ }));
    fireEvent.click(screen.getByRole("button", { name: "Not seç" }));
    fireEvent.click(screen.getByRole("button", { name: "Fotoğraf çek" }));
    expect(handoffs).toEqual(["yaz", "dosya", "kamera"]);
    expect(push).not.toHaveBeenCalled();
  });

  it("YDS hesabına önceki öğrencinin DUS dersleri taşınmaz", () => {
    localStorage.setItem(FIRST_RUN_ANSWERS_KEY, JSON.stringify({
      ...EMPTY_ANSWERS, name: "Ece", goal: "akad", detail: "dus", subjects: ["Klinik Bilimler"],
    }));
    const goal = "YDS hazırlık";
    const exam = firstStepPlan({ goalText: goal });
    const { container } = render(<MobileFirstScreen learningGoal={goal} suggestions={exam.chips.map(chip => chip.label)}
      levelLabel={exam.targetLabel} curriculumHref={exam.curriculumHref} giftGranted extras />);
    expect(container.textContent).not.toMatch(/DUS|Klinik Bilimler|Genel Yetenek/);
    expect(screen.getByRole("button", { name: "İngilizce" })).toBeTruthy();
  });

  it("sohbet bağlı değilse mevcut öğretmen adresini kullanır", () => {
    render(<MobileFirstScreen general levelLabel={plan.targetLabel} curriculumHref={plan.curriculumHref} giftGranted />);
    expect(screen.getByRole("link", { name: /Konunu yaz/ }).getAttribute("href")).toBe("/ogretmen?gonder=yaz");
    fireEvent.click(screen.getByRole("button", { name: "Not seç" }));
    expect(push).toHaveBeenCalledWith("/ogretmen?gonder=dosya");
  });

  it("webde de doğrudan öğretmene döner", () => {
    window.addEventListener(HOME_SEND_EVENT, onSend);
    const { container } = render(<FirstStepLauncher firstName="Ada" gradeLevel={null} goalText={GENERAL_LEARNING_GOAL} />);
    expect(container.textContent).not.toMatch(/Lise|YKS|Müfredattan başla/i);
    expect(container.querySelector("a")).toBe(screen.getByRole("link", { name: /Öğretmene sor/ }));
    fireEvent.click(screen.getByRole("link", { name: /Öğretmene sor/ }));
    fireEvent.click(screen.getByRole("link", { name: /Notunu paylaş/ }));
    expect(handoffs).toEqual(["yaz", "dosya"]);
  });
});

it.each([
  [["Not.PDF"], "/deneme-sinavlari/olustur?mod=secim"],
  [["Not.pdf","Ek.pdf"], "/deneme-sinavlari/olustur"],
  [["Sayfa.png"], "/deneme-sinavlari/olustur"],
] as const)("K051 · Not seç ile yalnız tek PDF için çalışma seçimi açılır %j", async (names,href)=>{
  const { container }=render(<MobileFirstScreen levelLabel="11. sınıf" curriculumHref="/deneme-sinavlari/mufredat" giftGranted />);
  const files=names.map(name=>new File(["fixture"],name,{type:name.endsWith(".png")?"image/png":"application/pdf"}));
  fireEvent.change(container.querySelector('input[type="file"][multiple]')!,{target:{files}});
  await waitFor(()=>expect(push).toHaveBeenCalledWith(href));
  expect(push).toHaveBeenCalledTimes(1);
});
