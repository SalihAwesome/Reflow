import 'server-only';

import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { packBitmap, panel } from '../../../tools/tag-render/bitmap';
import { renderTemplate } from '../messages';
import type { TagSnapshot } from './model';

const family = 'Reflow Device Arabic';

function canvasRuntime() {
  // Keep the native dependency in U27's pinned tools package.
  const roots = [resolve(process.cwd(), '..'), process.cwd()];
  const root = roots.find((candidate) => existsSync(resolve(candidate, 'tools/tag-render/package.json')));
  if (!root) throw new Error('The tag renderer is missing from this deployment');
  const require = process.getBuiltinModule('node:module').createRequire(resolve(root, 'tools/tag-render/package.json'));
  const canvas = require('@napi-rs/canvas') as typeof import('../../../tools/tag-render/node_modules/@napi-rs/canvas');
  const fontPath = resolve(root, 'web/app/fonts/NotoSansArabic.woff2');
  if (!canvas.GlobalFonts.has(family) && !canvas.GlobalFonts.registerFromPath(fontPath, family)) {
    throw new Error('The tag font is unavailable');
  }
  return canvas;
}

export function renderTagImage({ language, lines }: TagSnapshot) {
  const { createCanvas } = canvasRuntime();
  const { width, height } = panel;
  const context = createCanvas(width, height).getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, width, height);
  context.fillStyle = '#000';
  context.direction = language === 'ar' ? 'rtl' : 'ltr';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  const supported = lines.length > 0 && lines.length <= 4 && lines.every(({ unit, slot, timing }) =>
    slot !== null && timing === null && (unit === 'tablet' || unit === 'prescribed-dose'));
  if (supported) {
    context.font = `23px "${family}"`;
    for (const [index, line] of lines.entries()) {
      if (line.slot === null) continue;
      const label = renderTemplate('tag-device.label.' + line.unit, { slot: line.slot, quantity: line.quantity }, language);
      context.fillText(label, width / 2, (index + 1) * height / (lines.length + 1), width - 14);
    }
  } else {
    context.font = `24px "${family}"`;
    context.fillText(renderTemplate('tag-device.label.see-plan', {}, language), width / 2, height / 2, width - 14);
  }
  return packBitmap(context.getImageData(0, 0, width, height).data);
}
