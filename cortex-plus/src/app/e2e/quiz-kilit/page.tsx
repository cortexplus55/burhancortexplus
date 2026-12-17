import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { QuizLockFixture } from "./fixture";
// Üründe bu ekran öğrenci kabuğunun içinde çizilir; kabuğun stilleri (düğmelerin zemini) burada da yüklensin.
import "@/styles/parity-shell.css";

export const dynamic = "force-dynamic";

export default function E2eQuizLockPage() {
  if (!e2eFixturesEnabled()) notFound();
  return <QuizLockFixture />;
}
