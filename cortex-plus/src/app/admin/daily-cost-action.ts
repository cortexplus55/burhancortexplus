"use server";

import { z } from "zod";
import { packageSales, PACKAGE_EVENT } from "@/lib/admin/package-finance";
import { COST_CATEGORIES } from "@/lib/admin/package-input";
import { revalidatePath } from "next/cache";
import { auditLog } from "@/lib/audit";
import { checkFounderActor } from "@/lib/auth/admin-actor";
import { createServiceClient } from "@/lib/supabase/server";
import { istanbulDay } from "@/lib/istanbul-day";
import { COST_EVENT, netToday } from "@/lib/admin/daily-operations";

export async function confirmDailyCost(day: string, revenue: number, amount: string) {
  const actor = await checkFounderActor();
  if (!actor.ok) return { ok: false, message: actor.error };
  if (!/^\d{1,9}([.,]\d{1,2})?$/.test(amount)) return { ok: false, message: "TL tutarını iki ondalık haneye kadar yaz." };
  const cost = Math.round(Number(amount.replace(",", ".")) * 100);
  const now = new Date();
  const service = createServiceClient();
  const net = await netToday(service, now);
  if (istanbulDay(now) !== day || net === null || net !== revenue) {
    return { ok: false, message: "Gün veya tahsilat değişti. Sayfayı yenile." };
  }
  try {
    await auditLog(service, {
      actorId: actor.userId, action: COST_EVENT, entityType: "day", entityId: day,
      metadata: { net, cost }, requireWrite: true,
    });
  } catch {
    return { ok: false, message: "Gider kaydedilemedi." };
  }
  revalidatePath("/admin");
  return { ok: true, message: "Günlük toplam gider kaydedildi." };
}

export async function confirmPackageCosts(input: unknown) {
  const actor = await checkFounderActor();
  if (!actor.ok) return { ok: false, message: actor.error };
  const parsed = z.object({
    id:z.string().uuid(), day:z.string(), period:z.enum(["today","week","month"]),
    net:z.number().int(), estimated:z.boolean(),
    costs:z.array(z.string().regex(/^\d{1,9}([.,]\d{1,2})?$/)).length(COST_CATEGORIES.length),
  }).strict().safeParse(input);
  if (!parsed.success) return { ok:false, message:"Tüm tutarları TL olarak gir." };
  const { id, day, period, net, estimated } = parsed.data;
  const now = new Date();
  const service = createServiceClient();
  const plans = await packageSales(service, period, now);
  if (day !== istanbulDay(now) || !plans?.some(p => p.known && p.id === id && p.net === net)) {
    return { ok:false, message:"Paket veya tahsilat değişti. Sayfayı yenile." };
  }
  const costs = parsed.data.costs.map(str => Math.round(Number(str.replace(",",".")) * 100));
  try {
    await auditLog(service, { actorId: actor.userId, action: PACKAGE_EVENT, entityType:"plan", entityId:id,
      metadata:{ day, period, net, costs, estimated }, requireWrite:true });
  } catch {
    return { ok:false, message:"Giderler kaydedilemedi." };
  }
  revalidatePath("/admin/maliyetler");
  return { ok:true, message:"Paket giderleri kaydedildi." };
}
