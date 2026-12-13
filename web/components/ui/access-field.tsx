import type { ComponentProps } from 'react';
import { LockKeyhole, Mail, UserRound } from 'lucide-react';
import { cn } from '../../lib/utils';

const icons = { email: Mail, password: LockKeyhole, name: UserRound };

type AccessFieldProps = ComponentProps<'input'> & {
  name: keyof typeof icons;
  label: string;
  compact?: boolean;
};

export function AccessField({ name, label, compact, ...input }: AccessFieldProps) {
  const Icon = icons[name];
  return (
    <label className={cn('grid min-w-0 gap-1.5 font-semibold', compact ? 'text-ui' : 'text-body')}>
      {label}
      <span className={cn(
        'flex min-w-0 items-center gap-3 rounded-control border bg-paper px-3 text-muted-ink',
        'focus-within:border-brand focus-within:text-brand focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand',
        input['aria-invalid'] ? 'border-red-ink' : 'border-muted-ink/70',
      )}>
        <Icon size={20} aria-hidden="true" className="shrink-0" />
        <input name={name} className="min-h-tap min-w-0 flex-1 py-2 font-normal text-ink focus:outline-none" {...input} />
      </span>
    </label>
  );
}
