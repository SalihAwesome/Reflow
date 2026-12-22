import type { PatientLine, PatientPlan } from './model';

export type PlanChange = { kind: 'removed' | 'added' | 'moved'; name: string };

const medicine = (line: PatientLine) => line.productId ?? line.name;

function doses(plan: PatientPlan) {
  const found = new Map<string, { name: string; lines: string[] }>();
  for (const line of plan.lines) {
    const entry = found.get(medicine(line)) ?? { name: line.name, lines: [] };
    entry.lines.push(JSON.stringify(line.kind === 'scheduled'
      ? [line.name, line.slot, line.timing, line.quantity, line.unit] : [line.name, line.kind]));
    found.set(medicine(line), entry);
  }
  return found;
}

// What the patient would notice between the plan they follow now and the one they are asked to accept.
export function planChanges(active: PatientPlan, next: PatientPlan): PlanChange[] {
  const before = doses(active);
  const after = doses(next);
  return [
    ...[...before].filter(([id]) => !after.has(id)).map(([, { name }]) => ({ kind: 'removed' as const, name })),
    ...[...after].flatMap(([id, { name, lines }]): PlanChange[] => {
      const old = before.get(id);
      if (!old) return [{ kind: 'added', name }];
      return old.lines.toSorted().join() === lines.toSorted().join() ? [] : [{ kind: 'moved', name }];
    }),
  ];
}
