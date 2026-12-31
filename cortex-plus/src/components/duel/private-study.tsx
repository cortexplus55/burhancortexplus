"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Candidate, Material, MaterialKind } from "@/lib/learning/duel-material";
import type { GroupCommand, GroupView } from "@/lib/learning/duel-workspace";

type Draft = {
  revision: string | null; kind: MaterialKind; items: Candidate[];
  selected?: { id: string; version: string; material: Material };
};
type Reading = { kind: MaterialKind; revision: string; material: Material };
const labels = { card: "Kart", document: "Belge" };

function Content({ item }: { item: Material }) {
  return <div className="cp-duel-reading" tabIndex={0} role="region" aria-label="Paylaşım içeriği">
    {item.kind === "card" ? <><b>{item.front}</b><p>{item.back}</p></> :
      item.pages.map((page, i) => <div key={i}><b>Sayfa {i + 1}</b><p>{page}</p></div>)}
  </div>;
}

export function PrivateStudy({ code, viewerId, owner, studyMs }: {
  code: string; viewerId: string; owner: boolean; studyMs: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const [view, setView] = useState<GroupView>();
  const [draft, setDraft] = useState<Draft>();
  const [reading, setReading] = useState<Reading>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [consent, setConsent] = useState(false);
  const request = useRef<AbortController | null>(null);
  const changing = useRef(false);

  function clearMaterial() {
    setDraft(undefined);
    setReading(undefined);
    setConsent(false);
  }
  const close = useCallback(() => {
    request.current?.abort();
    request.current = null;
    changing.current = false;
    setBusy(false);
    clearMaterial();
    setExpanded(false);
    setView(undefined);
    setNotice("");
  }, []);

  const run = useCallback(async (command: GroupCommand, options?: { background?: boolean; draftRevision?: string }) => {
    const background = options?.background;
    if (changing.current || (background && request.current)) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const timer = window.setTimeout(() => controller.abort(), 8000);
    if (!background) {
      changing.current = true;
      setBusy(true);
      setNotice("");
    }
    async function send<T>(body: GroupCommand): Promise<T> {
      const r = await fetch(`/api/duels/${code}/group`, {
        method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store",
        signal: controller.signal, body: JSON.stringify({ viewerId, command: body }),
      });
      if (!r.ok) throw new Error(String(r.status));
      const data: T = await r.json();
      if (request.current !== controller || controller.signal.aborted) throw new Error("stale");
      return data;
    }
    try {
      switch (command.action) {
        case "choices": {
          clearMaterial();
          const data = await send<{ items: Candidate[] }>(command);
          // Önizleme sırasında başka sekmede izin değişirse eski onayı yeni sürüme taşıma.
          setDraft({ kind: command.kind, items: data.items, revision: options?.draftRevision ?? null });
          break;
        }
        case "preview": {
          setConsent(false);
          const data = await send<{ material: Material; version: string }>(command);
          setDraft(prev => prev && { ...prev, selected: { id: command.id, ...data } });
          break;
        }
        case "open": {
          if (command.checkOnly) {
            await send(command);
            break;
          }
          const data = await send<{ material: Material }>(command);
          setReading({ ...data, kind: command.kind, revision: command.revision });
          break;
        }
        default: {
          if (command.action !== "view") {
            await send(command);
            clearMaterial();
          }
          setView(await send<GroupView>({ action: "view" }));
          if (command.action !== "view") setNotice({
            goal: "Ortak hedef kaydedildi.", share: "Seçtiğin içerik paylaşıldı.",
            withdraw: "Erişim geri çekildi.", finish: "Denemen kaydedildi. Puanını yalnız sen görürsün.",
          }[command.action]);
        }
      }
    } catch (error) {
      if (request.current !== controller) return;
      clearMaterial();
      setView(undefined);
      setNotice(error instanceof Error && error.message === "404"
        ? "Bu içeriğe erişilemiyor. İzin, kaynak veya hesap değişmiş olabilir."
        : "İşlem doğrulanamadı. Yeniden açıp güncel durumu kontrol et.");
    } finally {
      window.clearTimeout(timer);
      if (request.current === controller) {
        request.current = null;
        changing.current = false;
        setBusy(false);
      }
    }
  }, [code, viewerId]);

  useEffect(() => {
    if (!expanded) return;
    const hide = () => { if (document.hidden) close(); };
    const storage = (e: StorageEvent) => { if (!e.key || /auth|session|logout/i.test(e.key)) close(); };
    window.addEventListener("pagehide", close);
    window.addEventListener("offline", close);
    window.addEventListener("storage", storage);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("pagehide", close);
      window.removeEventListener("offline", close);
      window.removeEventListener("storage", storage);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [expanded, close]);
  useEffect(() => () => { request.current?.abort(); request.current = null; }, []);
  const kind = reading?.kind, revision = reading?.revision;
  useEffect(() => {
    if (!expanded || !view) return;
    const poll = window.setInterval(() => {
      if (!document.hidden) void run(kind && revision ? { action: "open", kind, revision, checkOnly: true } : { action: "view" }, { background: true });
    }, 5000);
    return () => clearInterval(poll);
  }, [expanded, view, run, kind, revision]);

  return <div className="cp-duel-private">
    <button type="button" className="cp-duel-secondary" aria-expanded={expanded}
      onClick={() => { if (expanded) close(); else { setExpanded(true); void run({ action: "view" }); } }}>
      {expanded ? "Grubu kapat" : "Özel grup"}
    </button>
    {expanded && <>
      <p className="cp-duel-muted">İki kişilik grup · Düello sıralamanızı ikiniz görürsünüz. Yanlışların, konuşmaların ve kişisel sınav sonuçların gizli kalır.</p>
      {notice || busy ? <p role="status">{busy ? "Kontrol ediliyor…" : notice}</p> : null}
      {view && <div className="cp-duel-summary" hidden={!!(reading || draft)}>
        <strong>Ortak hedef</strong>
        <p>{view.goal ? `${Math.floor(studyMs / 60000)} / ${view.goal.minutes} dk çalışıldı${studyMs >= view.goal.minutes * 60000 ? " · Hedef tamamlandı" : ""}` :
          "Henüz süre hedefi yok."}</p>
        {owner && <form key={view.goal?.revision ?? "new"} onSubmit={event => {
          event.preventDefault();
          void run({ action: "goal", revision: view.goal?.revision ?? null, minutes: Number(new FormData(event.currentTarget).get("minutes")) });
        }}>
          <label>Toplam çalışma (dk) <input type="number" name="minutes" required min={1} max={180}
            defaultValue={view.goal?.minutes ?? 25} /></label>
          <button type="submit" disabled={busy} className="cp-duel-secondary">Hedefi kaydet</button>
        </form>}
        {view.practice ? <Practice key={view.practice.version} data={view.practice} busy={busy} run={run} /> :
          <p>Kaynak sorular doğrulanamadığı için deneme kapalı.</p>}
        <strong>İzinli paylaşımlar</strong>
        <p className="cp-duel-muted">Her biriniz bir kart ve bir belge metni seçebilirsiniz. İlk başta ikisi de kapalı.</p>
        {(["card", "document"] as const).map(k => {
          const own = view.mine[k], grant = view.partner[k];
          return <div className="cp-duel-actions" key={k}>
            {own?.shared ? <button type="button" className="cp-duel-secondary" disabled={busy}
              onClick={() => void run({ action: "withdraw", kind: k, revision: own.revision })}>
              {k === "card" ? "Kartı geri çek" : "Belgeyi geri çek"}
            </button> : <button type="button" className="cp-duel-secondary" disabled={busy}
              onClick={() => void run({ action: "choices", kind: k }, { draftRevision: own?.revision })}>{labels[k]} seç</button>}
            {grant && <button type="button" className="cp-duel-secondary" disabled={busy}
              onClick={() => void run({ action: "open", kind: k, revision: grant })}>
              {k === "card" ? "Arkadaşının kartını aç" : "Arkadaşının belge metnini aç"}
            </button>}
          </div>;
        })}
      </div>}
      {view && draft && <>
        <strong>{labels[draft.kind]} seç</strong>
        {draft.kind === "document" ? <p className="cp-duel-muted">Son 20 tamamlanmış PDF arasından seç. Yalnız önizlemedeki metin paylaşılır. Dosya ve görseller kapalı kalır. En fazla 50 okunabilir sayfa ve 100.000 karakter.</p> :
          <p className="cp-duel-muted">Son 20 desteden en fazla 100 kart. Yalnız seçtiğin kartın iki yüzü paylaşılır.</p>}
        {!draft.items.length && <p>Paylaşıma uygun kayıt yok.</p>}
        {draft.selected ? <>
          <Content item={draft.selected.material} />
          <label><input type="checkbox" checked={consent} disabled={busy} onChange={e => setConsent(e.target.checked)} />
            Bu içeriği paylaşma hakkım var. Kişisel bilgi içermediğini kontrol ettim.</label>
          <p className="cp-duel-muted">Yalnız gruptaki arkadaşın görebilir. Erişimi geri çekebilirsin. Önceden alınan kopyalar silinmez.</p>
          <button type="button" className="cp-duel-primary" disabled={busy || !consent}
            onClick={() => draft.selected && consent && void run({ action: "share", kind: draft.kind, id: draft.selected.id,
              version: draft.selected.version, revision: draft.revision, consent: true })}>
            {draft.kind === "card" ? "Bu kartı paylaş" : "Bu belge metnini paylaş"}
          </button>
        </> : <div className="cp-duel-choices">{draft.items.map(i => <button type="button" className="cp-duel-secondary" key={i.id}
          disabled={busy} onClick={() => void run({ action: "preview", id: i.id, kind: draft.kind })}>{i.label}</button>)}</div>}
        <button type="button" className="cp-duel-secondary" disabled={busy} onClick={clearMaterial}>Vazgeç</button>
      </>}
      {reading && <>
        <Content item={reading.material} />
        <button type="button" className="cp-duel-secondary" onClick={() => {
          clearMaterial();
          void run({ action: "view" });
        }}>Gruba dön</button>
      </>}
    </>}
  </div>;
}

function Practice({ data, busy, run }: {
  data: NonNullable<GroupView["practice"]>; busy: boolean; run: (command: GroupCommand) => Promise<void>;
}) {
  const [choices, setChoices] = useState<number[]>();
  const question = choices && data.questions[choices.length];
  return <>
    <strong>Ortak deneme</strong>
    <p className="cp-duel-muted">Aynı {data.questions.length} düello sorusu · Süresiz · Ücretsiz · {data.completed}/2 kişi bitirdi</p>
    {data.myCorrect !== null ? <p>Senin sonucun · {data.myCorrect}/{data.questions.length} doğru</p> :
      !choices ? <button type="button" className="cp-duel-secondary" onClick={() => setChoices([])}>Denemeye başla</button> :
        <div className="cp-duel-choices">
          {question ? <>
            <p>Soru {choices.length + 1} · {question.text}</p>
            {question.options.map((text, index) => <button type="button" className="cp-duel-option" key={choices.length + "-" + index}
              onClick={() => setChoices([...choices, index])}>{text}</button>)}
          </> : <button type="button" className="cp-duel-primary" disabled={busy}
            onClick={() => void run({ action: "finish", choices, version: data.version })}>Denemeyi bitir</button>}
          <button type="button" className="cp-duel-secondary" disabled={busy} onClick={() => setChoices(undefined)}>Denemeden çık</button>
        </div>}
  </>;
}
