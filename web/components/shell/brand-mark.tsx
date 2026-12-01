export function BrandMark({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" aria-hidden="true" className="shrink-0">
      <path d="M10.5 0h15L36 10.5v15L25.5 36h-15L0 25.5v-15z" fill="var(--color-brass)" />
      <path d="M8 13.5q2.5-2.5 5 0t5 0 5 0 5 0M8 19q2.5-2.5 5 0t5 0 5 0 5 0M8 24.5q2.5-2.5 5 0t5 0 5 0 5 0"
        fill="none" stroke="var(--color-brand-deep)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
