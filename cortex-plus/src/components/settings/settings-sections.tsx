import Link from "next/link";
import { ChevronRight, FileText, Scale, ShieldCheck, type LucideIcon } from "lucide-react";
import { DialogLink } from "@/components/parity/dialog-link";
import { studioScreen } from "@/lib/studio-screen";

type Row = { href: string; icon: LucideIcon; title: string; hint: string };

export function SettingsRows({ rows }: { rows: Row[] }) {
  return (
    <ul className="cp-set-rows">
      {rows.map(({ href, icon: Icon, title, hint }) => {
        const RowLink = href.includes("dialog=") ? DialogLink : Link;
        return (
        <li key={href}>
          <RowLink href={href} className="cp-set-row">
            <span className="cp-set-row-icon" aria-hidden>
              <Icon className="h-[18px] w-[18px]" />
            </span>
            <span className="cp-set-row-text">
              <strong>{title}</strong>
              <span>{hint}</span>
            </span>
            <ChevronRight className="cp-set-row-chev h-4 w-4" aria-hidden />
          </RowLink>
        </li>
        );
      })}
    </ul>
  );
}

export function Group({ title, description, children, tone, id, studioId }: { id?: string; studioId?: 124 | 125; title: string; description?: string; children: React.ReactNode; tone?: "danger" }) {
  return (
    <section id={id} {...(studioId && studioScreen(studioId))} className={tone === "danger" ? "cp-set-group cp-set-group--danger" : "cp-set-group"}>
      <h2 className="cp-set-group-title">
        {studioId === 125 ? <span className="v2-gem v2-gem-14" aria-hidden /> : null}
        {title}
      </h2>
      {description ? <p className="cp-set-group-desc">{description}</p> : null}
      <div className="cp-set-group-body">{children}</div>
    </section>
  );
}

export function PrivacyGroup({ deletionRow, children }: { deletionRow: Row; children: React.ReactNode }) {
  return (
    <Group studioId={125} id="gizlilik" title="Metinler ve verilerin" description="Verilerinin nasıl işlendiğini ilgili metinlerden inceleyebilirsin.">
      <SettingsRows
        rows={[
          { href: "/gizlilik", icon: ShieldCheck, title: "Gizlilik politikası", hint: "Hangi veriyi neden tutuyoruz" },
          { href: "/kvkk", icon: FileText, title: "KVKK aydınlatma metni", hint: "Hakların ve başvuru yolu" },
          { href: "/kullanim-kosullari", icon: Scale, title: "Kullanım koşulları", hint: "Hizmetin kuralları" },
          { href: "/cerez-politikasi", icon: FileText, title: "Çerez politikası", hint: "Hangi çerezleri kullanıyoruz" },
          { href: "/destek?konu=kvkk", icon: ShieldCheck, title: "Kişisel veri başvurusu", hint: "Verilerin hakkında talep gönder" },
          deletionRow,
        ]}
      />
      {children}
    </Group>
  );
}
