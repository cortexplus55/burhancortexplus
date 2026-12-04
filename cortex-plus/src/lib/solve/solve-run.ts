import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isQuotaExhaustedError, openaiClient, providerQuotaLive } from "@/lib/ai/openai-client";
import { reasoningEffortFor } from "@/lib/ai/model-params";
import { PROVIDER_UNAVAILABLE_CODE, PROVIDER_UNAVAILABLE_LINE } from "@/lib/learning/provider-unavailable";
import type { ChatCompletionContentPart } from "openai/resources/chat/completions";
import { env, type ActionCode } from "@/lib/env";
import { contentModel } from "@/lib/ai/model-router";
import { withGenerationSlot } from "@/lib/ai/generation-slots";
import { visionImage } from "@/lib/ai/vision";
import { isPremiumUser } from "@/lib/billing/entitlements";
import {
  INSUFFICIENT_CREDITS_CODE,
  commitCredits,
  creditShortfallExtras,
  recordUsage,
  refundCredits,
  refusalCode,
  reserveCredits,
  type CreditShortfall,
  type ReservationResult,
} from "@/lib/credits/service";
import { PHOTO_ABUSE_CODE, PHOTO_ABUSE_MESSAGE, recordUnreadablePhoto } from "@/lib/billing/photo-abuse-guard";
import { SPEND_CAP_CODE, SPEND_CAP_MESSAGE } from "@/lib/billing/spend-breaker-copy";
import { claimPrepaidQuestion, insufficientMessage, refundPrepaidQuestion } from "@/lib/solve/solve-batch";
import { questionSolveCredits } from "@/lib/solve/multi-question";
import { SOLVE_INCOMPLETE_TEXT, SOLVE_UNREADABLE_PHOTO } from "@/lib/solve/solve-image";
import { fastAllowedFor } from "@/lib/learning/fast-access";
import { studentPedagogyBlock, withStudentProfile } from "@/lib/learning/student-pedagogy";
import { billedModel, fastTier } from "@/lib/learning/teacher-tier";
import { parseModelJson } from "@/lib/learning/teaching-standards";
import {
  ADVOCATE_SYSTEM,
  RECONCILE_SYSTEM,
  SOLVER_SYSTEM,
  advocateUserText,
  answersAgree,
  parseSolution,
  quickFrom,
  reconcileUserText,
  solutionIssues,
  solverUserText,
  type QuickAnswer,
  type Solution,
} from "@/lib/solve/question-solver";
import {
  CHECK_USER_LINE,
  checkActive,
  parseStudentWork,
  studentWorkSideSystem,
  studentWorkSolverSystem,
  withStudentCheck,
  type StudentWorkMode,
  type StudentWorkRead,
} from "@/lib/solve/student-work";

/*
  Soru çözücünün sunucu akışı (25 Ekim 2026, sıfır-hata). Sıra:
  1. Ücret (3 Aralık 2026, Merkezi Kredi): soru başına 2 Kredi (`IMAGE_SOLUTION`, tek kaynak `config.ts`); fotoğraf da
     yazılı soru da. Paket kilidi ve ücretsiz sayaç yok, kredisi yeten herkes çözer. Tek soru: ayırma → (çözüm gelince)
     kesinleşme / (gelmezse) iade. Çok sorulu sayfada öğrenci önce onaylar (`solve-batch.ts`): kredi onayda soru başına
     düşer, çözücü yeniden kesmez (`prepaid`), çözülemeyen sorunun kredisi iade edilir. İpucu Modu çözüme dahil (0 ek).
  2. İki bağımsız luna çağrısı aynı anda, farklı açı: analitik adım adım + şeytanın avukatı / şık eleyici.
     İkisi de görseli `detail: "high"` ile okur; çözmeden önce soruyu birebir döker.
  3. Cevaplar tutar ve kod hesabı doğrularsa o çözüm gider (çift sağlama). Tutmazsa ya da işlemde çelişki
     varsa hakem (gpt-4.1) soruyu baştan kendisi çözer — ilk tahmin gösterilmez.
  4. Çift sağlama tuttuysa denetçi arkadan bakar; yanlış derse çözüm "düzeltildi" olarak güncellenir.
  Okunamayan fotoğraf ücret almaz.
  5. El yazısı çözüm kontrolü (21 Kasım 2026, `teacher.v2`, `input.work`): analitik çağrı öğrencinin satırlarını ayrı
     okur ve denetler; satırlar modelsiz adım denetiminden geçer ve kesinleşen cevapla karşılaştırılır. Çağrı sayısı ve
     ücret aynı; çözüm olayı `solution.check` taşır, ekran doğru cevabı "Doğrusunu göster"e kadar gizler.
*/

