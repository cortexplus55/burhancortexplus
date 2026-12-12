/**
 * Hazırlık Motoru Aşama 2 (12 Aralık 2026): mevcut yol adımlarının kalıcı anahtarını (`exam_prep_nodes.step_key`)
 * doldurur. Yalnız anahtarı BOŞ satırlara yazar; dolu satıra, durum ve sıraya dokunmaz. Anahtarı olmayan (uyarlamalı,
 * öğrencinin eklediği, eski) adım boş kalır. Göç `20261212130000_step_keys.sql` canlıda değilse çalışmaz.
 *
 *   npx tsx --conditions=react-server scripts/backfill-step-keys.ts              # kuru koşu: ne yazacağını sayar
 *   STEP_KEYS_ONAY=evet npx tsx --conditions=react-server scripts/backfill-step-keys.ts --apply
 *
 * Ortam: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY (`.env.local`). Yalnız `dgjfyewgrukglsehyntc` projesinde koşar.
 * Eşleştirme bu sütuna bağlı değildir (yeniden planlama anahtarı `session_meta`'dan hesaplar); sütun Aşama 3'ün
 * öğretim hafızası ve kayıt için.
 */
import nextEnv from "@next/env";
import { createClient } from "@supabase/supabase-js";
import { stepKeyUpdates } from "../src/lib/learning/step-key";

const PROJECT_REF = "dgjfyewgrukglsehyntc";
const PAGE = 500;

async function main() {
  nextEnv.loadEnvConfig(process.cwd());
  const apply = process.argv.includes("--apply");
  if (apply && process.env.STEP_KEYS_ONAY !== "evet") throw new Error("Yazmak için STEP_KEYS_ONAY=evet gerekli. Hiçbir şey yazılmadı.");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  const secret = process.env.SUPABASE_SECRET_KEY?.trim() ?? "";
  const ref = /^https:\/\/([a-z0-9]+)\.supabase\.co\/?$/.exec(url)?.[1] ?? "";
  if (!secret || ref !== PROJECT_REF) throw new Error(`Supabase projesi ${ref || "?"}; yalnız ${PROJECT_REF} için çalışır.`);
  const service = createClient(url, secret, { auth: { persistSession: false } });

  let scanned = 0;
  let written = 0;
  let keyless = 0;
  let after = "00000000-0000-0000-0000-000000000000";
  for (;;) {
    // Kimlik imleciyle sayfalanır: yazım sonuç kümesini değiştirse de satır atlanmaz, anahtarsız satır tekrar gelmez.
    const { data, error } = await service
      .from("exam_prep_nodes")
      .select("id, kind, session_meta")
      .is("step_key", null)
      .gt("id", after)
      .order("id")
      .limit(PAGE);
    if (error) throw new Error(`okuma düştü: ${error.message}`);
    const rows = (data ?? []) as Array<{ id: string; kind: string; session_meta: unknown }>;
    if (!rows.length) break;
    after = rows[rows.length - 1].id;
    scanned += rows.length;
    const updates = stepKeyUpdates(rows);
    keyless += rows.length - updates.length;
    if (apply) {
      for (const update of updates) {
        const { error: writeError } = await service.from("exam_prep_nodes").update({ step_key: update.step_key }).eq("id", update.id).is("step_key", null);
        if (writeError) throw new Error(`yazım düştü: ${writeError.message}`);
        written += 1;
      }
    } else written += updates.length;
    if (rows.length < PAGE) break;
  }
  console.log(JSON.stringify({ mode: apply ? "apply" : "dry-run", scanned, [apply ? "written" : "wouldWrite"]: written, keyless }));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
