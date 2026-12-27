"use client";

import { ParitySorShell } from "@/components/parity/sor-shell";
import { fixtureAccount } from "../ana-ekran/fixture";

/** Uygulamadaki oturum, odak ve normal öğrenci kabukları. */
export function PrepFixtureShell({ children, chrome, minimalTop, backHref }: {
  children: React.ReactNode;
  chrome?: "focus" | "session";
  minimalTop?: boolean;
  backHref?: string;
}) {
  return (
    <ParitySorShell
      userInitial="Ö"
      streak={2}
      account={fixtureAccount(false)}
      chrome={chrome}
      minimalTop={minimalTop}
      backHref={backHref}
    >
      {children}
    </ParitySorShell>
  );
}
