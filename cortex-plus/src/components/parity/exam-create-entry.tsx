"use client";

import { useState } from "react";
import { ExamCreateChat } from "@/components/parity/exam-create-chat";
import { CtaArrow } from "@/components/ui/cta-arrow";
import { setExamWizardDraftOwner } from "@/lib/learning/exam-wizard-draft";
import { ExamCreateWizard } from "@/components/parity/exam-create-wizard";

/**
 * Kurulumun iki yolu var: materyali olan öğrenci sihirbazdan geçer, olmayan
 * sohbetle kurar. Varsayılan sihirbaz — öğrencinin çoğu elinde bir ders notuyla
 * geliyor ve boş bir sohbet kutusu "ne yazacağım" duraksamasına yol açıyordu.
 */
export function ExamCreateEntry({
  firstSetup = null,
  initialDocumentId = null,
  recentSubjects = [],
  initialSubject = null,
  initialPrompt = null,
  prepLimitReached = false,
  gradeLevel = null,
  profileGoal = null,
  userId = null,
}: {
  /** Kayıttaki hedef metni; sihirbazda sınav türünü önceden seçer. */
  profileGoal?: string | null;
  /** Taslak anahtarı bu hesaba bağlanır. */
  userId?: string | null;
  initialDocumentId?: string | null;
  firstSetup?: { subject: string; curriculum: boolean } | null;
  gradeLevel?: string | null;
  recentSubjects?: string[];
  /** Katalog kartından gelen ders (Müfredatım / Resmî sınavlar). */
  initialSubject?: string | null;
  /** Katalog kartından gelen ilk mesaj; sohbetle kurulum açılır. */
  initialPrompt?: string | null;
  /** Ücretsiz hesabın tek hazırlık hakkı dolu (3 Ekim 2026). */
  prepLimitReached?: boolean;
}) {
  setExamWizardDraftOwner(userId);
  const [mode, setMode] = useState<"wizard" | "chat">(
    initialPrompt && !initialDocumentId ? "chat" : "wizard",
  );
  // 19 Ekim 2026: sihirbazdan "Belgem yok" ile gelince ders, tarih ve hedef taşınır; sohbet bunları
  // yeniden sormuyordu ama sorduğunu sanıyordu ("sonra tarihi seçip"), eski belgeleri de listeliyordu.
  const [picked, setPicked] = useState<{ subject: string; examDate: string; target: number; prompt?: string } | null>(null);

  if (mode === "chat") {
    return (
      <>
        <button
          type="button"
          className="apw-back"
          onClick={() => setMode("wizard")}
        >
          <CtaArrow direction="back" />
          Adım adım kuruluma dön
        </button>
        <ExamCreateChat
          key={userId}
          initialDocumentId={initialDocumentId}
          recentSubjects={recentSubjects}
          initialSubject={picked?.subject || initialSubject}
          initialPrompt={picked?.prompt ?? initialPrompt}
          // Hazır müfredat seçimi (29 Ekim 2026) ve sohbetin "Bu Konudan Ders Yolu Oluştur ve Aç" kartı (`?istem=`,
          // 30 Kasım 2026): dolu istem kendiliğinden gönderilir; öğrenci ikinci kez "Gönder"e basmaz.
          autoStart={picked ? Boolean(picked.prompt) : Boolean(initialPrompt)}
          initialExamDate={picked?.examDate || undefined}
          initialTarget={picked?.target}
          topicOnly={Boolean(picked)}
          prepLimitReached={prepLimitReached}
        />
      </>
    );
  }

  return (
    <ExamCreateWizard
      firstSetup={firstSetup}
      key={userId}
      initialDocumentId={initialDocumentId}
      recentSubjects={recentSubjects}
      onUseChat={(choice) => {
        setPicked(choice);
        setMode("chat");
      }}
      prepLimitReached={prepLimitReached}
      gradeLevel={gradeLevel}
      profileGoal={profileGoal}
    />
  );
}
