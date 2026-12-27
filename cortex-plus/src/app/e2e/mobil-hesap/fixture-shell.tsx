"use client";

import type { ReactNode } from "react";
import { ParitySorShell } from "@/components/parity/sor-shell";
import { fixtureAccount } from "../ana-ekran/fixture";

export function AccountFixtureShell({ children }: { children: ReactNode }) {
  return (
    <ParitySorShell userInitial="Ö" streak={2} account={fixtureAccount(false)}>
      {children}
    </ParitySorShell>
  );
}
