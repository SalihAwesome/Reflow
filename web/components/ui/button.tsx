import type { ComponentProps } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils';

export const buttonVariants = cva(
  'inline-flex min-h-tap touch-manipulation select-none items-center justify-center rounded-control px-4 py-2 text-ui font-semibold transition-colors duration-150 motion-reduce:transition-none disabled:opacity-50',
  {
    variants: {
      variant: {
        default: 'bg-brand text-paper hover:bg-brand-deep active:bg-brand-deep',
        inverse: 'bg-paper text-brand-deep hover:bg-brand-soft active:bg-brand-soft focus-visible:outline-paper',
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
