"use client";

import { useEffect } from "react";
import { captureReferralFromSearch } from "@/lib/credits/referral-capture";

/** Tanıtım sayfasında `?ref=` kodunu sekme belleğine yazar (L-3); hiçbir şey çizmez. */
export function ReferralCapture() {
  useEffect(() => {
    captureReferralFromSearch(window.location.search);
  }, []);
  return null;
}
