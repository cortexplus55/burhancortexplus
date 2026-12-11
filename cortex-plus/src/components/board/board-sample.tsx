"use client";

import { useMemo } from "react";
import { BoardPlayer } from "@/components/board/board-player";
import { exportBoardImage } from "@/lib/board/export";
import { boardSampleModel, type BoardSampleId } from "@/lib/board/samples";

/**
 * Örnek tahta (11 Aralık 2026): "Tahta demosunu izle" (0 Kredi) ve uçtan uca örnek ekranlar. Elle yazılmış senaryo,
 * model ve ses yok (altyazı süresiyle oynar). Kapatma ve takip sorusu çağırana bırakılır.
 */
export function BoardSample({
  sample,
  teacherName,
  closeHref,
  onFollowUp,
  onClose,
}: {
  sample: BoardSampleId;
  teacherName: string;
  closeHref: string;
  onFollowUp?: (question: string) => void;
  onClose?: () => void;
}) {
  const model = useMemo(() => boardSampleModel(sample), [sample]);
  return (
    <BoardPlayer
      key={sample}
      model={model}
      teacherName={teacherName}
      audio={null}
      closeHref={closeHref}
      demo
      onFollowUp={onFollowUp}
      onClose={onClose}
      onExport={(kind, board, extras) => void exportBoardImage(kind, board, extras)}
    />
  );
}
