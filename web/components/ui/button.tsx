import type { ComponentProps } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils';

const variants = cva(
  'press-feedback inline-flex min-h-tap min-w-tap gap-2 touch-manipulation select-none items-center justify-center rounded-control px-4 py-2 text-ui font-semibold disabled:cursor-not-allowed disabled:opacity-60',
  {
    variants: {
      variant: {
        default: 'bg-brand text-paper hover:bg-brand-deep active:bg-brand-deep',
        inverse: 'bg-paper text-brand-deep hover:bg-brand-soft active:bg-brand-soft focus-visible:outline-brand',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);

// Links share the look of a button. Merging lets a caller's class replace a default one.
export function buttonVariants(options?: Parameters<typeof variants>[0]) {
  return cn(variants(options));
}

export function Button({
  className,
  variant,
  type = 'button',
  ...props
}: ComponentProps<'button'> & VariantProps<typeof variants>) {
  return (
    <button
      data-slot="button"
      type={type}
      className={cn(variants({ variant }), className)}
      {...props}
    />
  );
}
