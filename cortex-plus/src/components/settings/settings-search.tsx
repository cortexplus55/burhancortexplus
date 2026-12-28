"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { Search } from "lucide-react";

const preferences = [
  ["ses", "Mikrofon ve sesli ders", "bilge bas konuş sürekli dinleme eller serbest"],
  ["ogretmen-notlari", "Öğretmen hafızası ve notları", "bilge hafıza öğretmen notlarım not izinleri"],
  ["ogrenme", "Profil ve öğrenme", "ad avatar okul öğretmen stil hedef"],
  ["kullanim", "Plan ve kullanım", "paket kredi ödeme makbuz abonelik"],
  ["gorunum", "Görünüm", "tema hareket karanlık koyu aydınlık açık efekt"],
  ["titreşim", "Ses ve titreşim", "doğru cevap etkinlik"],
  ["bildirimler", "Bildirimler", "hatırlatma saat çalışma"],
  ["hesap", "Giriş ve güvenlik", "şifre parola e-posta cihaz oturum kilit"],
  ["gizlilik", "Metinler ve verilerin", "veri indir kvkk gizlilik sil hesap çerez"],
] as const;

const plain = (text: string) => text.toLocaleLowerCase("tr-TR").replace(/ı/g, "i")
  .normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g," ").trim();

export function SettingsSearch({ profile = false, memoryAvailable = false }: { profile?: boolean; memoryAvailable?: boolean }) {
  const [query, setQuery] = useState("");
  const id = useId();
  const [memoryVisible, setMemoryVisible] = useState(false);
  const terms = plain(query).split(" ").filter(Boolean);
  const results = terms.length ? preferences.filter(([target, title, words]) =>
    (target !== "ogretmen-notlari" || (profile ? memoryAvailable : memoryVisible)) &&
    terms.every(term => plain(title + " " + words).includes(term))) : [];
  return <div className={profile ? "cxm-profile-card" : "cp-set-group"} role="search" aria-label="Ayarları ara">
    <label className="flex min-h-11 items-center gap-2 rounded-2xl border border-current/15 px-3">
      <Search size={18} aria-hidden />
      <input type="search" value={query} maxLength={70} autoComplete="off" aria-label="Ayarlarda ara"
        className="min-h-11 min-w-0 flex-1 bg-transparent text-base" placeholder="Ayarlarda ara"
        aria-controls={id} onChange={event => {
          if (!profile) setMemoryVisible(Boolean(document.getElementById("ogretmen-notlari")));
          setQuery(event.target.value);
        }} />
    </label>
    <div id={id} aria-live="polite">
      {terms.length > 0 && !results.length && <p className="py-2 text-sm">Eşleşen ayar bulunamadı.</p>}
      {results.map(([target, title]) => <Link key={target} prefetch={false} className="flex min-h-11 items-center px-2"
        href={(profile ? "/ayarlar" : "") + "#" + target}
        onClick={event => {
          if (profile) return;
          const section = document.getElementById(target);
          if (!section) return;
          event.preventDefault();
          setQuery("");
          const control = section.querySelector<HTMLElement>('input:not(:disabled), button:not(:disabled), a[href]');
          control?.focus({preventScroll:true});
          requestAnimationFrame(() => section.scrollIntoView?.({block:"start"}));
        }}>{title}</Link>)}
    </div>
  </div>;
}
