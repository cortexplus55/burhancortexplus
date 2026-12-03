import Link from "next/link";
import { notFound } from "next/navigation";
import { ClassroomDiscussion } from "@/components/parity/classroom-discussion";
import { CtaArrow } from "@/components/ui/cta-arrow";
import { ClassroomSharePrep } from "@/components/parity/classroom-share-prep";
import { ClassInvite } from "@/components/parity/class-invite";
import { appOrigin } from "@/lib/app-url";
import { qrDataUri } from "@/lib/qr";
import { ParitySorShell } from "@/components/parity/sor-shell";
import { requireStudentArea } from "@/lib/auth/session";
import {
  displayName,
  getClassroomAccess,
  initialFromName,
} from "@/lib/student/classroom-access";
import { loadParityShellProps } from "@/lib/student/parity-shell-props";
import { createServiceClient } from "@/lib/supabase/server";
import { NOT_STUDIO_EXAM_FILTER } from "@/lib/learning/studio-exam";

export const metadata = { title: "Sınıf" };
export const dynamic = "force-dynamic";

export default async function SinifDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { supabase, user } = await requireStudentArea();
  const shell = await loadParityShellProps(supabase, user.id, user.email);
  const service = createServiceClient();
  const access = await getClassroomAccess(service, id, user.id);

  if (!access.allowed || !access.room) notFound();

  const room = access.room;

  // Davet bağlantısı ve QR yalnızca sınıf sahibine gösteriliyor; QR sunucuda
  // üretiliyor, katılım kodu dış servise gitmiyor.
  const inviteUrl = access.isOwner
    ? `${appOrigin()}/siniflar?kod=${encodeURIComponent(room.join_code as string)}`
    : "";
  const inviteQr = inviteUrl ? await qrDataUri(inviteUrl, 180) : "";

  const [{ data: members }, { data: posts }, { data: sharedPreps }, { data: ownPreps }] =
    await Promise.all([
      service
        .from("classroom_members")
        .select("student_id")
        .eq("classroom_id", id),
      service
        .from("classroom_posts")
        .select("id, body, created_at, user_id")
        .eq("classroom_id", id)
        .order("created_at", { ascending: false })
        .limit(40),
      service
        .from("exam_preps")
        .select("id, title, exam_type, user_id")
        .eq("classroom_id", id)
        .order("created_at", { ascending: false }),
      service
        .from("exam_preps")
        .select("id, title")
        .eq("user_id", user.id)
        .is("classroom_id", null)
        .or(NOT_STUDIO_EXAM_FILTER)
        .order("created_at", { ascending: false })
        .limit(20),
    ]);

  const profileIds = [
    ...new Set([
      room.teacher_id,
      ...(members ?? []).map((row) => row.student_id as string),
      ...(posts ?? []).map((row) => row.user_id as string),
    ]),
  ];
  const { data: profiles } = profileIds.length
    ? await service.from("profiles").select("id, full_name").in("id", profileIds)
    : { data: [] as { id: string; full_name: string | null }[] };
  const nameById = new Map(
    (profiles ?? []).map((row) => [row.id, displayName(row.full_name, null)]),
  );

  const people = (members ?? []).map((row) => {
    const name = nameById.get(row.student_id as string) ?? "Üye";
    return {
      id: row.student_id as string,
      name,
      initial: initialFromName(name),
    };
  });

  if (!people.some((p) => p.id === room.teacher_id)) {
    people.unshift({
      id: room.teacher_id,
      name: access.isOwner ? "Sen" : "Kurucu",
      initial: "K",
    });
  }

  return (
    <ParitySorShell {...shell}>
      <div className="cp-exam-page cp-class-detail">
        <Link href="/siniflar" className="cp-back-pill">
          <CtaArrow direction="back" />
          Geri
        </Link>

        <header className="cp-class-hero">
          <div className="cp-classroom-icon" aria-hidden />
          <div>
            <h1>{room.name}</h1>
            <p className="text-sm text-[var(--cp-muted)]">{people.length} üye</p>
          </div>
        </header>

        {/*
          Kod eskiden başlığın altında düz metindi: "12 üye · kod ABC123".
          Otuz kişilik bir sınıfı çağırmanın tek yolu kodu tek tek okutmaktı.
          Kart, kopyalanıp sınıf grubuna yapıştırılabilen hazır bir mesaj ve
          tahtaya yansıtılabilen bir QR veriyor.
        */}
        {access.isOwner ? (
          <ClassInvite
            className={room.name as string}
            code={room.join_code as string}
            url={inviteUrl}
            qr={inviteQr}
          />
        ) : null}

        <section className="cp-class-section">
          <h2>Üyeler</h2>
          <ul className="cp-class-members">
            {people.map((person) => (
              <li key={person.id} title={person.name}>
                <span className="cp-class-avatar" aria-hidden>
                  {person.initial}
                </span>
                <span>{person.name}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="cp-class-section">
          <h2>Sınav hazırlıkları</h2>
          {(sharedPreps ?? []).length ? (
            <ul className="cp-class-preps">
              {(sharedPreps ?? []).map((prep) => {
                const title = prep.title || prep.exam_type || "Hazırlık";
                const mine = prep.user_id === user.id;
                return (
                  <li key={prep.id} className="cp-classroom-card">
                    <div>
                      <p className="font-semibold">{title}</p>
                      <p className="text-xs text-[var(--cp-muted)]">
                        {mine ? "Senin hazırlığın" : "Sınıf paylaşımı"}
                      </p>
                    </div>
                    {mine ? (
                      <Link
                        href={`/deneme-sinavlari/${prep.id}`}
                        className="cp-chip"
                      >
                        Aç
                      </Link>
                    ) : (
                      <span className="text-xs text-[var(--cp-muted)]">Paylaşıldı</span>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-[var(--cp-muted)]">Henüz paylaşılmış hazırlık yok.</p>
          )}
          <ClassroomSharePrep
            classroomId={id}
            preps={(ownPreps ?? []).map((prep) => ({
              id: prep.id,
              title: prep.title || "Hazırlık",
            }))}
          />
        </section>

        <section className="cp-class-section">
          <h2>Tartışma</h2>
          <ClassroomDiscussion classroomId={id} />
          {(posts ?? []).length ? (
            <ul className="cp-class-posts">
              {(posts ?? []).map((post) => {
                const name =
                  post.user_id === user.id
                    ? "Sen"
                    : (nameById.get(post.user_id as string) ?? "Üye");
                const when = new Date(post.created_at as string).toLocaleString("tr-TR", {
                  day: "numeric",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                });
                return (
                  <li key={post.id} className="cp-class-post">
                    <p className="cp-class-post-meta">
                      {name} · {when}
                    </p>
                    <p>{post.body}</p>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-[var(--cp-muted)]">İlk notu sen bırak.</p>
          )}
        </section>
      </div>
    </ParitySorShell>
  );
}
