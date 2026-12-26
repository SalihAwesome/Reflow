'use client';

import { Pill } from 'lucide-react';
import { useActionState } from 'react';
import type { ShellLanguage } from '../../lib/shell/routes';
import { saveStock } from '../../lib/stock/actions';
import { stockCopy } from '../../lib/stock/copy';
import { stockLevel, stockName, type Stock } from '../../lib/stock/model';
import { cn } from '../../lib/utils';
import { FormMessage, keepFields } from '../accounts/form';
import { Button } from '../ui/button';

const input = 'min-h-tap w-full min-w-0 rounded-control border border-muted-ink/70 bg-paper px-3 py-2 text-body font-normal text-ink tabular-nums focus:border-brand';

function Medicine({ entry, lang }: { entry: Stock; lang: ShellLanguage }) {
  const copy = stockCopy[lang];
  const locale = lang === 'ar' ? 'ar-QA-u-nu-arab' : 'en-QA';
  const number = new Intl.NumberFormat(locale, { useGrouping: false });
  const [result, action, pending] = useActionState(saveStock.bind(null, entry.medicineId), null);
  const level = stockLevel(entry);
  const counted = entry.left !== null;
  return <li className="space-y-2 py-4 first:pt-0 last:pb-0">
    <h3 className="text-body font-bold wrap-anywhere"><bdi>{stockName(entry)}</bdi></h3>
    {counted ? <>
      <p className="text-body">
        {copy.left({ units: number.format(entry.left!) })}
        {entry.daysLeft !== null && <> · {copy.daysLeft({ days: number.format(entry.daysLeft) })}</>}
      </p>
      {entry.countedAt && <p className="text-ui text-muted-ink">{copy.countedOn({
        date: new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'Asia/Qatar' }).format(new Date(entry.countedAt)),
      })}</p>}
    </> : <p className="text-body text-muted-ink">{copy.notCounted}</p>}
    {(level === 'low' || level === 'none') && <p className={cn('rounded-control p-3 text-body', level === 'none'
      ? 'bg-red-surface text-red-ink' : 'bg-amber-surface text-amber-ink')}>{copy[level]}</p>}
    {result && <FormMessage attempt={result} tone={result.kind === 'saved' || result.kind === 'removed' ? 'done' : undefined}>
      {copy[result.kind]}
    </FormMessage>}
    <details>
      <summary className="w-fit min-h-tap cursor-pointer rounded-control py-3 text-ui font-semibold text-brand-deep">
        {counted ? copy.correct : copy.count}
      </summary>
      {/* The key fills the fields again when a new count arrives. */}
      <form key={entry.countedAt} action={action} onSubmit={keepFields(action)} noValidate aria-busy={pending} className="space-y-3">
        <div className="grid gap-3 compact:grid-cols-2">
          <label className="grid gap-1.5 text-body font-semibold">{copy.units}
            <input name="units" inputMode="decimal" autoComplete="off" className={input}
              defaultValue={entry.left === null ? '' : number.format(entry.left)} />
          </label>
          <label className="grid gap-1.5 text-body font-semibold">{copy.perDose}
            <input name="perDose" inputMode="decimal" autoComplete="off" className={input} defaultValue={number.format(entry.perDose ?? 1)} />
          </label>
        </div>
        <p className="text-ui text-muted-ink">{copy.hint}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending} className="text-body">{pending ? copy.saving : copy.save}</Button>
          {counted && <Button type="submit" name="intent" value="remove" variant="inverse" disabled={pending}
            className="border border-line text-body">{copy.remove}</Button>}
        </div>
      </form>
    </details>
  </li>;
}

export function MedicinesLeft({ stock, lang }: { stock: Stock[]; lang: ShellLanguage }) {
  const copy = stockCopy[lang];
  return <section id="medicines-left" aria-labelledby="medicines-left-heading"
    className="rounded-panel border border-line bg-surface p-4 sm:p-6">
    <h2 id="medicines-left-heading" className="flex items-center gap-2 text-section font-bold">
      <Pill size={22} aria-hidden="true" className="shrink-0 text-brand" />{copy.title}
    </h2>
    <p className="mt-1 text-body text-muted-ink">{copy.intro}</p>
    <ul className="mt-4 divide-y divide-line">
      {stock.map((entry) => <Medicine key={entry.medicineId} entry={entry} lang={lang} />)}
    </ul>
  </section>;
}
