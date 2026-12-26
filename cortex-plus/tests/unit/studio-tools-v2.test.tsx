// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MaterialFlow } from "@/components/mobile/material-flow";
import { UploadModal } from "@/components/parity/upload-modal";
import {
  FLOW_MAX_TOPICS,
  flowCreateLabel,
  topicsButtonLabel,
  type FlowPrep,
} from "@/lib/mobile/material-flow";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => "/uret/podcast",
}));

const prep: FlowPrep = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Biyoloji · Hücre",
  daysLeft: 6,
  progressPct: 13,
  documentId: null,
  topics: [
    { id: "22222222-2222-4222-8222-222222222222", label: "Mitoz", subtopics: [], status: null },
  ],
};

beforeEach(() => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  push.mockReset();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Stüdyo V2 · materyal akışının seçilen görünümleri", () => {
  it.each([
    ["kartlar", 77, "C"],
    ["test", 78, "B"],
    ["dogru-yanlis", 79, "A"],
    ["sozlu", 80, "C"],
    ["yazili", 81, "C"],
    ["anlat", 82, "C"],
    ["podcast", 83, "A"],
    ["video", 85, "C"],
  ] as const)("%s kaynağında hazırlık henüz seçili değildir", (job, id, design) => {
    const { container } = render(<MaterialFlow job={job} preps={[prep]} />);
    expect(container.querySelector(`[data-cp-screen="${id}"][data-cp-design="${design}"]`)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Biyoloji/ })).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
  });

  it("hazırlık olmayınca ilk podcast ekranı konu girişi sunar", () => {
    const { container } = render(<MaterialFlow job="podcast" preps={[]} />);
    expect(container.querySelector('[data-cp-screen="84"][data-cp-design="C"]')).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Konu/ }));
    expect(screen.getByRole("textbox")).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
  });

  it.each([
    ["podcast", 87, "A"],
    ["video", 88, "C"],
    ["kartlar", 89, "C"],
  ] as const)("%s seçim halkası gerçek sınırı izler, yalnız son onayda stüdyo açılır", (job, id, design) => {
    const { container } = render(<MaterialFlow job={job} preps={[prep]} />);
    fireEvent.click(screen.getByRole("button", { name: /Biyoloji/ }));
    expect(container.querySelector('[data-cp-screen="86"][data-cp-design="A"]')).toBeTruthy();
    const max = job === "video" ? 1 : FLOW_MAX_TOPICS;
    expect(screen.getByText(`0 / ${max}`)).toBeTruthy();
    fireEvent.click(screen.getByRole(job === "video" ? "radio" : "checkbox", { name: "Mitoz" }));
    expect(screen.getByText(`1 / ${max}`)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: topicsButtonLabel(job, 1) }));
    expect(container.querySelector(`[data-cp-screen="${id}"][data-cp-design="${design}"]`)).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: flowCreateLabel(job) }));
    expect(push).toHaveBeenCalledOnce();
  });
});

it("belge penceresinde arka kamera seçimi aynı yükleyiciye yalnız seçilen dosyayı verir", () => {
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
  const onPick = vi.fn();
  const onClose = vi.fn();
  const { container } = render(<UploadModal open onClose={onClose} onPick={onPick} />);
  const camera = container.querySelector<HTMLInputElement>('[data-cp-screen="74"][data-cp-design="C"] input[capture="environment"]')!;
  const click = vi.spyOn(camera, "click");
  expect(click).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Fotoğraf çek" }));
  expect(click).toHaveBeenCalledOnce();
  fireEvent.change(camera, { target: { files: [] } });
  expect(onClose).not.toHaveBeenCalled();
  const image = new File(["a"], "not.jpg", { type: "image/jpeg" });
  fireEvent.change(camera, { target: { files: [image] } });
  expect(onPick).toHaveBeenCalledWith(image);
  expect(onPick).toHaveBeenCalledOnce();
  expect(onClose).toHaveBeenCalledOnce();
});
