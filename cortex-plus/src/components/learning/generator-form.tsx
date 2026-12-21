"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CreditGate } from "@/components/paywall/credit-gate";
import { STUDIO_GENERATION_NAME } from "@/lib/billing/free-reach";
import { useIsFounder } from "@/lib/student/student-shell-context";
import { cn } from "@/lib/utils";
import { deckFailureMessage, useDeckRequest } from "@/components/learning/studio/use-deck-request";

export function GeneratorForm({
  endpoint,
  userId,
  fieldLabel,
  placeholder,
  submitLabel,
  creditCost,
  returnPath,
  buildBody,
  extraFields,
  variant = "default",
}: {
  endpoint: string;
  userId?: string;
  fieldLabel: string;
  placeholder: string;
  submitLabel: string;
  creditCost: number | null;
  returnPath: string;
  buildBody: (value: string, extras: Record<string, string>) => Record<string, unknown>;
  extraFields?: { name: string; label: string; type: "number"; defaultValue: string }[];
  variant?: "default" | "parity";
}) {
  const router = useRouter();
  const founder = useIsFounder();
  const [value, setValue] = useState("");
  const [extras, setExtras] = useState<Record<string, string>>(
    Object.fromEntries(
      (extraFields ?? []).map((field) => [field.name, field.defaultValue]),
    ),
  );
  const [loading, setLoading] = useState(false);
  const [paywall, setPaywall] = useState(false);

  const isParity = variant === "parity";
  const prepareDeck = useDeckRequest(userId);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    try {
      const body = buildBody(value, extras);
      const deck = endpoint === "/api/learning/flashcards/generate" ? prepareDeck(body) : null;
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(deck?.body ?? body),
      });

      if (res.status === 402) {
        setPaywall(true);
        return;
      }

      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        const code = payload.code ?? payload.error;
        deck?.fail(code);
        toast.error((deck && deckFailureMessage(code, "kart")) ?? payload.error ?? "İşlem tamamlanamadı.");
        return;
      }

      if (deck && (!payload.setId || !Array.isArray(payload.cards) || payload.cards.length !== body.count)) {
        toast.error(deckFailureMessage("incomplete_response", "kart"));
        return;
      }
      deck?.finish();
      toast.success("Hazır! İçeriğin kaydedildi.");
      setValue("");
      router.refresh();
    } catch {
      toast.error("Bağlantı hatası. Lütfen tekrar deneyin.");
    } finally {
      setLoading(false);
    }
  }

  const inputClass = isParity
    ? "border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] text-[var(--cs-text)] placeholder:text-[var(--cs-muted)] focus-visible:border-[var(--cs-primary)] focus-visible:ring-[var(--cs-primary)]/30"
    : undefined;

  const labelClass = isParity ? "text-[var(--cs-muted)]" : undefined;

  return (
    <>
      <form
        onSubmit={submit}
        className={cn(
          "grid max-w-2xl gap-3",
          extraFields?.length ? "sm:grid-cols-2" : "sm:grid-cols-[1fr_auto]",
        )}
      >
        <div className={cn("space-y-2", extraFields?.length && "sm:col-span-2")}>
          <Label htmlFor="generator-topic" className={labelClass}>
            {fieldLabel}
          </Label>
          <Input
            id="generator-topic"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder={placeholder}
            required
            minLength={3}
            className={inputClass}
            disabled={loading}
          />
        </div>

        {extraFields?.map((field) => (
          <div key={field.name} className="space-y-2">
            <Label htmlFor={`generator-${field.name}`} className={labelClass}>
              {field.label}
            </Label>
            <Input
              id={`generator-${field.name}`}
              type={field.type}
              value={extras[field.name] ?? ""}
              onChange={(event) =>
                setExtras((prev) => ({ ...prev, [field.name]: event.target.value }))
              }
              className={cn("w-full sm:w-28", inputClass)}
              disabled={loading}
            />
          </div>
        ))}

        <div className="flex items-end">
          {isParity ? (
            <button
              type="submit"
              disabled={loading || value.trim().length < 3}
              className="cs-btn-primary h-10 w-full rounded-full px-6 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
            >
              {loading ? "Üretiliyor…" : submitLabel}
            </button>
          ) : (
            <Button type="submit" disabled={loading || value.trim().length < 3}>
              {loading ? "Üretiliyor…" : submitLabel}
            </Button>
          )}
        </div>

        {loading && isParity ? (
          <div
            className="h-1 overflow-hidden rounded-full bg-white/10 sm:col-span-2"
            aria-hidden
          >
            <div className="cs-learning-shimmer h-full w-1/3 rounded-full bg-amber-400/60" />
          </div>
        ) : null}

        {creditCost !== null && !founder ? (
          <p
            className={cn(
              "text-xs sm:col-span-2",
              isParity ? "text-[var(--cs-muted)]" : "text-muted-foreground",
            )}
          >
            Başarısız olursa hakkından düşülmez.
          </p>
        ) : null}
      </form>

      <CreditGate
        open={paywall}
        onOpenChange={setPaywall}
        message="Kullanım hakkın doldu."
        // Test ve kart üretimi ders sayacına düşer: ücretsiz hesapta kapı Plus cümlesini yazar (11 Kasım 2026 akşamı).
        meter="lesson"
        actionLabel={STUDIO_GENERATION_NAME}
        returnPath={returnPath}
      />
    </>
  );
}
