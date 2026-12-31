"use client";

import { useEffect, useRef, useState } from "react";

type View = Record<string, string | number | boolean>;
export type StudioCache = {
  scope: string;
  session: Map<string, View>;
  // A new request for an exact date/structure outranks the disk snapshot.
  // Returning to this same board still restores its in-memory view.
  explicitStart?: boolean;
  onSummary: (summary: string, saved: boolean | null) => void;
};
type Checks<T extends View> = { [P in keyof T]: (value: T[P]) => boolean };
const week = 7 * 86400000;

// Cache only known model controls. Do not store questions, transcripts,
// generated notes, or the derived summary in browser storage.
function restore<T extends View>(cache:StudioCache | undefined, key:string, initial:T, checks:Checks<T>) {
  if (!cache) return initial;
  try {
    const memory = cache.session.get(key);
    if (!memory && cache.explicitStart) return initial;
    const saved = memory ? {view:memory,time:Date.now()} : cache.scope &&
      JSON.parse(localStorage.getItem(cache.scope + ":" + key) || "null");
    if (!Number.isSafeInteger(saved?.time) || saved.time > Date.now() || Date.now() - saved.time >= week) return initial;
    const next = {...initial};
    for (const name in initial) {
      const value = saved.view[name];
      if (typeof value !== typeof initial[name] || !checks[name](value)) return initial;
      next[name] = value;
    }
    return next;
  } catch { return initial; }
}

// The view key also includes the original lesson focus. A fresh question
// about a different structure must still start on the requested structure.
export function useStudioStart<T extends View>(cache:StudioCache | undefined, key:string, initial:T, checks:Checks<T>) {
  const [start] = useState(()=>restore(cache,key,initial,checks));
  return start;
}

export function useSaveStudio(cache:StudioCache | undefined, key:string, view:View, summary:string, running=false) {
  const last = useRef("");
  const value = JSON.stringify(view);
  const pending = useRef<(() => void) | null>(null);
  useEffect(()=>{
    if (!cache || last.current === value) { pending.current = null; return; }
    const save = () => {
      if (last.current === value) return;
      last.current = value;
      cache.session.set(key, JSON.parse(value));
      let saved = null;
      if (cache.scope) {
        try {
          localStorage.setItem(cache.scope + ":" + key, JSON.stringify({time:Date.now(),view:JSON.parse(value)}));
          saved = true;
        } catch { saved = false; }
      }
      cache.onSummary(summary, saved);
    };
    pending.current = save;
    if (!running) save();
  }, [cache, key, summary, value, running]);

  // Moving planets update several times per second. Flush their exact
  // position once on pause, leave or backgrounding, never on each frame.
  useEffect(()=>{
    const save = () => pending.current?.();
    window.addEventListener("pagehide",save);
    return () => {
      window.removeEventListener("pagehide",save);
      save();
    };
  },[]);
}

export const validFlag = (v:boolean) => typeof v === "boolean";
export const validNumber = (min:number, max:number) => (v:number) => Number.isFinite(v) && v>=min && v<=max;
export const validIndex = (max:number) => (v:number) => Number.isInteger(v) && v>=0 && v<=max;
