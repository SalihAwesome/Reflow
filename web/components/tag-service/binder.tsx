'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { ScanLine } from 'lucide-react';
import { Message, renderTemplate } from '../../lib/messages';
import type { ShellLanguage } from '../../lib/shell/routes';
import type { TagBoxes } from '../../lib/tag-service/server';
import { Button, buttonVariants } from '../ui/button';

type Detector = new (options: { formats: ['qr_code'] }) => {
  detect(source: ImageBitmap): Promise<{ rawValue: string }[]>;
};
const control = 'mt-1 min-h-tap w-full rounded-control border border-line bg-surface px-3 text-body';

function Copy({ id, lang }: { id: string; lang: ShellLanguage }) {
  return <Message id={'tag-device.' + id} lang={lang} params={{}} />;
}

export function TagBinder({ boxes, lang }: { boxes: TagBoxes; lang: ShellLanguage }) {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [status, setStatus] = useState<'idle' | 'reading' | 'bad-qr' | 'saving' | 'saved' | 'error'>('idle');
  const busy = status === 'reading' || status === 'saving';

  useEffect(() => {
    const events = new EventSource('/api/tag-updates');
    const refresh = () => router.refresh();
    events.addEventListener('message', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      events.close();
      window.removeEventListener('focus', refresh);
    };
  }, [router]);

  async function scan(file: File) {
    setStatus('reading');
    try {
      const BarcodeDetector = (window as Window & { BarcodeDetector?: Detector }).BarcodeDetector;
      if (!BarcodeDetector || file.size > 10_000_000) throw new Error('QR unavailable');
      const bitmap = await createImageBitmap(file);
      try {
        const detector = new BarcodeDetector({ formats: ['qr_code'] });
        const tags = (await detector.detect(bitmap)).filter(({ rawValue }) => /^[A-Za-z0-9_-]{43}$/.test(rawValue));
        if (tags.length !== 1) throw new Error('Expected a single tag QR');
        setCode(tags[0].rawValue);
        setStatus('idle');
      } finally {
        bitmap.close();
      }
    } catch {
      setStatus('bad-qr');
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const box = new FormData(event.currentTarget).get('box');
    setStatus('saving');
    try {
      const response = await fetch('/api/tag-binding', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: code.trim(), box }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new Error('Unable to link tag');
      setCode('');
      setStatus('saved');
      router.refresh();
    } catch {
      setStatus('error');
    }
  }

  return <form className="space-y-4 rounded-panel border border-line bg-surface p-4" onSubmit={save}>
    <label className={buttonVariants({ variant: 'inverse', className: 'relative w-full gap-2 border border-line focus-within:outline' })}>
      <ScanLine size={21} aria-hidden="true" />
      <Copy id="scan" lang={lang} />
      <input type="file" accept="image/*" capture="environment" className="sr-only" disabled={busy} onChange={(event) => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file) void scan(file);
      }} />
    </label>
    <label className="block font-semibold">
      <Copy id="code" lang={lang} />
      <input type="password" dir="ltr" autoComplete="off" value={code} maxLength={43} required className={control}
        onChange={(event) => setCode(event.currentTarget.value)} />
    </label>
    <div className="font-semibold">
      <label htmlFor="tag-box"><Copy id="box" lang={lang} /></label>
      <select id="tag-box" className={control} name="box" required defaultValue="">
        <option value="" disabled>{renderTemplate('tag-device.choose', {}, lang)}</option>
        {boxes.map((box) => <option key={box.id} value={box.id}>{box.name}</option>)}
      </select>
    </div>
    <Button type="submit" className="w-full" disabled={busy}><Copy id={status === 'saving' ? 'saving' : 'submit'} lang={lang} /></Button>
    {status !== 'idle' && status !== 'saving' && <p className="text-body" role={status === 'error' || status === 'bad-qr' ? 'alert' : 'status'}>
      <Copy id={status} lang={lang} />
    </p>}
  </form>;
}