export type SolveStatus = "checked" | "uncertain";
export type SolveEvent =
  | { type: "stage"; stage: "solving" | "checking" | "verifying" }
  /** agreed: iki bağımsız çözüm aynı cevabı verdi (false: uzlaştırıldı; ekran "aynı sonucu verdi" demez). */
  | { type: "solution"; solution: Solution; status: SolveStatus; ms: number; agreed?: boolean }
  /** Denetim bitti. `confirmed`: denetçi açıkça onayladı; yoksa (çağrı düştü, ya da itiraz edip düzeltme aynı
      cevabı verdi) ekran "denetim aynı sonucu verdi" demez. */
  | { type: "verified"; ms: number; confirmed: boolean }
  | { type: "revised"; solution: Solution; note: string; ms: number }
  /** Yetersiz kredide (402 `INSUFFICIENT_CREDITS`) gereken, mevcut ve eksik kredi de gelir. */
  | ({ type: "error"; code: string; message: string; status: number } & Partial<CreditShortfall>)
  | { type: "done"; ms: number }
  /** Sohbetten çözüldüyse: çözüm bu sohbete yazıldı (route, `solve-chat-save.ts`). */
  | { type: "saved"; conversationId: string; messageId: string }
  /** Hazırlıktan açıldıysa: tekrar listesine eklenebilecek sorunun imzalı belirteci (`solve-review.ts`). */
  | { type: "reviewable"; token: string };

export type SolveInput = {
  service: SupabaseClient;
  userId: string;
  /** data:image/...;base64 — yoksa yazılı soru. */
  imageDataUrl?: string;
  text?: string;
  idempotencyKey: string;
  /**
   * El yazısı çözüm kontrolü (21 Kasım 2026, `teacher.v2`; route bayrağa ve isteğe göre seçer). "off" ya da verilmezse
   * bugünkü çözücü: istemler ve olaylar bayt bayt aynı. "auto"/"check": analitik çağrı öğrencinin satırlarını da okur
   * ve denetler, öbür çağrılar satırlara bakmaz; çağrı sayısı değişmez.
   */
  work?: StudentWorkMode;
  /**
   * Çok sorulu sayfanın onaylı sorusu (3 Aralık 2026): kredisi onayda düştü (`/api/ai/solve/confirm`); çözücü yeniden
   * kesmez, çözüm gelmezse yalnız bu sorunun kredisini iade eder.
   */
  prepaid?: { batchId: string; question: string };
};

const VERIFY_SYSTEM =
  "Bu bir denetim isteğidir. Bir öğretmenin sınav sorusuna yazdığı çözüm veriliyor; görev soruyu baştan " +
  "anlatmak değil, cevabın doğru olup olmadığına karar vermektir. Soruyu (görseldeki ya da metindeki) kendin dikkatle " +
  "çöz ve verilen cevapla karşılaştır. Okunuş kâğıttakiyle aynı mı, işlemler doğru mu, şıklı soruda doğru şık mı, " +
  "tersine sağlama tutuyor mu, olumsuz/kritik kelime (değildir, yanlıştır, ulaşılamaz) atlanmış mı? " +
  "Görselde birden çok soru varsa yalnız çözümde yazılı olan soruya bak; öbür soruları çözme. " +
  'Yalnız JSON: {"approved":true|false,"issue":"yanlışsa bir cümle: neyin yanlış olduğu ve doğrusu"}';

const VERIFY_DEADLINE_MS = 40_000;

function userContent(input: SolveInput, text: string): ChatCompletionContentPart[] | string {
  if (!input.imageDataUrl) return `${text}\n\nSORU:\n${input.text ?? ""}`;
  return [
    { type: "text", text: input.text ? `${text}\nÖğrencinin notu: ${input.text.slice(0, 1500)}` : text },
    { type: "image_url", image_url: visionImage(input.imageDataUrl) },
  ];
}

