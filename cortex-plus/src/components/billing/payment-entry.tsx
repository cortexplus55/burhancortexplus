import Link from "next/link";
import { Receipt } from "lucide-react";

type PaymentEntryProps = {
  name: string;
  amount: string;
  date: string;
  status: string;
  order: string;
  contractHref?: string;
};

export function PaymentEntry({ name, amount, date, status, order, contractHref }: PaymentEntryProps) {
  return (
    <li className="v2-payment-entry px-4 py-3">
      <div className="flex flex-wrap justify-between gap-2 font-medium">
        <strong>{name}</strong>
        <strong>{amount}</strong>
      </div>
      <div className="flex flex-wrap justify-between gap-2 text-sm">
        <span>{date}</span>
        <span>{status}</span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 text-sm">
        <span className="inline-flex min-h-11 items-center gap-2">
          <Receipt aria-hidden size={17} />
          <span className="min-w-0 break-all">{order}</span>
        </span>
        {contractHref ? (
          <Link href={contractHref} className="inline-flex min-h-11 items-center underline underline-offset-4">
            Sözleşme örneği
          </Link>
        ) : null}
      </div>
    </li>
  );
}
