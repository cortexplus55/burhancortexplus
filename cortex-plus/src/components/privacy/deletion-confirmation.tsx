import Link from "next/link";
import { Archive, Store } from "lucide-react";
import { DeletionConfirmButton } from "@/components/privacy/deletion-confirm-button";
import { ACCOUNT_DELETION_COPY } from "@/lib/privacy/account-deletion-copy";
import { studioScreen } from "@/lib/studio-screen";

export function DeletionConfirmation({ maskedEmail, token }: { maskedEmail?: string | null; token: string }) {
  return (
    <div {...studioScreen(127)} className="cx-del" data-testid="deletion-confirm">
      <h2>Devam etmek <em>istiyor musun?</em></h2>
      <p className="cx-del-status">
        {maskedEmail ? `${maskedEmail} adresli hesap ` : "Bu hesap "}
        ve kişisel verileri kalıcı olarak silinecek. Bu işlem geri alınamaz.
      </p>
      <div className="v2-deletion-facts">
        <div>
          <Archive aria-hidden size={20} />
          <p><strong>Yasal kayıtlar</strong>Zorunlu süre boyunca saklanır.</p>
        </div>
        <div>
          <Store aria-hidden size={20} />
          <p><strong>Mağaza aboneliği</strong>{ACCOUNT_DELETION_COPY.storeWarning}</p>
        </div>
      </div>
      <Link href="/" className="v2-primary v2-cancel-deletion">Vazgeç</Link>
      <DeletionConfirmButton token={token} />
    </div>
  );
}
