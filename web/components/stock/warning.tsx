import Link from 'next/link';
import { TriangleAlert } from 'lucide-react';
import { publicHref, type ShellLanguage } from '../../lib/shell/routes';
import { stockCopy } from '../../lib/stock/copy';
import { stockLevel, stockName, type Stock } from '../../lib/stock/model';

export function StockWarning({ stock, lang }: { stock: Stock[]; lang: ShellLanguage }) {
  const copy = stockCopy[lang];
  const number = new Intl.NumberFormat(lang === 'ar' ? 'ar-QA-u-nu-arab' : 'en-QA');
  const low = stock.filter((entry) => ['low', 'none'].includes(stockLevel(entry)));
  if (!low.length) return null;
  return <section aria-labelledby="low-stock-heading" className="rounded-panel bg-amber-surface p-4 text-body text-amber-ink">
    <h2 id="low-stock-heading" className="flex items-center gap-2 text-section font-bold">
      <TriangleAlert size={22} aria-hidden="true" className="shrink-0" />{copy.warningTitle}
    </h2>
    <ul className="mt-2 space-y-1">
      {low.map((entry) => <li key={entry.medicineId} className="wrap-anywhere">
        {stockLevel(entry) === 'none' ? copy.warningNone({ name: stockName(entry) })
          : copy.warningLow({ name: stockName(entry), days: number.format(entry.daysLeft ?? 0) })}
      </li>)}
    </ul>
    <Link href={publicHref('/plan', lang) + '#medicines-left'} prefetch={false}
      className="mt-2 inline-flex min-h-tap items-center font-semibold underline underline-offset-4">{copy.warningLink}</Link>
  </section>;
}
