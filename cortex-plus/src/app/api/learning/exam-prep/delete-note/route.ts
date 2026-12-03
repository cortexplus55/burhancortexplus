import { NextResponse } from "next/server";
import { withUser } from "@/lib/api/guards";

/*
  Hazırlık silme onayının ek satırı (21 Kasım 2026): ücretsiz hesap süresiz ilk dersini kullandıysa silip yeniden
  kurduğu hazırlıkta derslerin Plus istediğini söylüyordu. Merkezi Kredi (3 Aralık 2026, Burhan'ın kararı): "ücretsiz
  hesap = tek ders" kuralı kalktı; her ders kredisiyle açılır, silip yeniden kurmak bir hak kaybettirmez. Uç eski
  istemciler için duruyor ve hep `freeLessonUsed: false` döner (uyarı çıkmaz).
*/
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const guard = await withUser(request, { scope: "exam-prep-delete-note", limit: 30 });
  if (!guard.ok) return guard.response;
  return NextResponse.json({ freeLessonUsed: false });
}
