export function MaskedLayout({ cells }: { cells: string }) {
  return (
    <svg role="img" aria-label="Maskelenmiş ekran yerleşimi" viewBox="0 0 12 20" width="84" height="140"
      className="my-2 rounded-lg border bg-transparent">
      {Array.from(cells).map((value, i) => value === "1" ?
        <rect key={i} x={i % 12} y={Math.floor(i / 12)} width={1} height={1} fill="currentColor" opacity={0.48} /> : null)}
    </svg>
  );
}