/** Ayırma reddinin öğrenciye görünen metni: yetersiz kredide kesin rakamla (gereken / mevcut). */
export function solveRefusalMessage(result: Extract<ReservationResult, { ok: false }>): string {
  if (result.refusal?.kind === "spend_cap") return SPEND_CAP_MESSAGE;
  if (result.refusal?.kind === "photo_abuse") return PHOTO_ABUSE_MESSAGE;
  if (result.reason === "insufficient_credits") {
    return insufficientMessage(result.required ?? questionSolveCredits(1), result.available ?? 0);
  }
  return "Bu soru şu an çözülüyor; birkaç saniye sonra yeniden dene.";
}

type SolveCharge =
  | { ok: true; reservationId: string | null; settle: (commit: boolean) => Promise<void> }
  | { ok: false; event: Extract<SolveEvent, { type: "error" }> };

/** Sorunun kredisi: tek soruda ayırma, onaylı çok sorulu sayfada onayda düşen kesinti. */
async function openSolveCharge(input: SolveInput, image: boolean): Promise<SolveCharge> {
  const { service, userId } = input;
  if (input.prepaid) {
    const claim = await claimPrepaidQuestion(service, userId, { ...input.prepaid, photo: image });
    if (claim.ok) {
      return {
        ok: true,
        reservationId: null,
        // Çözüm geldi: kredi onayda düşmüştü, yapılacak bir şey yok. Gelmedi: yalnız bu sorunun kredisi iade.
        settle: async (commit) => {
          if (!commit) await refundPrepaidQuestion(service, userId, claim.key, "solve_failed");
        },
      };
    }
    if (claim.reason === "settled") {
      return {
        ok: false,
        event: {
          type: "error",
          code: "solve_question_settled",
          message: "Bu sorunun kredisi iade edildi. Yeniden çözmek için soruyu yeniden iste.",
          status: 409,
        },
      };
    }
    if (claim.reason === "insufficient") {
      return {
        ok: false,
        event: {
          type: "error",
          code: INSUFFICIENT_CREDITS_CODE,
          message: insufficientMessage(claim.required, claim.available),
          status: 402,
          ...creditShortfallExtras(claim),
        },
      };
    }
    if (claim.reason === "spend_cap" || claim.reason === "photo_abuse") {
      return {
        ok: false,
        event: {
          type: "error",
          code: claim.reason === "spend_cap" ? SPEND_CAP_CODE : PHOTO_ABUSE_CODE,
          message: claim.reason === "spend_cap" ? SPEND_CAP_MESSAGE : PHOTO_ABUSE_MESSAGE,
          status: 402,
        },
      };
    }
    return {
      ok: false,
      event: { type: "error", code: "credit_error", message: "Kredi şu an düşülemedi. Kredin düşmedi; yeniden dene.", status: 503 },
    };
  }
  const reservation = await reserveCredits(service, userId, "IMAGE_SOLUTION", input.idempotencyKey, 1, {
    metadata: { source: image ? "photo" : "text" },
  });
  if (!reservation.ok) {
    return {
      ok: false,
      event: {
        type: "error",
        code: refusalCode(reservation),
        message: solveRefusalMessage(reservation),
        status: reservation.reason === "insufficient_credits" ? 402 : 409,
        ...creditShortfallExtras(reservation),
      },
    };
  }
  const reservationId = reservation.reservationId;
  return {
    ok: true,
    reservationId,
    settle: async (commit) => {
      await (commit ? commitCredits(service, reservationId) : refundCredits(service, reservationId)).catch(() => undefined);
    },
  };
}

function sameAnswer(a: Solution, b: Solution): boolean {
  if (a.kind === "mcq" || b.kind === "mcq") return a.answer.letter === b.answer.letter;
  return (a.answer.value ?? a.answer.text) === (b.answer.value ?? b.answer.text);
}

