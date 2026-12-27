import { studioScreen } from "@/lib/studio-screen";
import Link from "next/link";
import { Swords } from "lucide-react";
import { DUEL_RULES } from "@/lib/learning/duel";

type DuelRow = {
  code: string;
  title: string;
  topic: string | null;
  created: string;
  plays: number;
  best: number | null;
};

export function PrepDuelList({ rows, error, children }: {
  rows: DuelRow[];
  error: boolean;
  children: React.ReactNode;
}) {
  return (
    <div {...studioScreen(63)} className="cp-exam-page cp-duel-list">
      {rows[0] && !error ? (
        <div className="exam-last-duel">
          <span>Son düellon</span>
          <h2>{rows[0].topic ?? rows[0].title}</h2>
          <Swords aria-hidden />
          <dl className="exam-setting-facts">
            <div><dt>Oyun</dt><dd>{rows[0].plays}</dd></div>
            <div><dt>En iyi puan</dt><dd>{rows[0].best ?? "—"}</dd></div>
          </dl>
        </div>
      ) : null}
      <header className="cp-duel-list-head">
        <h1>Düellolar</h1>
        <p>Aynı sorularda diğer öğrencileri yen ya da bir arkadaşına düello gönder.</p>
        {children}
      </header>

      <ol className="cp-duel-rules">
        {DUEL_RULES.map((rule, i) => (
          <li key={rule}>
            <b>{i + 1}</b>
            {rule}
          </li>
        ))}
      </ol>

      {error ? (
        <p className="cp-duel-muted">Düellolar şu an yüklenemedi.</p>
      ) : rows.length ? (
        <ul className="cp-duel-items">
          {rows.map((row) => (
            <li key={row.code}>
              <Link href={`/duello/${row.code}`} className="cp-duel-item">
                <Swords className="h-5 w-5" aria-hidden />
                <span>
                  <strong>{row.topic ?? row.title}</strong>
                  <em>
                    {row.created} · {row.plays} oyun
                    {row.best != null ? ` · en yüksek ${row.best}` : ""}
                  </em>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="cp-duel-muted">
          Henüz düello yok. Bir tane başlat, sonucun diğerleri için bir düelloya dönüşür.
        </p>
      )}
    </div>
  );
}
