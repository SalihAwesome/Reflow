'use client';

import Image from 'next/image';
import { ImageOff } from 'lucide-react';
import { useState } from 'react';
import { boxPhotoHref } from '../../lib/console-review/routes';
import type { MedicineReview } from '../../lib/console-review/model';
import type { ShellLanguage } from '../../lib/shell/routes';
import { reviewCopy } from './copy';

export function ReviewPhoto({ lang, caseId, medicine, pending, thumbnail = false }: {
  lang: ShellLanguage; caseId: string; medicine: MedicineReview; pending: boolean; thumbnail?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const copy = reviewCopy[lang];
  const available = medicine.photo === 'available' && !failed;
  // The thumbnail repeats the photo shown in the medicines section, so it stays out of the accessibility tree.
  if (thumbnail) {
    return available
      ? <Image src={boxPhotoHref(caseId, medicine.id)} alt="" width={48} height={48} unoptimized onError={() => setFailed(true)}
          className="size-12 shrink-0 rounded-control border border-line bg-paper object-contain" />
      : <span className="grid size-12 shrink-0 place-items-center rounded-control border border-line bg-canvas text-muted-ink">
          <ImageOff size={20} strokeWidth={1.75} aria-hidden="true" />
        </span>;
  }
  if (available) {
    return <Image src={boxPhotoHref(caseId, medicine.id)} alt={copy.photo + ' · ' + medicine.name}
      width={240} height={160} unoptimized onError={() => setFailed(true)}
      className="h-32 w-full rounded-control border border-line bg-paper object-contain" />;
  }
  return (
    <div className="flex h-32 flex-col items-center justify-center gap-2 rounded-control border border-dashed border-line-strong bg-canvas p-3 text-center text-caption text-muted-ink">
      <ImageOff size={22} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
      {medicine.photo === 'removed' ? (pending ? copy.photoPending : copy.removed) : copy.missingPhoto}
    </div>
  );
}
