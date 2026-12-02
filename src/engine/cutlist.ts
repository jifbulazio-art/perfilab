import type { Assembly, Catalog, Member } from '../domain/types';
import { round } from '../domain/geometry';
import { machiningSignature } from './joints';

export interface CutItem {
  mark: string; // marca de pieza idéntica (A, B, C...)
  profileId: string;
  profileName: string;
  nominal: string;
  length: number;
  qty: number;
  memberIds: string[];
  labels: string[];
  holes: number;
  threads: number;
  machiningSig: string;
}

export interface CutList {
  items: CutItem[];
  byProfile: { profileId: string; name: string; meters: number; pieces: number }[];
  totalMeters: number;
  pieces: number;
  holes: number;
  threads: number;
}

const markName = (i: number) => (i < 26 ? String.fromCharCode(65 + i) : `A${i - 25}`);

/** Agrupa piezas idénticas (perfil + longitud + mecanizados) en marcas. */
export function buildCutList(asm: Assembly, cat: Catalog): CutList {
  const groups = new Map<string, Member[]>();
  for (const m of asm.members) {
    const p = cat.profiles.find((x) => x.id === m.profileId)!;
    const key = `${m.profileId}|${round(m.length, 1)}|${machiningSignature(m, p)}`;
    const arr = groups.get(key) ?? [];
    arr.push(m);
    groups.set(key, arr);
  }
  const items: CutItem[] = [...groups.values()]
    .sort((a, b) => b[0].length - a[0].length || a[0].id.localeCompare(b[0].id))
    .map((ms, i) => {
      const p = cat.profiles.find((x) => x.id === ms[0].profileId)!;
      return {
        mark: markName(i),
        profileId: p.id,
        profileName: p.name,
        nominal: p.nominal,
        length: round(ms[0].length, 1),
        qty: ms.length,
        memberIds: ms.map((m) => m.id).sort(),
        labels: ms.map((m) => m.label),
        holes: ms[0].machining.filter((h) => h.kind !== 'roscado-extremo').length,
        threads: ms[0].machining.filter((h) => h.kind === 'roscado-extremo').length,
        machiningSig: machiningSignature(ms[0], p),
      };
    });
  const byProfileMap = new Map<string, { profileId: string; name: string; meters: number; pieces: number }>();
  for (const it of items) {
    const e = byProfileMap.get(it.profileId) ?? { profileId: it.profileId, name: it.profileName, meters: 0, pieces: 0 };
    e.meters += (it.length * it.qty) / 1000;
    e.pieces += it.qty;
    byProfileMap.set(it.profileId, e);
  }
  const byProfile = [...byProfileMap.values()];
  return {
    items,
    byProfile,
    totalMeters: byProfile.reduce((s, x) => s + x.meters, 0),
    pieces: items.reduce((s, x) => s + x.qty, 0),
    holes: items.reduce((s, x) => s + x.holes * x.qty, 0),
    threads: items.reduce((s, x) => s + x.threads * x.qty, 0),
  };
}

export function markOf(cl: CutList, memberId: string): string | undefined {
  return cl.items.find((i) => i.memberIds.includes(memberId))?.mark;
}
