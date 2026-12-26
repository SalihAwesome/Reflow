import { hasAllowedTime, medicineProgress, mustIdentify, signableAlone, type ConsoleState } from './model';

// The app gets what the website's console works out from a case, so these rules are not written again there.
export function consoleForApp(state: ConsoleState) {
  if (state.kind !== 'ready' || !state.detail) return state;
  const { detail } = state;
  return { ...state, detail: { ...detail, medicines: detail.medicines.map((medicine) => ({
    ...medicine,
    progress: detail.version ? medicineProgress(medicine) : null,
    mustIdentify: mustIdentify(medicine),
    lines: medicine.lines.map((line) => ({
      ...line, needsTime: !hasAllowedTime(line), canSign: detail.version?.status === 'draft' && signableAlone(line, medicine),
    })),
  })) } };
}
