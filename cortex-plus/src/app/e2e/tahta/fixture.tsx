"use client";

import { BoardSample } from "@/components/board/board-sample";
import type { BoardSampleId } from "@/lib/board/samples";
import { fixtureCallback } from "../fixture-callback";

export function TahtaFixture({ sample }: { sample: BoardSampleId }) {
  return (
    <BoardSample
      sample={sample}
      teacherName="Bilge"
      closeHref="/e2e/tahta"
      onClose={fixtureCallback("tahta-kapat")}
      onFollowUp={fixtureCallback("tahta-takip")}
    />
  );
}
