'use client';

import { CircleAlert, CircleCheck } from 'lucide-react';
import { startTransition, useEffect, useRef, type FormEvent, type ReactNode } from 'react';
import { cn } from '../../lib/utils';

export const accountPanel = 'rounded-panel border border-line bg-surface p-4 sm:p-6';

// React resets a form after its action. Sending the fields this way keeps what was typed, so one mistake costs one field.
export function keepFields(action: (form: FormData) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
    startTransition(() => action(form));
  };
}

// `attempt` is the result object. A new one moves focus here again, so a screen reader repeats a repeated failure.
export function FormMessage({ tone = 'error', attempt, children }: { tone?: 'error' | 'done'; attempt?: object | null; children: ReactNode }) {
  const message = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (attempt) message.current?.focus(); }, [attempt]);
  const Icon = tone === 'done' ? CircleCheck : CircleAlert;
  return <p ref={message} role={tone === 'done' ? 'status' : 'alert'} tabIndex={-1} className={cn(
    'flex items-start gap-2 rounded-control p-3 text-body', tone === 'done' ? 'bg-green-surface text-green-ink' : 'bg-red-surface text-red-ink',
  )}>
    <Icon size={20} aria-hidden="true" className="mt-1 shrink-0" /><span className="min-w-0">{children}</span>
  </p>;
}
