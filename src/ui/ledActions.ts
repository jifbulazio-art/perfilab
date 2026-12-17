import { useStore } from '../state/store';
import type { FaceDir, LedStrip, Member, ProfileModel } from '../domain/types';
import { LED_DEFAULTS, faceAxis, memberFaces, slotsOnFace } from '../engine/leds';

const newId = () => `led-${Math.random().toString(36).slice(2, 9)}`;
const cur = () => useStore.getState().current();
const save = (leds: LedStrip[]) => useStore.getState().updateProject({ leds });

/** Cambia varias tiras de una vez (un solo paso de deshacer). */
export function updateLeds(ids: string[], patch: (l: LedStrip) => Partial<LedStrip>) {
  const set = new Set(ids);
  save(
    (cur().leds ?? []).map((l) => {
      if (!set.has(l.id)) return l;
      const p = patch(l);
      // tocar desde/hasta a mano deja de seguir al largo de la pieza (salvo que se pida de punta a punta)
      return { ...l, ...p, ...(('from' in p || 'to' in p) && !('full' in p) ? { full: false } : {}) };
    }),
  );
}

export function removeLeds(ids: string[]) {
  const set = new Set(ids);
  save((cur().leds ?? []).filter((l) => !set.has(l.id)));
  const st = useStore.getState();
  if (st.ledEdit && set.has(st.ledEdit)) st.setLedEdit(null);
}

/** Nueva tira en una canaleta: copia el aspecto de `like` (o el de la última usada); por defecto todo el largo. */
export function addLed(m: Member, face: FaceDir, slot: number, like?: LedStrip): string {
  const all = cur().leds ?? [];
  const base = like ?? all[all.length - 1];
  const { id: _i, member: _m, face: _f, slot: _s, ...look } = base ?? ({} as LedStrip);
  void _i;
  void _m;
  void _f;
  void _s;
  const l: LedStrip = { ...LED_DEFAULTS, ...(base ? look : {}), id: newId(), member: m.key, face, slot, from: like && !like.full ? Math.min(like.from, m.length) : 0, to: like && !like.full ? Math.min(like.to, m.length) : m.length, full: !like || !!like.full };
  save([...all, l]);
  useStore.getState().setLedEdit(l.id);
  return l.id;
}

/** La misma tira en todas las canaletas de la pieza que todavía no tienen (mismo desde/hasta y aspecto). */
export function copyToAllSlots(src: LedStrip, m: Member, p: ProfileModel) {
  const all = cur().leds ?? [];
  const add: LedStrip[] = [];
  for (const f of memberFaces(m))
    for (let s = 0; s < slotsOnFace(m, p, f); s++) {
      if (all.some((l) => l.member === m.key && l.face === f && (l.slot ?? 0) === s)) continue;
      add.push({ ...src, id: newId(), face: f, slot: s });
    }
  save([...all, ...add]);
  return add.length;
}

/**
 * Copia las tiras de una pieza a otras: misma canaleta relativa (la cara que mira hacia el mismo lado; si esa
 * cara no existe en la otra pieza, la equivalente girando con ella) y el mismo desde/hasta (recortado al largo).
 */
export function copyLedsToMembers(from: Member, targets: Member[], profOf: (id: string) => ProfileModel | undefined) {
  const all = cur().leds ?? [];
  const src = all.filter((l) => l.member === from.key);
  if (!src.length) return 0;
  const out = all.filter((l) => !targets.some((t) => t.key === l.member));
  let n = 0;
  for (const t of targets) {
    if (t.key === from.key) continue;
    const pt = profOf(t.profileId);
    if (!pt) continue;
    for (const l of src) {
      let face: FaceDir = l.face;
      if (faceAxis(face) === t.axis) {
        // la pieza va en otro eje: la cara equivalente es la que ocupa el lugar del eje de la original
        face = `${face[0]}${from.axis}` as FaceDir;
      }
      const slot = Math.min(slotsOnFace(t, pt, face) - 1, l.slot ?? 0);
      const scale = t.length / Math.max(1, from.length);
      const full = !!l.full || (l.from <= 0.5 && Math.abs(l.to - from.length) < 0.5);
      out.push({ ...l, id: newId(), member: t.key, face, slot, from: full ? 0 : Math.min(t.length, l.from * (Math.abs(scale - 1) < 0.01 ? 1 : scale)), to: full ? t.length : Math.min(t.length, l.to * (Math.abs(scale - 1) < 0.01 ? 1 : scale)), full });
      n++;
    }
  }
  save([...out, ...all.filter((l) => targets.some((t) => t.key === l.member) && l.member === from.key)]);
  return n;
}
