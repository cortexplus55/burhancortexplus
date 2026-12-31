"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { examples, runLesson, type Language, type Project } from "@/lib/lab/code-lab";
import { useStudentShellAccount } from "@/lib/student/student-shell-context";
import { readProject, saveProject } from "@/lib/lab/code-draft";
import styles from "./code-lab.module.css";

const completions:Record<Language,string[]> = {
  Python: ["print()", " = ", " + ", " * ", "()", '""'],
  JavaScript: ["console.log()", "const ", "let ", " = ", "()", ";"],
  HTML: ["<p></p>","<h2></h2>","<strong></strong>","<>"],
  CSS: ["p {\n  \n}","color: ","font-size: ","px;","#",";"],
};
function tokens(source:string) {
  return source.split(/(\b(?:print|console|log|let|const|color|font-size)\b|<\/?[a-z0-9]+>|\d+|["'][^'"\n]*['"])/giu)
    .map((s,i)=>i%2 ? <span key={i} className={/^\d/u.test(s)?styles.number:styles.token}>{s}</span> : s);
}
function lineRange(text: string, line: number) {
  const rows = text.split("\n");
  const start = rows.slice(0, line - 1).reduce((sum, row) => sum + row.length + 1, 0);
  return {start, end: start + rows[line - 1].length};
}
export function CodeLab({initial,draft,onSave,onPoint,prepId}: {
  prepId?: string | null;
  initial: Language; draft:Project|null; onSave:(d:Project)=>void; onPoint:(s:string)=>void;
}) {
  const account = useStudentShellAccount()?.draftScope ?? "";
  const scope = account && prepId ? account + ":" + prepId : account;
  const [restored] = useState(() => readProject(scope, initial));
  const [saved, setSaved] = useState<boolean | null>(restored ? true : null);
  const [confirm, setConfirm] = useState(false);
  const project = draft ?? restored ?? {language:initial, files:examples};
  function change(next: Project) {
    onSave(next);
    if (scope) setSaved(saveProject(scope, initial, next));
    setConfirm(false);
  }
  const { language,files } = project;
  const text = files[language];
  const input = useRef<HTMLTextAreaElement>(null);
  const overlay = useRef<HTMLPreElement>(null);
  const [answer, setAnswer] = useState<ReturnType<typeof runLesson>|null>(null);
  const output = useRef<HTMLDetailsElement>(null);
  const marker = useRef<HTMLElement>(null);
  const hintId = useId();
  const error = answer && !answer.ok ? lineRange(text, answer.line) : null;
  useLayoutEffect(() => {
    const box = output.current;
    if (!answer || !box) return;
    box.open = true;
    // Kısa yatay tahtada sonuç, Çalıştır düğmesinin altında kalabilir.
    // Odağı ve klavyeyi değiştirmeden sonuçla hatalı satırı görünür tut.
    const field = input.current;
    const mark = marker.current;
    if (field && mark && overlay.current) {
      field.scrollTop = Math.max(0, mark.offsetTop - field.clientHeight / 2);
      field.scrollLeft = 0;
      overlay.current.scrollTop = field.scrollTop;
      overlay.current.scrollLeft = 0;
    }
    box.scrollIntoView?.({block: "nearest", inline: "nearest"});
  }, [answer]);
  function edit(value:string) {
    change({language, files:{...files,[language]:value}});
    setAnswer(null);
  }
  function insert(token:string) {
    const el = input.current;
    if (!el) return;
    const {selectionStart:a,selectionEnd:b} = el;
    const head = text.slice(0,a);
    const part = /[a-z.]+$/iu.exec(head)?.[0];
    const offset = part && token.startsWith(part) ? part.length : 0;
    const value = head.slice(0,a-offset) + token + text.slice(b);
    if (value.length > 3000) return;
    edit(value);
    const position = a-offset + (token.includes("</") ? token.indexOf("</") :
      token.endsWith("}") ? token.indexOf("\n}") : /[)>"]$/u.test(token) ? token.length-1 : token.length);
    requestAnimationFrame(()=>{ if(el.isConnected) { el.focus(); el.setSelectionRange(position,position); } });
  }
  return <div className={"cx-lab-experiment "+styles.root}>
    <div className={styles.top}>
      <select aria-label="Dil" value={language} onChange={e=>{
        change({...project, language:e.target.value as Language});
        setAnswer(null);
      }}>
        {Object.keys(examples).map(item=><option key={item}>{item}</option>)}
      </select>
      <button className="cx-call-chip min-h-11" type="button" onClick={()=>{
        const result = runLesson(language,text);
        setAnswer(result);
        onPoint(language+" alıştırması. "+(result.ok ? "Örnek çalıştı." : result.line+". satır. "+result.reason));
      }}>Çalıştır</button>
    </div>
    <div className={styles.split}>
      <div>
        <div className={styles.editor}>
          <pre aria-hidden="true" ref={overlay}>{error ? <>
            {tokens(text.slice(0, error.start))}
            <mark ref={marker}>{tokens(text.slice(error.start, error.end) || " ")}</mark>
            {tokens(text.slice(error.end))}
          </> : tokens(text)}{"\n"}</pre>
          <textarea ref={input} value={text} aria-label="Kod" spellCheck={false} wrap="off" autoCapitalize="none" autoCorrect="off"
            aria-invalid={error ? true : undefined} aria-describedby={error ? hintId : undefined}
            maxLength={3000} onChange={e=>edit(e.target.value)} onScroll={e=>{
              if (overlay.current) {
                overlay.current.scrollTop=e.currentTarget.scrollTop;
                overlay.current.scrollLeft=e.currentTarget.scrollLeft;
              }
            }} />
        </div>
        <div className={styles.strip} aria-label="Hızlı ekle">
          {completions[language].map(token=><button key={token} type="button" onClick={()=>insert(token)}>{token}</button>)}
        </div>
      </div>
      {answer && <details ref={output} open className={styles.output}>
        <summary>Sonuç</summary>
        <div role="status">
          {answer.ok ? answer.preview ? answer.preview.map(({tag:Tag,text,color,fontSize},i)=>
            <Tag key={i} style={{color,fontSize}}>{text}</Tag>) :
            <pre>{answer.output || "Atama tamamlandı. Değeri görmek için ekrana yazdır."}</pre> :
            <button id={hintId} type="button" onClick={()=>{
              if (!error) return;
              input.current?.focus();
              input.current?.setSelectionRange(error.start, error.end);
            }}><b>{answer.line}. satır · </b>{answer.reason}</button>}
        </div>
      </details>}
    </div>
    <small>{language==="Python" || language==="JavaScript" ? "Başlangıç düzeyi · Değişken, dört işlem ve çıktı." :
      language==="HTML" ? "Satır başına tek p, h2, h3 veya strong etiketi." : "Örnek metinde renk ve yazı boyutu."}
      {" "}{!scope ? "Taslağın bu tahtada kalır." : saved === false ? "Taslak bu cihaza kaydedilemedi." :
        saved ? "Taslağın 7 gün bu cihazda saklanır." : "Yazdıkların 7 gün bu cihazda saklanır."}</small>
    {scope && saved !== null ? <div className="flex flex-wrap gap-2">
      {confirm ? <>
        <p>Dört dildeki taslaklar da silinsin mi?</p>
        <button type="button" className="cx-call-chip min-h-11" onClick={() => {
          if (saveProject(scope, initial, null)) {
            onSave({language: initial, files: examples});
            setAnswer(null); setSaved(null); setConfirm(false);
          } else setSaved(false);
        }}>Evet, sil</button>
        <button type="button" className="cx-call-chip min-h-11" onClick={() => setConfirm(false)}>Vazgeç</button>
      </> : <button type="button" className="cx-call-chip min-h-11" onClick={() => setConfirm(true)}>Taslağı sil</button>}
    </div> : null}
  </div>;
}
