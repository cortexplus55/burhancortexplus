"use client";

/** Sesli mod (soru-cevap, sözlü): sesli eğitmen. */
import { ExamVoiceTutor } from "@/components/parity/exam-voice-tutor";
import { examPrepNodeHref } from "@/lib/learning/exam-prep-hrefs";
import type { NodeLifecycle } from "./use-node-lifecycle";

export function VoicePlay({ life }: { life: NodeLifecycle }) {
  const { prepId, nodeId, kind, isOral, stage, difficulty, oralMoodId, setOralTranscript, loading, payload, finish, oralVoiceLabel } = life;
  return (
    <>
      {stage === "play" && payload.type === "voice" ? (
        <ExamVoiceTutor
          prepId={prepId}
          nodeId={nodeId}
          kind={kind === "oral" ? "oral" : "qa"}
          topicLabel={oralVoiceLabel}
          difficulty={difficulty}
          returnPath={examPrepNodeHref(prepId, nodeId)}
          teacherStyle={isOral ? oralMoodId : undefined}
          submitting={loading}
          onFinish={(turns, transcript) => {
            if (kind === "qa") {
              // Yalnız geçiş komutu, yardım talebi veya sessizlik etkinliği tamamlamaz.
              if (!turns) life.requestExit();
              else void finish({});
              return;
            }
            if (transcript) setOralTranscript(transcript);
            void finish({ "0": turns > 0 ? "sesli yanıt" : "" });
          }}
        />
      ) : null}
    </>
  );
}
