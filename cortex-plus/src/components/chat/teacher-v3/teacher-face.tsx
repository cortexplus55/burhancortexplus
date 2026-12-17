import type { CSSProperties } from "react";
import type { TeacherCharacter } from "@/lib/teacher/characters";

/*
  Öğretmenin yüzü (P5, 17 Aralık 2026; bayrak `teacher_face`). Depoda karakter görseli yok: yüz, karakterin kurdele
  tonunda harfli yuvarlak yer tutucudur. Görseller gelince yalnız bu dosya değişir. Eksik görseller: Aras, Bilge, Duru.
  Yüz süstür (`aria-hidden`); öğretmenin adı yanında yazılıdır.
*/

type FaceSize = "sm" | "lg";

export function TeacherFace({ character, size = "sm" }: { character: TeacherCharacter; size?: FaceSize }) {
  const style = { "--tface-from": character.hue.from, "--tface-to": character.hue.to } as CSSProperties;
  return (
    <span className="cx-tface" data-size={size} data-teacher={character.id} style={style} aria-hidden>
      {character.name.charAt(0)}
    </span>
  );
}

/** Sohbetin başı: seçili öğretmenin yüzü, adı ve kısa tarifi. */
export function TeacherIdentity({ character }: { character: TeacherCharacter }) {
  return (
    <div className="cx-v3-identity" data-teacher={character.id}>
      <TeacherFace character={character} size="lg" />
      <div className="cx-v3-identity-text">
        <p className="cx-v3-identity-name">{character.name}</p>
        <p className="cx-v3-identity-tag">{character.tag}</p>
      </div>
    </div>
  );
}
