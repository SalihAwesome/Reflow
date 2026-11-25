'use client';

import Image from 'next/image';
import { ImageOff } from 'lucide-react';
import { useState } from 'react';
import { boxPhotoHref } from '../../lib/console-review/routes';
import type { MedicineReview } from '../../lib/console-review/model';
import type { ShellLanguage } from '../../lib/shell/routes';
import { reviewCopy } from './copy';

export function ReviewPhoto({ lang, caseId, medicine, pending }: {
  lang: ShellLanguage; caseId: string; medicine: MedicineReview; pending: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const copy = reviewCopy[lang];
  if (medicine.photo === 'available' && !failed) {
    return <Image src={boxPhotoHref(caseId, medicine.id)} alt={copy.photo + ' · ' + medicine.name}
      width={240} height={160} unoptimized onError={() => setFailed(true)}
      className="h-32 w-full rounded-control border border-line bg-surface object-contain" />;
  }
  return (
    <div className="flex min-h-20 items-center gap-3 rounded-control bg-canvas p-3 text-ui text-muted-ink">
      <ImageOff size={20} className="shrink-0" aria-hidden="true" />
      {medicine.photo === 'removed' ? (pending ? copy.photoPending : copy.removed) : copy.missingPhoto}
    </div>
  );
}
