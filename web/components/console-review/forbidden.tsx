import type { ShellLanguage } from '../../lib/shell/routes';
import { SignOutForm } from '../shell/sign-out-form';
import { ReviewMessage } from './forms';

export function ConsoleForbidden({ lang }: { lang: ShellLanguage }) {
  return <div className="max-w-patient">
    <ReviewMessage id="review.forbidden" lang={lang} />
    <SignOutForm lang={lang} />
  </div>;
}
