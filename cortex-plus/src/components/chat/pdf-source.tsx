export function PdfSource({ label }: { label?: string }) {
  if (!label) return null;
  return <p className="mt-2 text-xs leading-relaxed [overflow-wrap:anywhere]">
    Kaynak: <bdi>{label}</bdi>
  </p>;
}
