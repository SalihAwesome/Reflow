import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { extname } from 'node:path';
import ts from 'typescript';
import { expect, test } from 'vitest';

const themeFile = new URL('../app/globals.css', import.meta.url);
const roots = ['app', 'components'].map((name) => new URL(`../${name}/`, import.meta.url));
const sourceExtensions = new Set(['.tsx', '.jsx', '.ts', '.js', '.mjs', '.mts', '.cjs', '.cts', '.css']);
const physicalDirection = /^(?:(?:ml|mr|pl|pr|left|right)-|text-(?:left|right)$)/;
const arbitraryUtility = /^(?:(?:[\w-]+-)?\[|[\w-]+-\((?:[\w-]+:)?--[\w-]+\))|\/(?:\[|\(--[\w-]+\))/;

function forbiddenClasses(source) {
  return source.split(/\s+/).filter((token) => {
    const utility = token
      .split(/:(?![^\[]*\])(?![^(]*\))/).at(-1)
      .replace(/^!?-?/, '').replace(/!$/, '');
    return physicalDirection.test(utility) || arbitraryUtility.test(utility);
  });
}

function classStrings(path, source) {
  if (extname(path) === '.css') {
    return Array.from(source.matchAll(/@apply\s+([^;{}]+);/g), ([, values]) => values);
  }
  const strings = [];
  function visit(node) {
    if (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node)) strings.push(node.text);
    node.forEachChild(visit);
  }
  visit(ts.createSourceFile(path, source, ts.ScriptTarget.Latest));
  return strings;
}

function relativeLuminance(hex) {
  const components = hex.match(/[\da-f]{2}/gi).map((channel) => {
    const value = Number.parseInt(channel, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * components[0] + 0.7152 * components[1] + 0.0722 * components[2];
}

test('the text tokens meet 4.5:1 contrast on their surfaces', () => {
  expect(existsSync(themeFile), 'app/globals.css declares the design tokens').toBe(true);
  const theme = readFileSync(themeFile, 'utf8');
  const colors = new Map(Array.from(
    theme.matchAll(/--color-([\w-]+):\s*#([\da-f]{6})\s*;/gi),
    ([, name, value]) => [name, value],
  ));
  const pairs = [
    ['ink', 'canvas'], ['ink', 'surface'], ['muted-ink', 'canvas'], ['muted-ink', 'surface'],
    ['ink', 'welcome'], ['brand', 'welcome'], ['muted-ink', 'welcome'], ['brand-deep', 'welcome'],
    ['simulated-ink', 'sky'], ['amber-ink', 'dawn'], ['dusk', 'evening'], ['brand', 'brand-soft'],
    ['paper', 'brand'], ['paper', 'brand-deep'], ['brand-on-dark', 'brand-deep'], ['brand-on-dark', 'brand'],
    ['amber-surface', 'brand-deep'], ['amber-surface', 'brand'],
    ['brand-deep', 'brand-soft'], ['muted-ink', 'brand-soft'], ['brand', 'canvas'],
    ...['keep', 'move', 'adjust', 'prescriber', 'unscheduled', 'green', 'amber', 'red', 'fake', 'simulated']
      .map((state) => [`${state}-ink`, `${state}-surface`]),
  ];
  for (const [text, background] of pairs) {
    expect(colors.has(text), text).toBe(true);
    expect(colors.has(background), background).toBe(true);
    const first = relativeLuminance(colors.get(text));
    const second = relativeLuminance(colors.get(background));
    const ratio = (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
    expect(ratio, `${text} on ${background}`).toBeGreaterThanOrEqual(4.5);
  }
});

test('rejects arbitrary values and physical directions, including variants', () => {
  expect(forbiddenClasses('text-[13px] bg-[#1a2b3c] md:ml-4 rtl:text-right -start-2 ps-4 text-start'))
    .toEqual(['text-[13px]', 'bg-[#1a2b3c]', 'md:ml-4', 'rtl:text-right']);
  const variants = "cn('max-md:!-mr-2', 'focus:w-[calc(100%-1rem)]', 'bg-brand/[.5]', 'w-(--size)')";
  expect(classStrings('example.tsx', variants).flatMap(forbiddenClasses))
    .toEqual(['max-md:!-mr-2', 'focus:w-[calc(100%-1rem)]', 'bg-brand/[.5]', 'w-(--size)']);
  expect(forbiddenClasses('text-(length:--label-font) hover:bg-(color:--brand) bg-brand/(--alpha)'))
    .toEqual(['text-(length:--label-font)', 'hover:bg-(color:--brand)', 'bg-brand/(--alpha)']);
});

test('app and component source uses design tokens and logical direction classes', () => {
  const violations = [];
  for (const root of roots) {
    if (!existsSync(root)) continue;
    for (const file of readdirSync(root, { recursive: true, withFileTypes: true })) {
      if (!file.isFile() || !sourceExtensions.has(extname(file.name))) continue;
      const path = `${file.parentPath}/${file.name}`;
      const classes = classStrings(path, readFileSync(path, 'utf8'));
      for (const utility of classes.flatMap(forbiddenClasses)) {
        violations.push(`${file.name}: ${utility}`);
      }
    }
  }
  expect(violations).toEqual([]);
});
