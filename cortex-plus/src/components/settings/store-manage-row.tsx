"use client";

import { useEffect, useState } from "react";
import { ExternalAnchor } from "@/components/ui/external-anchor";
import { storeManageUrl } from "@/lib/billing/store-products";
import { STORE_MANAGE_COPY } from "@/lib/billing/store-manage-copy";

type Store = "app_store" | "play_store" | "unknown";

/**
 * Mağaza aboneliği olan öğrenciye "Aboneliği mağazada yönet" (M1, 17 Aralık 2026). Mağaza aboneliği web'den
 * yenilenmez ve iptal edilmez; yenileme, iptal ve iade mağazadadır. Sayfanın sorgu bütçesine girmez: bilgi açılınca
 * abonelik ucundan okunur; mağaza aboneliği yoksa ya da uç düşerse hiçbir şey çizilmez.
 */
export function StoreManageRow() {
  const [store, setStore] = useState<Store | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/payments/subscription", { credentials: "same-origin" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { subscription?: { store?: Store | null } | null } | null) => {
        const value = body?.subscription?.store;
        if (alive && (value === "app_store" || value === "play_store" || value === "unknown")) setStore(value);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  if (!store) return null;
  const links =
    store === "app_store"
      ? [{ href: storeManageUrl("ios"), label: STORE_MANAGE_COPY.title }]
      : store === "play_store"
        ? [{ href: storeManageUrl("android"), label: STORE_MANAGE_COPY.title }]
        : [
            { href: storeManageUrl("ios"), label: STORE_MANAGE_COPY.appStore },
            { href: storeManageUrl("android"), label: STORE_MANAGE_COPY.playStore },
          ];

  return (
    <div className="cp-settings-store" data-store-manage={store}>
      <p className="cp-settings-store-note">{STORE_MANAGE_COPY.note}</p>
      <div className="cp-settings-store-links">
        {links.map((link) => (
          <ExternalAnchor key={link.href} href={link.href} className="cp-settings-store-link" icon iconClassName="inline size-4">
            {link.label}
          </ExternalAnchor>
        ))}
      </div>
    </div>
  );
}
