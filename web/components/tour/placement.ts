export type Spotlight = { x: number; y: number; width: number; height: number };
type Side = 'inline-end' | 'inline-start' | 'below' | 'above';
const edge = 12;
const gap = 14;

export function spotlightFor(rect: DOMRect, width: number, height: number): Spotlight {
  const x = Math.max(2, rect.left - 4);
  const y = Math.max(2, rect.top - 4);
  return {
    x, y,
    width: Math.max(0, Math.min(width - 2, rect.right + 4) - x),
    height: Math.max(0, Math.min(height - 2, rect.bottom + 4) - y),
  };
}

export function placeBubble(target: Spotlight, viewport: { width: number; height: number },
  bubble: { width: number; height: number }, rtl: boolean) {
  const start = rtl ? viewport.width - target.x - target.width : target.x;
  const end = start + target.width;
  const bottom = target.y + target.height;
  const room: Record<Side, number> = {
    'inline-end': viewport.width - end - edge, 'inline-start': start - edge,
    below: viewport.height - bottom - edge, above: target.y - edge,
  };
  const side: Side = room['inline-end'] >= bubble.width + gap ? 'inline-end'
    : room['inline-start'] >= bubble.width + gap ? 'inline-start'
      : room.below >= bubble.height + gap || room.below >= room.above ? 'below' : 'above';
  const vertical = side === 'below' || side === 'above';
  const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
  const inline = clamp(side === 'inline-end' ? end + gap : side === 'inline-start' ? start - gap - bubble.width
    : start + (target.width - bubble.width) / 2, edge, viewport.width - bubble.width - edge);
  const block = clamp(side === 'below' ? bottom + gap : side === 'above' ? target.y - gap - bubble.height
    : target.y + (target.height - bubble.height) / 2, edge, viewport.height - bubble.height - edge);
  const arrow = vertical
    ? clamp(start + target.width / 2 - inline, 18, bubble.width - 18)
    : clamp(target.y + target.height / 2 - block, 18, bubble.height - 18);
  return { side, inline, block, arrow };
}
