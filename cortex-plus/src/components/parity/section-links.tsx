import Link from "next/link";
import { BookOpen, CalendarDays, Layers, User } from "lucide-react";

const sections = [
  { href: "/ogretmen", icon: BookOpen, title: "Dersler", hint: "Öğretmen" },
  { href: "/takvimim", icon: CalendarDays, title: "Takvim", hint: "Bugün" },
  { href: "/araclar", icon: Layers, title: "Stüdyo", hint: "Üret" },
  { href: "/profil", icon: User, title: "Profil", hint: "Hesabın" },
] as const;

export function SectionLinks({ pathname, onNavigate }: { pathname: string; onNavigate: () => void }) {
  return (
    <nav className="v2-section-links" aria-label="Bölümler">
      <h3>Senin <em>alanın.</em></h3>
      {sections.map(({ href, icon: Icon, title, hint }) => (
        <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined} onClick={onNavigate}>
          <Icon size={20} aria-hidden />
          <strong>{title}</strong>
          <span>{hint}</span>
        </Link>
      ))}
    </nav>
  );
}
