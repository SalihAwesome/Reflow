import { CircleCheck } from 'lucide-react';
import Link from 'next/link';
import type { RefObject } from 'react';
import type { SignUpField } from '../../lib/accounts/actions';
import { accountCopy } from '../../lib/accounts/copy';
import { signInHref, signUpRoles, type SignUpRole } from '../../lib/accounts/roles';
import type { ShellLanguage } from '../../lib/shell/routes';
import { cn } from '../../lib/utils';
import { AccessField } from '../ui/access-field';
import { buttonVariants } from '../ui/button';
import { accountPanel } from './form';

export const fieldState = (invalid: SignUpField[]) => (field: SignUpField) => ({
  'aria-invalid': invalid.includes(field) || undefined, 'aria-describedby': invalid.includes(field) ? `sign-up-${field}-error` : undefined,
});

export const fieldProblem = (invalid: SignUpField[]) => function problem(field: SignUpField, message: string) {
  return invalid.includes(field) && <p id={`sign-up-${field}-error`} role="alert" className="text-body text-red-ink">{message}</p>;
};

// The questions that sign-up and a first Google sign-in both ask.
export function RoleFields({ lang, role, setRole, invalid, name }: {
  lang: ShellLanguage; role: SignUpRole; setRole: (role: SignUpRole) => void; invalid: SignUpField[]; name?: string;
}) {
  const copy = accountCopy[lang];
  const checked = fieldState(invalid);
  const problem = fieldProblem(invalid);
  return <>
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-body font-semibold">{copy.roleQuestion}</legend>
      {signUpRoles.map((option) => <label key={option} className={cn(
        'flex min-h-tap cursor-pointer items-start gap-3 rounded-control border p-3 text-body has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand',
        role === option ? 'border-brand bg-brand-soft' : 'border-line hover:border-brand',
      )}>
        <input type="radio" name="role" value={option} checked={role === option} onChange={() => setRole(option)} className="mt-1 size-5 shrink-0 accent-brand" />
        <span className="min-w-0">
          <span className="block font-semibold">{copy.roles[option][0]}</span>
          <span className="block text-muted-ink">{copy.roles[option][1]}</span>
        </span>
      </label>)}
    </fieldset>
    <div>
      <AccessField label={copy.name} name="name" autoComplete="name" dir="auto" maxLength={120} defaultValue={name} required {...checked('name')} />
      {problem('name', copy.nameError)}
    </div>
    {role === 'pharmacist' && <>
      <div>
        <AccessField label={copy.workplace} name="workplace" autoComplete="organization" dir="auto" maxLength={120} required {...checked('workplace')} />
        {problem('workplace', copy.workplaceError)}
      </div>
      <div>
        <AccessField label={copy.licence} name="licence" autoComplete="off" dir="ltr" maxLength={120} required {...checked('licence')} />
        {problem('licence', copy.licenceError)}
      </div>
    </>}
  </>;
}

export function RequestSent({ lang, headingRef, text = accountCopy[lang].requested }: {
  lang: ShellLanguage; headingRef?: RefObject<HTMLHeadingElement | null>; text?: string;
}) {
  const copy = accountCopy[lang];
  return <section className={accountPanel + ' grid gap-3'}>
    <h2 ref={headingRef} tabIndex={-1} className="flex items-center gap-2 text-section font-bold text-brand-deep">
      <CircleCheck size={24} aria-hidden="true" className="shrink-0 text-green-ink" />{copy.requestedTitle}
    </h2>
    <p className="text-body text-muted-ink">{text}</p>
    <Link href={signInHref(lang)} prefetch={false} className={buttonVariants({ className: 'justify-self-start text-body' })}>{copy.backToSignIn}</Link>
  </section>;
}
