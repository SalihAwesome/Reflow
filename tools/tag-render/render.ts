import { fileURLToPath } from 'node:url';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import arPlan from '../../shared/templates/ar/plan.json' with { type: 'json' };
import enPlan from '../../shared/templates/en/plan.json' with { type: 'json' };
import arTag from '../../shared/templates/ar/tag-render.json' with { type: 'json' };
import enTag from '../../shared/templates/en/tag-render.json' with { type: 'json' };
import { decodeBitmap, packBitmap, panel } from './bitmap.ts';

const fontFamily = 'Reflow Tag Arabic';
const fontFile = fileURLToPath(new URL('../../web/app/fonts/NotoSansArabic.woff2', import.meta.url));
const copy = {
  ar: { slot: arPlan['plan.slot.iftar'].text, amount: arTag['tag.preview.two-tablets'].text, direction: 'rtl' },
  en: { slot: enPlan['plan.slot.iftar'].text, amount: enTag['tag.preview.two-tablets'].text, direction: 'ltr' },
} as const;

export function registerTagFont() {
  if (!GlobalFonts.has(fontFamily) && !GlobalFonts.registerFromPath(fontFile, fontFamily)) {
    throw new Error('Could not register the bundled Noto Sans Arabic font');
  }
  return fontFamily;
}

export function renderTagSample(language: keyof typeof copy) {
  const { width, height } = panel;
  const canvas = createCanvas(width, height);
  const context = canvas.getContext('2d');
  const { slot, amount, direction } = copy[language];
  const family = registerTagFont();

  context.fillStyle = '#fff';
  context.fillRect(0, 0, width, height);
  context.fillStyle = '#000';
  context.direction = direction;
  context.textAlign = 'center';
  context.textBaseline = 'alphabetic';
  context.font = `bold 38px "${family}"`;
  context.fillText(slot, width / 2, 86);
  context.fillRect(30, 103, 140, 2);
  context.font = `30px "${family}"`;
  context.fillText(amount, width / 2, 146);

  const packed = packBitmap(context.getImageData(0, 0, width, height).data);
  const monochrome = context.createImageData(width, height);
  monochrome.data.set(decodeBitmap(packed));
  context.putImageData(monochrome, 0, 0);
  return { packed, png: canvas.toBuffer('image/png') };
}
