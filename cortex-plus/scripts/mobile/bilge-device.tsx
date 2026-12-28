// Yalnız CI'nin yerel WebView denemesi. Uygulama paketine veya internet sayfasına eklenmez.
import { Capacitor } from "@capacitor/core";
import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { createRoot } from "react-dom/client";
import { useState } from "react";
import { VoiceDeckOffer } from "@/components/chat/realtime/voice-deck-offer";
import { TeacherDeck } from "@/components/chat/realtime/teacher-deck";
import { useTeacherDeck } from "@/lib/tutor/use-teacher-deck";
import type { DeckRequest } from "@/lib/tutor/deck-types";
import { CREDIT_COSTS } from "@/lib/credits/config";

const topic = "Üslü sayılar";
const request: DeckRequest = {
  operationId: "427d5123-40bd-4f3b-8160-219ffdabe922",
  message: "Anlamadım, bir de beş kart hazırla.",
  history: [{ role: "user", text: topic }],
};
const cards = [
  ["İkinin üçüncü kuvveti kaçtır?", "Sekiz."],
  ["Bir sayının karesi nasıl alınır?", "Sayı kendisiyle çarpılır."],
  ["Sıfırdan farklı bir sayının sıfırıncı kuvveti kaçtır?", "Bir."],
  ["Hangi kuvvet tabanı değiştirmez?", "Birinci kuvvet."],
  ["Üçün ikinci kuvveti kaçtır?", "Dokuz."],
].map(([front, back]) => ({ front, back }));
let attempts = 0;
window.fetch = async (path, init) => {
  attempts++;
  if (path !== "/api/tutor/study-deck" || init?.method !== "POST") throw new Error("route");
  const body = JSON.parse(String(init.body));
  if (body.operationId !== request.operationId || body.message !== "beş kart hazırla." ||
    body.history[0]?.text !== topic) throw new Error("context");
  return new Response(JSON.stringify({ cards, setId: request.operationId, topic, kind: "flashcards",
    credits: CREDIT_COSTS.flashcards }), { headers: { "Content-Type": "application/json" } });
};

function Probe() {
  const [show, setShow] = useState(true);
  const deck = useTeacherDeck();
  if (show) return <VoiceDeckOffer request={request} onDecision={decision => {
    setShow(false);
    if (decision) void deck.start(decision);
  }} />;
  return deck.state ? <TeacherDeck state={deck.state} onDismiss={deck.dismiss} /> : null;
}
const wait = (ms: number) => new Promise<void>(ok => setTimeout(ok, ms));
async function button(text: string) {
  for (let i = 0; i < 100; i++) {
    const node = Array.from(document.querySelectorAll("button")).find(el => el.textContent?.includes(text));
    if (node) return node;
    await wait(60);
  }
  throw new Error("button");
}
async function check() {
  if (!Capacitor.isNativePlatform() || location.hostname !== "localhost") throw new Error("platform");
  const mount = document.getElementById("root")!;
  const root = createRoot(mount);
  root.render(<Probe key="cancel" />);
  (await button("Vazgeç")).click();
  await wait(200);
  if (attempts || mount.querySelector("button")) throw new Error("cancel");
  root.render(<Probe key="confirm" />);
  const confirm = await button("5 kart hazırla");
  if (!confirm.textContent?.includes(CREDIT_COSTS.flashcards + " Kredi") || !mount.textContent?.includes(topic)) throw new Error("offer");
  confirm.click();
  confirm.click();
  (await button("Yanıtı göster")).click();
  const next = await button("Sonraki kart");
  if (!mount.textContent?.includes(cards[0].back)) throw new Error("answer");
  next.click();
  await button("Yanıtı göster");
  if (Number(attempts) !== 1 || !mount.textContent?.includes("Kart 2 / 5") || !mount.textContent?.includes(cards[1].front) ||
      mount.textContent?.includes(cards[0].back) || document.documentElement.scrollWidth > window.innerWidth + 1) {
    throw new Error("practice");
  }
  return "PASS-" + Capacitor.getPlatform();
}
void check().catch(error => "FAIL-" + String(error).slice(0, 100)).then(data => Filesystem.writeFile({
  path: "bilge-probe.txt", data, directory: Directory.Data, encoding: Encoding.UTF8,
}));
