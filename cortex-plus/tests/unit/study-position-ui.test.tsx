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
  expect(JSON.parse(request.mock.calls[1][1].body).input).toEqual({action:"savePodcast",id:episode.id,revision,step:2,offsetMs:0,speed:1});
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

it("K048 · stüdyoda PDF değişmeden eksik konu ve yeni biçim için ayrı teklif gerekir",async()=>{
  const documentId=crypto.randomUUID();
  const attempts:object[]=[];
  vi.stubGlobal("fetch",vi.fn(async (path:string, options:RequestInit)=>{
    if(options?.method==="POST"){
      attempts.push(JSON.parse(String(options.body)));
      return Response.json({code:"focus_changed"},{status:409});
    }
    return Response.json({total:60,price:30,weakTopics:path.includes("weakDocumentId="+documentId)?["Tilakoit zarı"]:undefined});
  }));
  render(<PodcastStudio account={"a".repeat(32)} creditCost={30}
    documents={[{id:documentId,fileName:"Biyoloji.pdf",topics:["Tilakoit zarı"]}]} initialDocumentId={documentId}/>);
  expect(screen.queryByRole("group",{name:"Tür ve süre"})).toBeNull();
  await screen.findByText(/zorlandığın konuları pekiştirmek için önerim.*Soru-Cevap/);
  fireEvent.click(screen.getByRole("button",{name:"Ayarları değiştir"}));
  fireEvent.click(screen.getByRole("button",{name:/Diyalog/}));
  const offer=()=>fireEvent.click(screen.getByRole("button",{name:"Bu PDF’deki eksiklerim"}));
  offer();
  const first=await screen.findByRole("group",{name:"Podcast isteği"});
  await screen.findByText("Podcast hazırla · 30 Kredi");
  expect(first.textContent).toContain("Diyalog");
  expect(first.textContent).toContain("Tilakoit zarı");
  fireEvent.click(screen.getByText("Vazgeç"));
  fireEvent.click(screen.getByRole("button",{name:/Soru-Cevap/}));
  offer();
  const second=await screen.findByText("Podcast hazırla · 30 Kredi");
  expect(screen.getByRole("group",{name:"Podcast isteği"}).textContent).toContain("Soru-Cevap");
  expect(attempts).toEqual([]);
  fireEvent.click(second);
  await screen.findByText(/Konular değişti/);
  expect(attempts).toEqual([expect.objectContaining({length:"soru_cevap",documentId,
    weakTopics:["Tilakoit zarı"],topic:"Seçili PDF",approvedCredits:30})]);
});

it("K048 · önce tek öneri görünür, amaç ve doğrulanmış eksik öneriyi değiştirir, elle seçim korunur",async()=>{
  const documentId=crypto.randomUUID();
  const request=vi.fn(async ()=>Response.json({total:75,price:15,weakTopics:["Tilakoit zarı"]}));
  vi.stubGlobal("fetch",request);
  render(<PodcastStudio account={"b".repeat(32)} creditCost={15}
    documents={[{id:documentId,fileName:"Biyoloji.pdf",topics:["Tilakoit zarı"]}]} initialDocumentId={documentId}/>);
  const proposal=await screen.findByText(/zorlandığın konuları pekiştirmek için önerim.*Soru-Cevap/);
  expect(proposal.textContent).toContain("15 Kredi");
  const input=screen.getByRole("textbox",{name:"Konu"});
  const goal=(value:string)=>fireEvent.change(input,{target:{value}});
  goal("Fotosentez için sınavdan önce hızlı tekrar");
  expect(proposal.textContent).toMatch(/Özet.*1 dk.*Ada · 15 Kredi/);
  expect(screen.queryByRole("group",{name:"Tür ve süre"})).toBeNull();
  expect(screen.getAllByRole("button",{name:/Yayını hazırla/})).toHaveLength(1);
  goal("Solunumu sıfırdan öğrenmek istiyorum");
  expect(proposal.textContent).toMatch(/Basit anlatım.*Ada · 15 Kredi/);
  fireEvent.click(screen.getByRole("button",{name:"Ayarları değiştir"}));
  fireEvent.click(screen.getByRole("button",{name:/Derinlemesine/}));
  goal("Fotosentez için son tekrar");
  expect(proposal.textContent).toMatch(/Seçimin.*Derinlemesine/);
  fireEvent.click(screen.getByRole("button",{name:"Öneriye dön"}));
  expect(proposal.textContent).toContain("Özet");
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith("/api/learning/podcast/generate?weakDocumentId="+documentId,
    expect.not.objectContaining({method:"POST"}));
});

it.each([[], ["Tilakoit zarı"]].map(weakTopics => ({ weakTopics })))(
  "K048 · Stüdyo Türkçe amaç ekleri, doğrulanmış eksikler $weakTopics", async ({ weakTopics }) => {
    const documentId = crypto.randomUUID();
    const quote = vi.fn(async () => Response.json({ total: 80, price: 15, weakTopics }));
    vi.stubGlobal("fetch", quote);
    render(<PodcastStudio account={"a".repeat(32)} creditCost={15}
      documents={[{ id: documentId, fileName: "Biyoloji.pdf", topics: ["Tilakoit zarı"] }]}
      initialDocumentId={documentId} />);
    const proposal = await screen.findByText(/önerim.*15 Kredi/);
    const topic = screen.getByRole("textbox", { name: "Konu" });
    for (const [value, label] of [
      ["Bu konuyu ilk kez öğreniyorum", "Basit anlatım"],
      ["Bu konuyu ilk kez öğrenmek istiyorum", "Basit anlatım"],
      ["Bu konuya yeni başlıyorum", "Basit anlatım"],
      ["Kendimi sınamak istiyorum", "Soru-Cevap"],
      ["kendimi denemek istiyorum", "Soru-Cevap"],
      ["Hızlı tekrar yapmak istiyorum", "Özet"],
      ["Derinlemesine öğrenmek istiyorum", "Derinlemesine"],
      ["Sohbet dinlemek istiyorum", "Diyalog"],
    ] as const) {
      fireEvent.change(topic, { target: { value } });
      expect(proposal.textContent).toContain("önerim · " + label);
    }
    expect(quote).toHaveBeenCalledOnce();
    expect(quote).toHaveBeenCalledWith(expect.any(String), expect.not.objectContaining({ method: "POST" }));
  });
