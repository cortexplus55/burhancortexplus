import { uiV2Static } from "@/lib/ui-v2/flags";
import { ParityMarketingShell } from "@/components/parity/marketing-shell";

export { ParitySiteHeader } from "@/components/marketing/parity-site-header";
export { ParitySiteFooter, ParityMarketingShell } from "@/components/parity/marketing-shell";

/**
 * Tanıtım sayfalarının kabuğu. P14 (18 Aralık 2026): bayrak `ui.v2.tanitim` sunucuda, durağan okunur (`uiV2Static`:
 * çerez okumaz, sayfa ISR kalır). Bayrak kapalıyken çıktı `ParityMarketingShell` ile aynıdır. İstemci bileşeni
 * (kurulum sayfası) bu dosyayı değil `marketing-shell` dosyasını içe aktarır: bayrak okuyucusu sunucuya özeldir.
 */
export async function ParityMarketingPage(
  props: Omit<React.ComponentProps<typeof ParityMarketingShell>, "tanitim" | "titanyum">,
) {
  // Titanyum ana düğme (18 Aralık 2026, ui.v2.titanyum): tanıtım sayfalarının birincil düğmesi de titanyum.
  const [tanitim, titanyum] = await Promise.all([uiV2Static("tanitim"), uiV2Static("titanyum")]);
  return <ParityMarketingShell {...props} tanitim={tanitim} titanyum={titanyum} />;
}
