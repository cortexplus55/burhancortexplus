import { randomBytes } from "node:crypto";
import { notFound, redirect } from "next/navigation";
import { requireStudentArea } from "@/lib/auth/session";
import { examPrepHomeHref } from "@/lib/learning/exam-prep-hrefs";
import { restudyNodeHref, restudySequence, restudyToken } from "@/lib/learning/free-restudy";
import { loadRestudyNodes } from "@/lib/learning/restudy-nodes";
import { createServiceClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * "Yolu Yeniden Çalış (Ücretsiz)" ve "Tüm Yolu Baştan Çöz — Karışık Sıra (Ücretsiz)" (Faz 4, 19 Kasım 2026): bitmiş
 * adımlar kayıtlarından açılır (kredi, kullanım kaydı ve model çağrısı yok). `?sira=karisik` adımları her turda
 * yeni bir tohumla karıştırır; test ve doğru/yanlışın soru ve şık sırası da her açılışta karışır.
 */
export default async function PrepRestudyPage({
  params,
  searchParams,
}: {
  params: Promise<{ prepId: string }>;
  searchParams: Promise<{ sira?: string }>;
}) {
  const { prepId } = await params;
  const { sira } = await searchParams;
  const { supabase, user } = await requireStudentArea();
  const { data: prep } = await supabase.from("exam_preps").select("id").eq("id", prepId).eq("user_id", user.id).maybeSingle();
  if (!prep) notFound();
  // Hazırlık öğrencinin (yukarıda süzüldü); adımlar ve her bitmiş adımın kayıtlı gövdesi sunucu anahtarıyla okunur
  // (gövde sütunu tarayıcı rolüne kapalı). Gövdesi olmayan adım (atlanmış) ve yazılı deneme tura girmez; karışık tur
  // doğrudan çözülebilir ilk soru/testten başlar (`restudySequence`).
  const nodes = await loadRestudyNodes(createServiceClient(), { prepId, userId: user.id });
  const order = sira === "karisik" ? "mixed" : "path";
  const seed = randomBytes(6).toString("hex");
  const sequence = restudySequence(nodes, order, seed);
  if (!sequence.length) redirect(examPrepHomeHref(prepId));
  redirect(restudyNodeHref(prepId, sequence[0]!, restudyToken(order, seed)));
}