/** Bir çözümü uçtan uca yürütür; olayları `emit` ile sırayla verir. */
export async function runSolve(input: SolveInput, send: (event: SolveEvent) => void): Promise<void> {
  const started = Date.now();
  const elapsed = () => Date.now() - started;
  const { service, userId } = input;
  const image = Boolean(input.imageDataUrl);
  const work: StudentWorkMode = input.work ?? "off";
  // El yazısı çözüm kontrolü (21 Kasım 2026): kontrol açıksa çözüm ve düzeltme olayı öğrencinin satırlarının
  // kontrolünü taşır; kontrol kesinleşen cevaba göre her olayda yeniden kurulur (denetim cevabı değiştirebilir).
  let studentRead: StudentWorkRead | null = null;
  let checking = false;
  const emit = (event: SolveEvent) => {
    if (!checking || (event.type !== "solution" && event.type !== "revised")) {
      send(event);
      return;
    }
    const solution = withStudentCheck(event.solution, studentRead);
    if (event.type === "solution") {
      const check = solution.studentCheck!;
      console.info("solve_student_check", {
        mode: work,
        image,
        state: check.state,
        lines: check.lines.length,
        firstErrorLine: check.firstError?.line ?? null,
        firstErrorKind: check.firstError?.kind ?? null,
        result: check.result,
      });
    }
    send({ ...event, solution });
  };

  const premium = await isPremiumUser(service, userId);
  // 3 Aralık 2026 (Merkezi Kredi): fotoğraf da yazılı soru da soru başına 2 Kredi. Okunmayan fotoğraf ve gelmeyen
  // çözüm iade edilir.
  const actionCode: ActionCode = "IMAGE_SOLUTION";
  const charge = await openSolveCharge(input, image);
  if (!charge.ok) {
    emit(charge.event);
    return;
  }
  const reservationId = charge.reservationId;
  let settled = false;
  const settle = async (commit: boolean) => {
    if (settled) return;
    settled = true;
    await charge.settle(commit).catch(() => undefined);
  };

  const openai = openaiClient({ apiKey: env.OPENAI_API_KEY, timeout: 45_000, maxRetries: 1 });
  const profileLoad = studentPedagogyBlock(service, userId, "solve");
  const tier = fastTier(premium && (await fastAllowedFor(service, userId)));
  const profile = await profileLoad;
  // Profil çözümün anlatımını değiştirir (çözen ve uzlaştıran); hızlı cevap ve denetçi cevabın kendisine bakar.
  // Satır okuma açıkken (21 Kasım 2026) analitik çözücü öğrencinin satırlarını da okuyup denetler; şık eleyici, hakem
  // ve denetçi satırlara bakmaz. "off"ta istemler bugünküyle aynı.
  const side = (system: string) => (work === "off" ? system : studentWorkSideSystem(system));
  const solverSystem = withStudentProfile(work === "off" ? SOLVER_SYSTEM : studentWorkSolverSystem(SOLVER_SYSTEM, work), profile);
  const advocateSystem = withStudentProfile(side(ADVOCATE_SYSTEM), profile);
  const reconcileSystem = withStudentProfile(side(RECONCILE_SYSTEM), profile);
  const verifySystem = side(VERIFY_SYSTEM);
  const solverText = work === "check" ? `${solverUserText()}\n${CHECK_USER_LINE}` : solverUserText();
  const ask = async (
    system: string,
    text: string,
    options: { effort?: "low" | "medium"; model?: string } = {},
  ): Promise<unknown> => {
    const model = options.model ?? contentModel();
    const luna = model === contentModel();
    const response = await openai.chat.completions.create({
      model,
      response_format: { type: "json_object" },
      ...(luna ? tier : {}),
      ...(luna ? reasoningEffortFor(model, options.effort) : {}),
      messages: [
        { role: "system", content: system },
        { role: "user", content: userContent(input, text) },
      ],
    });
    void recordUsage(service, {
      userId,
      actionCode,
      model: billedModel(model, response.service_tier),
      tokensIn: response.usage?.prompt_tokens ?? 0,
      tokensOut: response.usage?.completion_tokens ?? 0,
      reservationId,
    }).catch(() => undefined);
    return parseModelJson(response.choices[0]?.message?.content ?? "");
  };

  try {
    await withGenerationSlot(
      "student",
      async () => {
        emit({ type: "stage", stage: "solving" });
        const [rawSolution, rawAdvocate] = await Promise.all([
          ask(solverSystem, solverText, { effort: "low" }),
          ask(advocateSystem, advocateUserText(), { effort: "low" }).catch(() => null),
        ]);
        let solverRaw: unknown = rawSolution;
        let solution = parseSolution(rawSolution);
        if (!solution) {
          solverRaw = await ask(solverSystem, solverText, { effort: "low" });
          solution = parseSolution(solverRaw);
        }
        if (!solution) {
          await settle(false);
          emit({ type: "error", code: "generation_failed", message: "Çözüm bu sefer gelmedi. Kredin düşmedi. Yeniden dene.", status: 502 });
          return;
        }
        if (!solution.readable) {
          await settle(false);
          // Lansman zırhı (5 Kasım 2026): iade dürüst kalır, ama günde 3 okunamayan fotoğraftan sonra ücretsiz hesabın
          // fotoğraf denemesi durur (photo-abuse-guard) — bozuk fotoğrafla sonsuz görüntü çağrısı yaptırılamasın.
          if (image) await recordUnreadablePhoto(userId);
          // Yazılı soruda fotoğraf uyarısı gösterilmez (30 Kasım 2026): "x kaçtır?" gibi eksik soru "Fotoğrafın bir kısmı
          // okunmuyor" diyordu; öğrenci fotoğraf göndermemişti.
          emit({
            type: "error",
            code: image ? "unreadable" : "incomplete_text",
            message: image ? SOLVE_UNREADABLE_PHOTO : SOLVE_INCOMPLETE_TEXT,
            status: 422,
          });
          return;
        }
        if (work !== "off") {
          // Aynı analitik çağrının çıktısı: öğrencinin satırları ayrı alanda (ek çağrı yok).
          studentRead = parseStudentWork(solverRaw);
          checking = checkActive(work, studentRead);
        }
        const advocate = parseSolution(rawAdvocate);
        const quick: QuickAnswer = quickFrom(rawAdvocate);
        let issues = [
          ...solutionIssues(solution),
          ...(advocate?.readable ? solutionIssues(advocate) : []),
        ];
        let status: SolveStatus = "checked";
        const agreed = answersAgree(solution, quick) && !issues.length;
        if (!agreed) {
          // Hakem bitmeden ilk tahmini gösterme: iki açı çelişiyorsa gpt-4.1 soruyu baştan çözer.
          emit({ type: "stage", stage: "checking" });
          const reconciled = await ask(reconcileSystem, reconcileUserText(solution, quick, issues, advocate), {
            effort: "medium",
            model: env.OPENAI_ADVANCED_MODEL,
          }).catch(() => null);
          const next = parseSolution(reconciled);
          const sure = (reconciled as { sure?: unknown } | null)?.sure !== false;
          if (next?.readable) {
            solution = next;
            issues = solutionIssues(next);
          }
          status = next && sure && !issues.length ? "checked" : "uncertain";
        }
        emit({ type: "solution", solution, status, ms: elapsed(), agreed });
        await settle(true);

        if (!agreed || elapsed() > VERIFY_DEADLINE_MS) return;
        emit({ type: "stage", stage: "verifying" });
        const verdict = (await ask(verifySystem, `ÇÖZÜM (JSON):\n${JSON.stringify(solution)}`, {
          model: env.OPENAI_ADVANCED_MODEL,
        }).catch(() => null)) as { approved?: unknown; issue?: unknown } | null;
        if (!verdict || verdict.approved !== false) {
          emit({ type: "verified", ms: elapsed(), confirmed: verdict?.approved === true });
          return;
        }
        const issue = typeof verdict.issue === "string" ? verdict.issue.slice(0, 400) : "";
        const fixed = parseSolution(
          await ask(reconcileSystem, reconcileUserText(solution, quick, issue ? [`Denetçi: ${issue}`] : [], advocate), {
            effort: "medium",
            model: env.OPENAI_ADVANCED_MODEL,
          }).catch(() => null),
        );
        if (fixed?.readable && !solutionIssues(fixed).length && !sameAnswer(fixed, solution)) {
          emit({ type: "revised", solution: fixed, note: issue, ms: elapsed() });
        } else {
          emit({ type: "verified", ms: elapsed(), confirmed: false });
        }
      },
      () => {
        emit({ type: "error", code: "generation_busy", message: "Şu an yoğunluk var; birkaç saniye sonra yeniden dene.", status: 503 });
      },
    );
  } catch (error) {
    console.warn("solve_failed", { cause: error instanceof Error ? error.message.slice(0, 160) : "unknown", image });
    await settle(false);
    // Sağlayıcının hesabı yanıt vermiyorsa (kredisi bitti) hemen yeniden denemek işe yaramaz: açıkça söylenir (4 Aralık 2026).
    if (isQuotaExhaustedError(error) || providerQuotaLive()) {
      emit({ type: "error", code: PROVIDER_UNAVAILABLE_CODE, message: PROVIDER_UNAVAILABLE_LINE, status: 503 });
    } else {
      emit({ type: "error", code: "generation_failed", message: "Çözüm bu sefer gelmedi. Kredin düşmedi. Yeniden dene.", status: 502 });
    }
  } finally {
    if (!settled) await settle(false);
    emit({ type: "done", ms: elapsed() });
  }
}
