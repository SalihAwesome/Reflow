'use client';

import { Search } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { ShellLanguage } from '../../lib/shell/routes';
import { cn } from '../../lib/utils';
import { Button } from '../ui/button';

const copy = {
  en: { search: 'Find a patient', all: 'All', none: 'No patient matches.', clear: 'Show all' },
  ar: { search: 'ابحث عن مريض', all: 'الكل', none: 'لا يوجد مريض مطابق.', clear: 'عرض الكل' },
};

// Drops case, vowel marks and the hamza forms, so a name matches however it is typed.
const plain = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').replace(/ى/g, 'ي').replace(/ة/g, 'ه').toLowerCase().trim();

export type FilterItem = { id: string; name: string; tags: readonly string[]; row: ReactNode };
export type Filter = { id: string; label: string; icon?: ReactNode };

export function FilterList({ lang, label, items, filters, listClass, barClass }: {
  lang: ShellLanguage; label: string; items: readonly FilterItem[]; filters: readonly Filter[]; listClass?: string; barClass?: string;
}) {
  const text = copy[lang];
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<string | null>(null);
  const count = new Intl.NumberFormat(lang, { numberingSystem: lang === 'ar' ? 'arab' : 'latn' });
  const shown = items.filter(({ name, tags }) => (!chosen || tags.includes(chosen)) && plain(name).includes(plain(query)));
  const chips = [{ id: null, label: text.all, icon: null, total: items.length },
    ...filters.map((filter) => ({ icon: null, ...filter, total: items.filter(({ tags }) => tags.includes(filter.id)).length }))];

  return <>
    <div className={cn('grid gap-3', barClass)}>
      <label className="relative block">
        <span className="sr-only">{text.search}</span>
        <Search size={20} aria-hidden="true" className="pointer-events-none absolute inset-y-0 start-3 my-auto text-muted-ink" />
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={text.search}
          className="min-h-tap w-full rounded-control border border-muted-ink/70 bg-surface ps-11 pe-3 text-ui" />
      </label>
      <div role="group" aria-label={label} className="flex flex-wrap gap-2">
        {chips.map(({ id, label: name, icon, total }) => <button key={id ?? 'all'} type="button" aria-pressed={chosen === id}
          onClick={() => setChosen(id)}
          className="press-feedback inline-flex min-h-tap items-center gap-2 rounded-pill border border-line bg-surface px-4 text-ui font-semibold text-brand-deep hover:bg-brand-soft aria-pressed:border-brand-deep aria-pressed:bg-brand-deep aria-pressed:text-paper">
          {icon}{name}<span className="tabular-nums">{count.format(total)}</span>
        </button>)}
      </div>
    </div>
    {shown.length > 0 ? <ul className={listClass}>{shown.map(({ row }) => row)}</ul>
      : <div className="space-y-3 p-4 text-ui text-muted-ink sm:p-6">
        <p role="status">{text.none}</p>
        <Button variant="inverse" className="border border-line" onClick={() => { setQuery(''); setChosen(null); }}>{text.clear}</Button>
      </div>}
  </>;
}
