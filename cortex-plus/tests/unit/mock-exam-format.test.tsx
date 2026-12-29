// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MockExamSetup } from "@/components/parity/mock-exam-setup";
import { buildBlueprint } from "@/lib/learning/mock-exam/allocate";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), message: vi.fn() } }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});


const topics = [
  { id: "t1", label: "Kümeler", officialCount: 7 },
  { id: "t2", label: "Olasılık", officialCount: 3 },
];

it.each([false, true])("K022 · resmî dağılım ve süre özel sınavdan ayrılır (özel=%s)", async custom => {
  const bodies: Record<string, unknown>[] = [];
  vi.stubGlobal("fetch", vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === "POST") bodies.push(JSON.parse(String(init.body)));
    return new Response(JSON.stringify({ examId: "e1" }), { status: 200 });
  }));
  render(<MockExamSetup prepId="p1" topics={topics} formatSummary="10 soru · 30 dk"
    realMinutes={30} realQuestionCount={10} isAdmin={false} />);
  fireEvent.click(screen.getByRole("button", { name: "Ayarlarını incele" }));
  expect(screen.getByText("Kümeler · 7 soru")).toBeTruthy();
  expect(screen.getByText("Olasılık · 3 soru")).toBeTruthy();
  if (custom) {
    fireEvent.click(screen.getByRole("button", { name: /Kendi sınavım/ }));
    fireEvent.click(screen.getByRole("button", { name: "Bir soru artır" }));
    fireEvent.change(screen.getByLabelText("Süre (dakika)"), { target: { value: "50" } });
  }
  fireEvent.click(screen.getByRole("button", { name: /Sınavı başlat/ }));
  await waitFor(() => expect(bodies).toHaveLength(1));
  const body = bodies[0];
  if (custom) {
    expect(body).toMatchObject({ questionCount: 11, durationMinutes: 50 });
    expect(body.preset).toBeUndefined();
  } else {
    expect(body).toMatchObject({ preset: "real", durationMinutes: 30 });
    expect(body.questionCount).toBeUndefined();
    const plan = buildBlueprint({
      topics: topics.map(({ id, label, officialCount }) => ({
        topicId: id, topicLabel: label, officialCount, passageChars: 0, outOfScope: false, weightPercent: null, examHeavy: false,
      })),
      preset: "real", syllabus: null, allowNumeric: false, questionCount: 10,
    });
    expect(plan.allocation.map(row => [row.topicId, row.count])).toEqual([["t1", 7], ["t2", 3]]);
  }
});
