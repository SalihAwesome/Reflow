import { cn } from '../../lib/utils';

// The fasting day as the sun's path from suhoor to iftar, with the next dose lit on it.
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" aria-hidden="true" className={cn('shrink-0', className)}>
      <rect x="0.75" y="0.75" width="34.5" height="34.5" rx="8.25" className="fill-board-raised stroke-board-line" strokeWidth="1.5" />
      <path d="M7 25.5a11 11 0 0 1 22 0" fill="none" className="stroke-board-muted" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M5.5 25.5h25" fill="none" className="stroke-board-muted" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="25.8" cy="17.7" r="3.6" className="fill-lamp" />
    </svg>
  );
}
