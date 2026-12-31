// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { GuestLesson } from "@/components/native/first-run/guest-lesson";
import { SampleExample } from "@/components/parity/sample-example";
import { approvePlanTransfer, finishPlanTransfer, planTransfer } from "@/lib/platform/guest-plan-transfer";
import { SAMPLES, type GuestDraft } from "@/lib/platform/guest-lesson";
import { bindPreview, notePreview, takeExample } from "@/lib/platform/sample-continuity";
import { EMPTY_ANSWERS } from "@/lib/platform/first-run";

const draft: GuestDraft = {goal:"yks", detail:"tyt", sample:"math"};
beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  vi.stubGlobal("fetch", vi.fn());
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });

function throughPreview(answer?: string) {
  render(<GuestLesson answers={{...EMPTY_ANSWERS,goal:"yks",detail:"tyt"}} closing={false} resume={null} onSave={approvePlanTransfer} />);
  const click = (name: string) => fireEvent.click(screen.getByRole("button", {name}));
  click("Matematik");
  click("Sessiz başla");
  click("Örneği göster");
  click("Şimdi ben deneyeyim");
  if (answer) click(answer);
  click("Planımı gör");
  click("Ücretsiz planımı oluştur");
  const approved = planTransfer("student")!;
  finishPlanTransfer(approved.id, "student");
  cleanup();
}

it("doğru seçim yeni bir örnek açar, düzey veya puan yazmaz ve yalnız ilk kez görünür", () => {
  throughPreview("24");
  render(<SampleExample owner="student" topic="YÜZDE HESABI" />);
  const opener = screen.getByLabelText("Örnek dersten devam");
  expect(opener.textContent).toContain("120 TL");
  expect(opener.textContent).toContain("90 TL");
  expect(opener.textContent).not.toContain("80 lira");
  expect(opener.textContent).not.toContain("öğrendin");
  expect(takeExample("student","Yüzde hesabı")).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
  expect(localStorage.getItem("cp.guest.plan.1")).toBeNull();
});
it.each(["16", undefined])("yanlış ya da geçilen cevap %s gösterime dönüşmez", answer => {
  throughPreview(answer);
  expect(takeExample("student","Yüzde hesabı")).toBeNull();
});
it("ilk yeni konu veya hesap farklıysa daha sonraki derse sızmaz", () => {
  throughPreview("24");
  expect(takeExample("student","Yüzde hesabı olmayan işlemler")).toBeNull();
  expect(takeExample("student","Yüzde hesabı")).toBeNull();
  throughPreview("24");
  expect(takeExample("another","Yüzde hesabı")).toBeNull();
  expect(takeExample("student","Yüzde hesabı")).toBeNull();
});
it("farklı dersler ve süre aşımı korumalı", () => {
  vi.useFakeTimers();
  for (const sample of Object.keys(SAMPLES) as GuestDraft["sample"][]) {
    const selection = {...draft,sample};
    notePreview(selection,true);
    bindPreview(selection,"owner");
    const lesson = SAMPLES[sample];
    expect(takeExample("owner", lesson.topic, lesson.subject)?.example).toBeTruthy();
  }
  const english: GuestDraft = {...draft,sample:"english"};
  notePreview(english,true);
  bindPreview(english,"owner");
  expect(takeExample("owner","Geçmiş zaman","Türkçe")).toBeNull();
  notePreview(draft,true);
  vi.advanceTimersByTime(30*60*1000);
  bindPreview(draft,"owner");
  expect(takeExample("owner","Yüzde hesabı")).toBeNull();
});
