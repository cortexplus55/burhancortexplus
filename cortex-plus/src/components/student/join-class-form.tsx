"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function JoinClassForm({ initialCode = "" }: { initialCode?: string }) {
  const router = useRouter();
  // Bağlantıyla gelen öğrenci kodu elle yazmıyor. `useSearchParams` bilerek
  // kullanılmadı: bu projede Suspense sınırı sayfayı boşaltıyor, o yüzden kod
  // sunucudan prop olarak geliyor.
  const [code, setCode] = useState(initialCode);
  const [loading, setLoading] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    try {
      const res = await fetch("/api/student/join-class", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code.trim() }),
      });
      const payload = await res.json().catch(() => ({}));
      if (res.status === 403 && payload.error === "teacher_student_limit") {
        toast.error(payload.message ?? "Sınıf dolu.");
        return;
      }
      if (!res.ok) {
        toast.error(
          payload.error === "not_found"
            ? "Katılım kodu bulunamadı."
            : "Katılım başarısız.",
        );
        return;
      }
      toast.success(
        payload.already
          ? "Zaten bu sınıftasın."
          : `${payload.classroomName ?? "Sınıf"}a katıldın.`,
      );
      setCode("");
      if (payload.classroomId) {
        router.push(`/siniflar/${payload.classroomId}`);
      } else {
        router.refresh();
      }
    } catch {
      toast.error("Bağlantı hatası.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} className="cs-pay-card space-y-3 p-4">
      <div className="space-y-2">
        <Label htmlFor="join-code">Katılım kodu</Label>
        <div className="v2-join-code" data-cells={/^[A-Z0-9]{0,6}$/.test(code) || undefined}>
          {/* One input keeps paste, keyboard navigation and screen readers intact. */}
          <span className="v2-code-cells" aria-hidden>
            {Array.from({ length: 6 }, (_, i) => (
              <span key={i} data-next={i === code.length || undefined} />
            ))}
          </span>
          <Input
            id="join-code"
            value={code}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            placeholder="Örn. A1B2C3"
            required
            minLength={4}
            className="h-10 uppercase placeholder:normal-case"
          />
        </div>
      </div>
      <Button type="submit" disabled={loading || code.trim().length < 4}>
        Gruba katıl
      </Button>
    </form>
  );
}
