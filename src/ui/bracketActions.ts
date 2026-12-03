import type { Model } from '../engine/model';
import { useStore } from '../state/store';

/** Pone o quita una escuadra en un lado de una unión (se guarda en la unión). */
export function toggleBracketSide(model: Model, jointKey: string, side: number, used: boolean) {
  const cur = model.assembly.brackets.filter((b) => b.jointKey === jointKey && b.used).map((b) => b.side);
  const next = used ? cur.filter((x) => x !== side) : [...cur, side];
  const joint = model.assembly.joints.find((j) => j.key === jointKey);
  useStore.getState().setJointOverride(jointKey, { bracketSides: next, bracketCount: next.length, bracketType: joint && joint.spec.bracketType !== 'ninguna' ? joint.spec.bracketType : 'interna' });
}

export function setBracketType(jointKey: string, type: 'interna' | 'exterior') {
  useStore.getState().setJointOverride(jointKey, { bracketType: type });
}
