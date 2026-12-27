// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LessonExperiment } from "@/components/chat/realtime/lesson-experiment";
import { experimentFor, experiments, observe } from "@/lib/lab/lesson-experiment";

afterEach(cleanup);
it.each(["force", "solution", "cell"] as const)("sabit pay ve iki kat değişken · %s", kind => {
  const base = experiments[kind].base;
  expect(observe(kind, base * 2).result).toBe(observe(kind, base).result / 2);
  expect(() => observe(kind, 0)).toThrow();
  const onPoint = vi.fn();
  render(<LessonExperiment kind={kind} onPoint={onPoint} />);
  expect(onPoint).not.toHaveBeenCalled();
  fireEvent.change(screen.getByRole("combobox"), {target: {value: "down"}});
  expect(screen.getByText(/Tahminin tuttu/)).toBeTruthy();
  expect(onPoint).toHaveBeenCalledWith(observe(kind, base*2).summary);
  fireEvent.click(screen.getByText("Tekrar dene"));
  fireEvent.change(screen.getByRole("slider"),{target:{value:"3"}});
  expect(onPoint).toHaveBeenLastCalledWith(observe(kind, 3).summary);
  expect(screen.queryByText(/Tahminin/)).toBeNull();
});
it("yanlış bağlamda açmaz", () => {
  expect(experimentFor("İpucu ver", "Net kuvvet", "F=ma")).toBeNull();
  expect(experimentFor("Mol derişimi", "Çözelti derişimi","")).toBeNull();
  expect(experimentFor("", "Kuvvet", "$F=ma$")).toBe("force");
});

it("aynı tahta deneyini geri açar, ikinci kez Bilge'ye yollamaz ve başka konuya taşımaz", () => {
  const onSave = vi.fn();
  const onPoint = vi.fn();
  const first = render(<LessonExperiment kind="force" onPoint={onPoint} onSave={onSave} />);
  fireEvent.change(screen.getByRole("slider"), {target: {value: "5"}});
  const draft = onSave.mock.lastCall![0];
  first.unmount();
  const next = render(<LessonExperiment kind="force" draft={draft} onPoint={onPoint} onSave={onSave} />);
  expect((screen.getByRole("slider") as HTMLInputElement).value).toBe("5");
  expect(onPoint).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText("Tekrar dene"));
  expect(onSave.mock.lastCall![0]).toBeNull();
  next.unmount();
  render(<LessonExperiment kind="cell" draft={draft} onPoint={onPoint} />);
  expect((screen.getByRole("slider") as HTMLInputElement).value).toBe("1");
});
