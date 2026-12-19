import { readFile } from "node:fs/promises";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import lines from "@/app/e2e/fotosentez/lines.json";

const enabled = () => process.env.NODE_ENV === "development" && e2eFixturesEnabled();

// Yalnız önceden oluşturulmuş Türkçe örnek sesleri. İstemci metni hiçbir servise gitmez.
export async function POST(request: Request) {
  if (!enabled()) return new Response(null, { status: 404 });
  const body = await request.json().catch(() => null);
  if (body?.boardId !== "ornek-fotosentez" || !Array.isArray(body.items)) return new Response(null, { status: 400 });
  const tracks = body.items.slice(0, lines.length).flatMap((item: { id?: string; text?: string }) => {
    const index = lines.findIndex((line) => line.text === item?.text);
    if (index < 0 || !/^s[0-9]+$/.test(item?.id ?? "")) return [];
    return [{ id: item.id, durationMs: lines[index]!.durationMs, url: "/api/e2e/fotosentez?clip=" + index }];
  });
  return Response.json({ tracks });
}

export async function GET(request: Request) {
  const index = lines.findIndex((_, i) => String(i) === new URL(request.url).searchParams.get("clip"));
  if (!enabled() || index < 0) return new Response(null, { status: 404 });
  const file = await readFile(process.cwd() + "/tests/fixtures/fotosentez/" + index + ".mp3");
  return new Response(new Uint8Array(file), { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "private, max-age=3600" } });
}
