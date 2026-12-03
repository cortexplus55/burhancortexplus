"use client";

import { useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { activatePromptVersion, toggleFeatureFlag } from "@/app/admin/actions";

/**
 * Bu satırlar eskiden shadcn bileşenleriyle çiziliyordu; yeni yönetim
 * kabuğunda o stiller yüklü değil ve kutular biçimsiz kalıyordu. Aynı işi
 * panelin kendi sınıflarıyla yapıyorlar.
 */

/** Bir özelliği herkese açıp kapatan anahtar. */
export function FeatureFlagRow({
  flagKey,
  label,
  description,
  enabled,
  locked = false,
  statusLabel,
  extra,
}: {
  flagKey: string;
  label: string;
  description: string;
  enabled: boolean;
  /** Kodun okumadığı eski bayrak: anahtar yanıltmasın. */
  locked?: boolean;
  statusLabel?: string;
  /** Açıklamanın altında ek denetim (ör. kişi bazlı açma düğmesi). */
  extra?: ReactNode;
}) {
  const [checked, setChecked] = useState(enabled);
  const [pending, startTransition] = useTransition();

  return (
    <tr>
      <td>
        <div className="font-medium">{label}</div>
        <div className="whitespace-normal text-xs text-[var(--adm-muted)]">{description}</div>
        {extra}
      </td>
      <td>
        {locked ? (
          <span className="adm-badge adm-badge--warn">{statusLabel ?? "Kod okumuyor"}</span>
        ) : (
          <span className={`adm-badge adm-badge--${checked ? "ok" : "mute"}`}>
            {checked ? "Açık" : "Kapalı"}
          </span>
        )}
      </td>
      <td className="text-xs text-[var(--adm-muted)]">{flagKey}</td>
      <td>
        <div className="flex justify-end">
          {locked ? (
            <span className="adm-badge adm-badge--mute">Salt okunur</span>
          ) : (
            <button
              type="button"
              className="adm-btn"
              disabled={pending}
              onClick={() => {
                const nextValue = !checked;
                setChecked(nextValue);
                startTransition(async () => {
                  const result = await toggleFeatureFlag(flagKey, nextValue);
                  if (result.ok) {
                    toast.success(nextValue ? "Özellik açıldı." : "Özellik kapatıldı.");
                  } else {
                    // Sunucu reddettiyse anahtarı eski hâline döndür; ekranda
                    // açık görünüp aslında kapalı kalması en kötüsü.
                    setChecked(!nextValue);
                    toast.error("Değiştirilemedi.");
                  }
                });
              }}
            >
              {pending ? "…" : checked ? "Kapat" : "Aç"}
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}

/** Bir AI talimatı sürümünü yayına alma. */
export function PromptActivate({ promptId, active }: { promptId: string; active: boolean }) {
  const [pending, startTransition] = useTransition();

  if (active) return <span className="adm-badge adm-badge--ok">Yayında</span>;

  return (
    <button
      type="button"
      className="adm-btn"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await activatePromptVersion(promptId);
          if (result.ok) toast.success(result.message ?? "Yayına alındı.");
          else toast.error(result.error ?? "Yapılamadı.");
        })
      }
    >
      {pending ? "…" : "Yayına al"}
    </button>
  );
}
