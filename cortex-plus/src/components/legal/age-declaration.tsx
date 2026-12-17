"use client";

import { useId } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import type { AgeDeclaration } from "@/lib/legal/consent-evidence";
import { UNDER13_MESSAGE } from "@/lib/legal/consent-age";
import "@/styles/legal-consent.css";

export type AgeValue = { minor: boolean | null; guardianAck: boolean; under13?: boolean };

export const EMPTY_AGE: AgeValue = { minor: null, guardianAck: false, under13: false };

/** Tamamlanmış beyan ya da `null` (yaş seçilmedi). Velinin izni kutusunu `ageProblem` ayrıca denetler. */
export function ageDeclarationOf(value: AgeValue): AgeDeclaration | null {
  if (value.minor === null) return null;
  if (value.under13) return { minor: true, guardianAck: false, under13: true };
  return { minor: value.minor, guardianAck: value.minor ? value.guardianAck : false };
}

/*
  Yaş beyanı (7 Kasım 2026, uyum paketi). Kurul'un çocuk verisi rehberi: çocuğa hizmet veren site yaşı sormalı ve
  18 yaşından küçük kullanıcı için velinin bilgisini almalı. Sınıftan tahmin edilmez (12. sınıf ya da mezun
  17 de olabilir 19 da); öğrenci tek dokunuşla söyler. 18 yaşından küçükse velinin izni kutusu zorunlu olur.
  Seçim önceden yapılmaz: önceden işaretli bir beyan beyan değildir.
*/
export function AgeDeclarationField({
  value,
  onChange,
  under13Gate = false,
}: {
  value: AgeValue;
  onChange: (next: AgeValue) => void;
  /** G7 (17 Aralık 2026): `AGE_UNDER13_GATE=on` iken üç seçenek; 13 yaş altında hesap açılmaz. */
  under13Gate?: boolean;
}) {
  const name = useId();
  const under13 = under13Gate && value.under13 === true;
  return (
    <fieldset className="cp-age">
      <legend className="cp-age-legend">Yaşın</legend>
      <div className="cp-age-choices">
        {under13Gate ? (
          <label className="cp-age-choice">
            <input
              type="radio"
              name={name}
              checked={under13}
              onChange={() => onChange({ minor: true, guardianAck: false, under13: true })}
            />
            <span>13 yaşından küçüğüm</span>
          </label>
        ) : null}
        <label className="cp-age-choice">
          <input
            type="radio"
            name={name}
            checked={value.minor === true && !under13}
            onChange={() => onChange({ minor: true, guardianAck: under13 ? false : value.guardianAck, under13: false })}
          />
          <span>{under13Gate ? "13–17 yaşındayım" : "18 yaşından küçüğüm"}</span>
        </label>
        <label className="cp-age-choice">
          <input
            type="radio"
            name={name}
            checked={value.minor === false}
            onChange={() => onChange({ minor: false, guardianAck: false, under13: false })}
          />
          <span>18 yaşında ya da büyüğüm</span>
        </label>
      </div>
      {under13 ? (
        <p className="cp-age-under13" role="note" data-age-under13>
          {UNDER13_MESSAGE}
        </p>
      ) : value.minor ? (
        <label className="cp-legal-row cp-age-guardian">
          <Checkbox
            aria-label="Velim bu metinleri okudu ve hesap açmama izin verdi"
            className="mt-0.5 size-5 border-[var(--c-text-subtle)]"
            checked={value.guardianAck}
            onCheckedChange={(checked) => onChange({ minor: true, guardianAck: checked === true, under13: false })}
          />
          <span className="cp-legal-row-text">
            Velim (annem, babam ya da yasal temsilcim) bu metinleri okudu ve hesap açmama izin verdi.
          </span>
        </label>
      ) : null}
    </fieldset>
  );
}
