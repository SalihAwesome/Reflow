import { useId, type ComponentProps, type ReactNode } from 'react';
import { BadgeCheck, LockKeyhole, Mail, Phone, Store, UserRound } from 'lucide-react';
import { cn } from '../../lib/utils';

const icons = {
  email: Mail, password: LockKeyhole, newPassword: LockKeyhole, name: UserRound, workplace: Store, licence: BadgeCheck, phone: Phone,
};

type AccessFieldProps = ComponentProps<'input'> & {
  name: keyof typeof icons;
  label: string;
  trailing?: ReactNode;
};

export function AccessField({ name, label, trailing, ...input }: AccessFieldProps) {
  const Icon = icons[name];
  const id = useId();
  return (
    <div className="grid min-w-0 gap-1.5 text-body font-semibold">
      <label htmlFor={id}>{label}</label>
      <div className={cn(
        'flex min-w-0 items-center gap-3 rounded-control border bg-paper ps-3 text-muted-ink',
        !trailing && 'pe-3',
        'focus-within:border-brand focus-within:text-brand focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand',
        input['aria-invalid'] ? 'border-red-ink' : 'border-muted-ink/70',
      )}>
        <Icon size={20} aria-hidden="true" className="shrink-0" />
        <input id={id} name={name} className="min-h-tap min-w-0 flex-1 py-2 font-normal text-ink focus:outline-none" {...input} />
        {trailing}
      </div>
    </div>
  );
}
