"use client";

import { BookOpen, Download } from "lucide-react";
import { useNativeApp } from "@/lib/platform/use-native-app";
import { interceptNativeOverlay } from "@/lib/platform/native-back-intercept";
import { downloadDaily } from "@/lib/platform/offline-daily";
import { openOfflineStudy, type OfflineEntry } from "../../../mobile/www/offline-study.js";
import "../../../mobile/www/offline-study.css";

function open(entry?: OfflineEntry) {
  const close = openOfflineStudy({ entry, prepare: downloadDaily, onClose: () => release() });
  const release = interceptNativeOverlay(() => {
    close();
    return true;
  });
}

export function OfflineSave({ entry }: { entry: OfflineEntry }) {
  const native = useNativeApp();
  if (!native) return null;
  return (
    <button type="button" className="cp-off-save" onClick={() => open(entry)}>
      <Download size={17} aria-hidden />
      Çevrimdışı kaydet
    </button>
  );
}

export function OfflineOpen() {
  const native = useNativeApp();
  if (!native) return null;
  return (
    <button type="button" className="cp-off-save" onClick={() => open()}>
      <BookOpen size={17} aria-hidden />
      Kayıtlarım
    </button>
  );
}
