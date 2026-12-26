/**
 * Sesli öğretmenin ekran parçaları tek giriş noktasında (4 Aralık 2026, ilk açılış ağırlığı). Ana ekran bu dosyayı
 * yalnız `import()` ile ister (`realtime-lazy.ts`): sesli dersin motoru, çubuğu, tahta kartı ve onların stilleri
 * (ders stilleri dahil) ilk açılışın paketine girmez.
 */
export { RealtimeVoiceBar } from "@/components/chat/realtime/realtime-voice-bar";
export { RealtimeBoardCard } from "@/components/chat/realtime/realtime-board-card";
export { LessonNotebook } from "./lesson-notebook";
