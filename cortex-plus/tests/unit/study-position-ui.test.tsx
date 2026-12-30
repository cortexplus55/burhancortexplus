// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PodcastStudio, type SavedEpisode } from "@/components/learning/studio/podcast-studio";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/student/student-shell-context", () => ({
  useStudentShellAccount: () => ({ isPremium: true }), useIsFounder: () => false,
}));
const episode: SavedEpisode = {
  id: crypto.randomUUID(), title:"Sütunlar", topic:"Matris", tagline:"",
  chapters:[
    {title:"Boyut",lines:[{speaker:"ada",text:"İlk satır."}]},
    {title:"Rank",lines:[{speaker:"kerem",text:"Üçü de pozitif."},{speaker:"ada",text:"Sütunlar bağımsız."}]},
  ],
};
const renderSaved = () => render(<PodcastStudio verifiedEpisode account={"a".repeat(32)}
  savedEpisode={episode} creditCost={15} />);
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("hesaptaki bölüm ve satırı sessiz açar, eski cihazın kaydını zorla yazmaz", async () => {
  const revision = crypto.randomUUID();
  const request = vi.fn().mockResolvedValueOnce(Response.json({revision,step:1}))
    .mockResolvedValueOnce(Response.json({code:"position_changed"},{status:409}));
  vi.stubGlobal("fetch",request);
  const {container} = renderSaved();
  await screen.findByRole("button",{name:"Bu satırdan dinle"});
  expect(container.querySelector(".ls-pod-line.is-now")?.textContent).toContain("Üçü de pozitif.");
  fireEvent.click(screen.getByRole("button",{name:/Sütunlar bağımsız/}));
  expect(request).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button",{name:"Satırı hesabıma kaydet"}));
  await screen.findByText(/Kayıt değişti/);
  expect(container.querySelector(".ls-pod-line.is-now")?.textContent).toContain("Sütunlar bağımsız.");
  expect(request.mock.calls.map(([url])=>url)).toEqual(Array(2).fill("/api/learning/study-position"));
  expect(JSON.parse(request.mock.calls[1][1].body).input).toEqual({action:"savePodcast",id:episode.id,revision,step:2});
});

it.each(["session_unconfirmed","delivery_unconfirmed"])("%s durumunda yeni ses veya çalışma sunmaz", async code => {
  const request = vi.fn().mockResolvedValueOnce(Response.json({code},{status:409}));
  vi.stubGlobal("fetch",request);
  renderSaved();
  await screen.findByText(/doğrulayamadım/);
  expect(screen.queryByText("Üçü de pozitif.")).toBeNull();
  expect(screen.queryByText("Bu satırdan dinle")).toBeNull();
  expect(request).toHaveBeenCalledTimes(1);
});

it("ortak tarayıcıda çıkış formu sekmenin defterini ve deneme taslağını temizler", async () => {
  const { NativePushTokenField } = await import("@/components/native/native-push-token-field");
  const { notebookKey, saveNotebook, readNotebook } = await import("@/lib/board/notebook-draft");
  const key = notebookKey("a".repeat(32),crypto.randomUUID());
  expect(saveNotebook(key,{question:"İkinin küpü?",text:"2 × 2 × 2",note:"İşlem doğru.",pen:"1000000",mode:"type",checked:"type"})).toBe(true);
  localStorage.setItem("cp:exam-draft:test","5");
  sessionStorage.setItem("cp:exam-tab:test","ilk cihaz");
  render(<form onSubmit={event=>event.preventDefault()}>
    <NativePushTokenField /><button type="submit">Çıkış yap</button>
  </form>);
  expect(readNotebook(key)?.text).toBe("2 × 2 × 2");
  fireEvent.click(screen.getByRole("button",{name:"Çıkış yap"}));
  expect(readNotebook(key)).toBeNull();
  expect(localStorage.getItem("cp:exam-draft:test")).toBeNull();
  expect(sessionStorage.getItem("cp:exam-tab:test")).toBeNull();
});
