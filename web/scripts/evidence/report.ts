export function csv(header: readonly string[], rows: ReadonlyArray<ReadonlyArray<string | number | null>>) {
  return [header, ...rows].map((row) => row.map((value) => {
    const text = String(value ?? '');
    const safe = typeof value === 'string' && /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/u.test(text) ? "'" + text : text;
    return '"' + safe.replaceAll('"', '""') + '"';
  }).join(',')).join('\n') + '\n';
}

export function rate(numerator: number, denominator: number) {
  return denominator === 0 ? 'Pending' : `${numerator}/${denominator} (${(numerator / denominator * 100).toFixed(1)}%)`;
}

export function markdownText(value: string) {
  return value.replace(/[\r\n]+/gu, ' ').replace(/[\\`*_{}[\]()<>|~!]/gu, '\\$&');
}
