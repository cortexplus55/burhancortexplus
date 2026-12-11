import { notFound } from "next/navigation";
import { QuizLockFixture } from "./fixture";
// Üründe bu ekran öğrenci kabuğunun içinde çizilir; kabuğun stilleri (düğmelerin zemini) burada da yüklensin.
import "@/styles/parity-shell.css";

export const dynamic = "force-dynamic";

export default function E2eQuizLockPage() {
  if (process.env.E2E_FIXTURE !== "1") notFound();
  return <QuizLockFixture />;
}
