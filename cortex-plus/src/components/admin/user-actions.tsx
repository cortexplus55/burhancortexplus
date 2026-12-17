"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { adjustCredits, setUserRole, setUserSuspended } from "@/app/admin/actions";

/**
 * Bir kullanıcı satırındaki işlemler: kredi ekle/düş ve yetki değiştir.
 *
 * Kredi kutusu tek alan ve işaretli sayı kabul ediyor (50 ekler, -50 düşer).
 * İki ayrı düğme yerine bunun seçilmesinin sebebi hata payı: "ekle" ve "düş"
 * yan yana dururken yanlışına basmak kolay, eksi işareti ise bilinçli bir
 * hareket.
 */
export function UserActions({
  userId,
  isAdmin,
  isTeacher,
  isSelf,
  isSuspended = false,
  canManageAdmins = false,
}: {
  userId: string;
  isAdmin: boolean;
  isTeacher: boolean;
  /** Kendi satırında yöneticiliği geri alma ve askıya alma düğmeleri kapalı. */
  isSelf: boolean;
  /** Plan 4.1 (18 Ekim 2026): askıdaki hesap giriş yapamaz, verisi durur. */
  isSuspended?: boolean;
  /** Yönetici yap / geri al yalnız kurucuya (6 Kasım 2026); sunucu da checkFounderActor ile ister. */
  canManageAdmins?: boolean;
}) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  // G2: istek kimliği bir kez üretilir; çift tıklama aynı krediyi iki kez yazmaz. Başarıdan sonra yenilenir.
  const requestId = useRef<string>(crypto.randomUUID());
  const [pending, startTransition] = useTransition();

  function run(fn: () => Promise<{ ok: boolean; error?: string; message?: string }>) {
    startTransition(async () => {
      const result = await fn();
      if (result.ok) toast.success(result.message ?? "Tamamlandı.");
      else toast.error(result.error ?? "İşlem yapılamadı.");
    });
  }

  const delta = Number(amount);
  const creditReady = Number.isInteger(delta) && delta !== 0 && note.trim().length >= 3;

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <input
        type="number"
        inputMode="numeric"
        value={amount}
        onChange={(event) => setAmount(event.target.value)}
        placeholder="±kredi"
        aria-label="Eklenecek kredi (düşmek için başına eksi koy)"
        className="adm-input w-24"
      />
      <input
        type="text"
        maxLength={200}
        value={note}
        onChange={(event) => setNote(event.target.value)}
        placeholder="Not (zorunlu)"
        aria-label="Kredi düzeltmesinin notu (zorunlu)"
        className="adm-input w-40"
      />
      <button
        type="button"
        className="adm-btn"
        disabled={pending || !creditReady}
        onClick={() =>
          run(async () => {
            const result = await adjustCredits({ userId, delta, reason: note.trim(), requestId: requestId.current });
            if (result.ok) {
              setAmount("");
              setNote("");
              requestId.current = crypto.randomUUID();
            }
            return result;
          })
        }
      >
        Uygula
      </button>

      <button
        type="button"
        className="adm-btn"
        disabled={pending}
        onClick={() => run(() => setUserRole({ userId, role: "teacher", grant: !isTeacher }))}
      >
        {isTeacher ? "Öğretmenliği al" : "Öğretmen yap"}
      </button>

      {canManageAdmins ? <button
        type="button"
        className={`adm-btn${isAdmin ? " adm-btn--danger" : ""}`}
        disabled={pending || (isAdmin && isSelf)}
        title={
          isAdmin && isSelf
            ? "Kendi yöneticiliğini geri alamazsın; panele giriş kapanır."
            : undefined
        }
        onClick={() => run(() => setUserRole({ userId, role: "admin", grant: !isAdmin }))}
      >
        {isAdmin ? "Yöneticiliği al" : "Yönetici yap"}
      </button> : null}

      <button
        type="button"
        className={`adm-btn${isSuspended ? "" : " adm-btn--danger"}`}
        disabled={pending || isSelf}
        title={isSelf ? "Kendi hesabını askıya alamazsın." : undefined}
        onClick={() => run(() => setUserSuspended({ userId, suspend: !isSuspended }))}
      >
        {isSuspended ? "Askıyı kaldır" : "Askıya al"}
      </button>
    </div>
  );
}
