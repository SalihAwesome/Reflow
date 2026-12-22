'use client';

import { Eye, EyeOff } from 'lucide-react';
import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { accountCopy } from '../../lib/accounts/copy';
import type { ShellLanguage } from '../../lib/shell/routes';
import { AccessField } from '../ui/access-field';

export function PasswordField({ lang, label, name = 'password', ...input }: Omit<ComponentProps<typeof AccessField>, 'name' | 'type' | 'trailing' | 'ref' | 'label'> & {
  lang: ShellLanguage; label?: string; name?: 'password' | 'newPassword';
}) {
  const copy = accountCopy[lang];
  const [shown, setShown] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const form = field.current?.form;
    const hide = () => setShown(false);
    form?.addEventListener('submit', hide);
    return () => form?.removeEventListener('submit', hide);
  }, []);
  const Icon = shown ? EyeOff : Eye;
  return <AccessField {...input} ref={field} name={name} label={label ?? copy.password} type={shown ? 'text' : 'password'} required
    trailing={<button type="button" aria-label={shown ? copy.hidePassword : copy.showPassword} onClick={() => setShown(!shown)}
      className="grid size-tap shrink-0 place-items-center rounded-control text-muted-ink hover:text-brand-deep">
      <Icon size={21} aria-hidden="true" />
    </button>} />;
}
