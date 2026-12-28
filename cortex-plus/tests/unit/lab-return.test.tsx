// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { asksProjectile, projectile } from "@/lib/lab/projectile";
import { ProjectileLab, type Flight } from "@/components/chat/realtime/projectile-lab";
import { CodeLab } from "@/components/chat/realtime/code-lab";
import { readProject } from "@/lib/lab/code-draft";
import { examples, type Project } from "@/lib/lab/code-lab";
import { RealtimeCallBoard } from "@/components/chat/realtime/realtime-call-board";

vi.mock("@/lib/student/student-shell-context", () => ({ useStudentShellAccount: () => ({ draftScope: "owner" }) }));
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

it("7.1 · eş yükseklikte bütünler yerine tümler açılar eşit menzil verir", () => {
  expect(asksProjectile("Eğik atış deneyi")).toBe(true);
  expect(asksProjectile("Farklı yükseklikten eğik atış")).toBe(false);
  expect(() => projectile(120)).toThrow();
  expect(projectile(45).distance).toBeCloseTo(400 / 9.81, 8);
  expect(projectile(60).distance).toBeCloseTo(projectile(30).distance, 8);
  expect(projectile(60).height).toBeCloseTo(projectile(30).height * 3, 8);
  expect(projectile(60).duration).toBeGreaterThan(projectile(30).duration);
});
it("tahmin ve sürgü Bilge'ye denklemin gerçek sonucunu iletir", () => {
  const point = vi.fn();
  function Host() {
    const [draft, save] = useState<Flight | null>(null);
    return <ProjectileLab draft={draft} onSave={save} onPoint={point} />;
  }
  render(<Host/>);
  fireEvent.change(screen.getByRole("combobox"), {target: {value:"same"}});
  expect(screen.getByText(/Tahminin tuttu/)).toBeTruthy();
  expect(point).toHaveBeenLastCalledWith(projectile(60).summary);
  fireEvent.change(screen.getByRole("slider"), {target:{value:"45"}});
  expect(screen.getByText(/Menzil en büyük/)).toBeTruthy();
  expect(point).toHaveBeenLastCalledWith(projectile(45).summary);
});
it("7.10 · deney aynı tahtaya döner, son sonucu açıklar ve ikinci kez göndermez", async () => {
  vi.stubEnv("NEXT_PUBLIC_BILGE_LABS", "on");
  const point = vi.fn();
  render(<RealtimeCallBoard board={{ key:"1", question:"Eğik atışı göster", spoken:"Yay modeli", card:null, automatic:true }}
    open waiting={false} toggleRef={null} onToggle={vi.fn()} onPoint={point} />);
  fireEvent.click(screen.getByText("Deneyerek gör"));
  fireEvent.change(await screen.findByRole("slider"), {target:{value:"49"}});
  fireEvent.click(screen.getByText("Derse devam et"));
  expect(screen.getByRole("status").textContent).toContain(projectile(49).summary);
  fireEvent.click(screen.getByText("Deneyime dön"));
  expect((await screen.findByRole("slider") as HTMLInputElement).value).toBe("49");
  expect(point).toHaveBeenCalledTimes(1);
});
it("7.5 · projeyi yeni açılışta aynı hesapta sürdürür ve isteğe bağlı siler", () => {
  function Host() {
    const [project, save] = useState<Project|null>(null);
    return <CodeLab initial="Python" draft={project} onSave={save} onPoint={vi.fn()} />;
  }
  const ui = render(<Host />);
  fireEvent.change(screen.getByLabelText("Kod"), { target: {value:"print(17)"} });
  fireEvent.change(screen.getByLabelText("Dil"), { target: {value:"HTML"} });
  ui.unmount();
  expect(readProject("other", "Python")).toBeNull();
  expect(readProject("", "Python")).toBeNull();
  render(<Host />);
  expect((screen.getByLabelText("Kod") as HTMLTextAreaElement).value).toBe(examples.HTML);
  fireEvent.change(screen.getByLabelText("Dil"), { target: {value:"Python"} });
  expect((screen.getByLabelText("Kod") as HTMLTextAreaElement).value).toBe("print(17)");
  fireEvent.click(screen.getByText("Taslağı sil"));
  fireEvent.click(screen.getByText("Evet, sil"));
  expect(readProject("owner","Python")).toBeNull();
  expect((screen.getByLabelText("Kod") as HTMLTextAreaElement).value).toBe(examples.Python);
});
