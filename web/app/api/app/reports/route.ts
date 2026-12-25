import { z } from 'zod';
import { answerGet, answerPost } from '../../../../lib/app-api/route';
import { unlessEnded } from '../../../../lib/app-api/session';
import { approveNormalDoses, loadRamadanReports } from '../../../../lib/ramadan/server';

const schedule = z.strictObject({ version: z.string(), doses: z.array(z.unknown()) });

export async function GET() {
  return answerGet(async () => {
    const reports = await loadRamadanReports();
    return reports.kind === 'sign-in' ? null : unlessEnded(reports, 'error');
  });
}

export async function POST(request: Request) {
  return answerPost(request, schedule, async ({ version, doses }) => {
    const reports = await loadRamadanReports();
    if (reports.kind === 'sign-in') return null;
    if (reports.kind !== 'ready') return unlessEnded({ kind: 'error' }, 'error');
    // A version that is not listed is left to the database, which says why.
    const medicines = reports.patients.find(({ versionId }) => versionId === version)?.medicines ?? [];
    return unlessEnded({ kind: await approveNormalDoses(version, medicines, doses) }, 'error');
  });
}
