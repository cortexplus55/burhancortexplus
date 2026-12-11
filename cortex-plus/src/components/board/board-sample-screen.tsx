"use client";

import { useRouter } from "next/navigation";
import { BoardSample } from "@/components/board/board-sample";
import { boardHref } from "@/lib/board/copy";
import type { BoardSampleId } from "@/lib/board/samples";

/** Örnek tahtanın sayfası: takip sorusu gerçek tahtayı açar (kredisi orada, düğmede yazılı). */
export function BoardSampleScreen({ sample, teacherName }: { sample: BoardSampleId; teacherName: string }) {
  const router = useRouter();
  return (
    <BoardSample
      sample={sample}
      teacherName={teacherName}
      closeHref="/ogretmen"
      onFollowUp={(question) => router.push(boardHref({ question }))}
    />
  );
}
