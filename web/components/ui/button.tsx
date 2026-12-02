import type { ComponentProps } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils';

export const buttonVariants = cva(
  'press-feedback inline-flex min-h-tap touch-manipulation select-none items-center justify-center gap-2 rounded-control px-5 py-2 text-ui font-semibold disabled:cursor-not-allowed disabled:opacity-50',
  {
    variants: {
      variant: {
        default: 'bg-brand text-paper shadow-lift hover:bg-board active:bg-board',
        inverse: 'bg-board-ink text-board hover:bg-paper active:bg-paper focus-visible:outline-lamp',
        outline: 'border border-line-strong bg-surface text-ink hover:border-brand hover:bg-brand-soft active:bg-brand-soft',
        danger: 'bg-red-strong text-paper shadow-lift hover:bg-red-ink active:bg-red-ink',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);

export function Button({
  className,
  variant,
  type = 'button',
  ...props
}: ComponentProps<'button'> & VariantProps<typeof buttonVariants>) {
  return (
    <button
      data-slot="button"
      type={type}
      className={cn(buttonVariants({ variant }), className)}
      {...props}
    />
  );
}
