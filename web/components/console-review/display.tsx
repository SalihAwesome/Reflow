import { Check, CircleAlert, ShieldAlert } from 'lucide-react';
import type { DbLine, ReviewDetail } from '../../lib/console-review/model';
import type { ShellLanguage } from '../../lib/shell/routes';
import { cn } from '../../lib/utils';
import { reviewCopy } from './copy';

export const tag = 'inline-flex w-fit items-center gap-1 rounded-pill px-2 py-1 text-caption font-semibold';
const tones = {
  high: 'bg-red-surface text-red-ink', incomplete: 'bg-amber-surface text-amber-ink',
  moderate: 'bg-amber-surface text-amber-ink', low: 'bg-green-surface text-green-ink',
};

export function RiskBadge({ lang, category }: { lang: ShellLanguage; category: ReviewDetail['category'] }) {
  const Icon = category === 'low' ? Check : category === 'high' ? ShieldAlert : CircleAlert;
  return <span className={cn(tag, tones[category])}><Icon size={15} aria-hidden="true" />{reviewCopy[lang].category[category]}</span>;
}

const locale = (lang: ShellLanguage) => lang === 'ar' ? 'ar-QA-u-nu-arab' : 'en-GB';

export const formatNumber = (value: number, lang: ShellLanguage) =>
  new Intl.NumberFormat(locale(lang), { maximumSignificantDigits: 21 }).format(value);

export const formatMoment = (value: string, lang: ShellLanguage) => new Intl.DateTimeFormat(locale(lang), {
  timeZone: 'Asia/Qatar', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
}).format(new Date(value));

type SavedLine = Pick<DbLine, 'kind' | 'slot' | 'timing' | 'dose_quantity' | 'dose_unit'>;

export function timingText(line: SavedLine, lang: ShellLanguage) {
  const copy = reviewCopy[lang];
  if (line.kind !== 'scheduled') {
    return line.kind === 'unscheduled' ? copy.unscheduled : line.kind === 'waiting-for-prescriber' ? copy.waiting : copy.waitingPharmacist;
  }
  if (line.timing?.kind === 'before-meal' && typeof line.timing.minutes === 'number') {
    return copy.beforeMeal + ': ' + formatNumber(line.timing.minutes, lang);
  }
  if (line.slot) return copy.slots[line.slot];
  if (line.timing?.kind !== 'fixed-clock' || typeof line.timing.localTime !== 'string') return copy.missing;
  return line.timing.localTime.replace(/\d/g, (digit) => formatNumber(Number(digit), lang));
}

export function doseText(line: SavedLine, lang: ShellLanguage) {
  const copy = reviewCopy[lang];
  if (line.dose_quantity === null) return copy.missing;
  const quantity = formatNumber(line.dose_quantity, lang) + ' ';
  if (line.dose_unit !== 'prescribed-dose') return quantity + (line.dose_unit ?? copy.missing);
  return quantity + (line.dose_quantity === 1 ? copy.oneUnit : copy.unit);
}
