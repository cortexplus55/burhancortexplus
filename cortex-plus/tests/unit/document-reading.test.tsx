// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DocumentReading } from "@/components/documents/document-reading";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
afterEach(cleanup);

const detail = {
  documentId: "belge-1",
  filename: "Biyoloji.pdf",
  status: "completed",
  statusLine: "Hazır",
  failedLabel: "Belge okunamadı.",
  back: <a href="/dokumanlar">Belgeler</a>,
  tools: <button type="button">Konu testi</button>,
  pageCount: 28,
  initialPage: 8,
  topics: [
    { id: "a", title: "Giriş", pageNumbers: [1, 2] },
    { id: "b", title: "Hücre", pageNumbers: [3, 4, 5] },
    { id: "c", title: "Mitoz", pageNumbers: [6, 8, 9] },
    { id: "d", title: "Mayoz", pageNumbers: [24, 25, 26, 27, 28] },
  ],
};

it("başlangıç sayfasını bulur, aradaki boş sayfaları boyamaz ve son bölüme geçer", () => {
  const { container } = render(<DocumentReading {...detail} />);
  const active = () => [...container.querySelectorAll(".st-page-ruler [data-active=true]")].map((n) => n.textContent);
  expect(active()).toEqual(["6", "8", "9"]);
  expect(screen.getByRole("button", { name: /Mitoz/, pressed: true })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /Mayoz/ }));
  expect(active()).toEqual(["24", "25", "26", "27", "28"]);
  fireEvent.click(screen.getByRole("button", { name: /Tüm konular/ }));
  expect(screen.getByRole("button", { name: /Giriş/ })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Öğretmene sor" }).getAttribute("href")).toBe("/ogretmen?belge=belge-1");
});

it("harita yokken belge araçları açık kalır, hata ekranında üretim bağlantısı çıkmaz", () => {
  const { container, rerender } = render(<DocumentReading {...detail} topics={[]} />);
  expect(container.querySelector("details")?.open).toBe(true);
  expect(container.querySelector(".st-page-ruler")).toBeNull();
  rerender(<DocumentReading {...detail} status="failed" />);
  expect(screen.getByRole("alert").textContent).toBe(detail.failedLabel);
  expect(screen.getByRole("button", { name: "Yeniden Dene" })).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Öğretmene sor" })).toBeNull();
  expect(container.querySelector(".st-chapters")).toBeNull();
});
