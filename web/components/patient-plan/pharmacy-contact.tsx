import { Phone, Store } from 'lucide-react';
import type { Pharmacy } from '../../lib/patient-plan/pharmacy';
import type { ShellLanguage } from '../../lib/shell/routes';
import { buttonVariants } from '../ui/button';

const copy = {
  en: { title: 'Your pharmacy', call: 'Call the pharmacy', ask: 'Ask your pharmacist when you visit.' },
  ar: { title: 'صيدليتك', call: 'اتصل بالصيدلية', ask: 'اسأل الصيدلي عند زيارتك.' },
};

export function PharmacyContact({ pharmacy, lang }: { pharmacy: Pharmacy | null; lang: ShellLanguage }) {
  if (!pharmacy) return null;
  const text = copy[lang];
  return <section aria-label={text.title} className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-panel border border-line bg-surface p-4 text-body">
    <Store size={24} aria-hidden="true" className="shrink-0 text-brand" />
    <p className="min-w-0 flex-1 basis-1/2">
      <span className="block text-muted-ink">{text.title}</span>
      <span className="block wrap-anywhere font-semibold"><bdi>{pharmacy.name}</bdi></span>
      {!pharmacy.phone && <span className="block text-muted-ink">{text.ask}</span>}
    </p>
    {pharmacy.phone && <a href={'tel:' + pharmacy.phone} className={buttonVariants({ className: 'text-body print:hidden' })}>
      <Phone size={20} aria-hidden="true" className="shrink-0" />{text.call}
    </a>}
  </section>;
}
