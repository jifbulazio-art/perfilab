import { useStore } from '../state/store';
import type { Model } from '../engine/model';
import { toast } from './widgets';
import { reachLength } from '../engine/extraMembers';

/** Copia de la pieza `srcKey` a la pieza objetivo pendiente (largo, o largo + perfil + color). */
export function applyCopy(model: Model, srcKey: string) {
  const st = useStore.getState();
  const pick = st.copyPick;
  if (!pick || srcKey === pick.target) return;
  const members = model.assembly.members;
  const src = members.find((m) => m.key === srcKey);
  const dst = members.find((m) => m.key === pick.target);
  st.setCopyPick(null);
  if (!src || !dst) return;
  const project = st.current();
  const def = (project.extraMembers ?? []).find((e) => `extra-${e.id}` === dst.key);
  const done: string[] = [];
  if (pick.what === 'hasta') {
    if (!def || (def.kind !== 'libre' && def.kind !== 'extremo')) return;
    const i = dst.axis === 'x' ? 0 : dst.axis === 'y' ? 1 : 2;
    const sign = def.sign ?? 1;
    const base = sign > 0 ? dst.start[i] : dst.start[i] + dst.length;
    const L = reachLength(dst.axis, base, sign, src.key, members, st.catalog);
    st.select({ kind: 'member', key: dst.key });
    if (L == null) return toast(`${src.id} no está en la dirección hacia la que crece ${dst.id}. Elegí una pieza que esté adelante de su extremo libre (o invertí el sentido).`);
    st.updateExtraMember(def.id, { to: src.key, length: L });
    return toast(`${dst.id} llega hasta ${src.id}: ${Math.round(L * 10) / 10} mm (y lo sigue si cambian las medidas)`);
  }
  if (def) {
    const patch: Record<string, unknown> = {};
    if (Math.abs(src.length - dst.length) > 0.05) {
      if (def.kind === 'libre' || def.kind === 'extremo') Object.assign(patch, { length: src.length, to: undefined });
      else {
        const A = members.find((x) => x.key === def.a);
        const i = def.dir === 'x' ? 0 : def.dir === 'y' ? 1 : 2;
        const sign: 1 | -1 = A && dst.start[i] + dst.length / 2 < A.start[i] ? -1 : 1;
        Object.assign(patch, { kind: 'libre', sign, length: src.length });
      }
      done.push(`largo ${Math.round(src.length * 10) / 10} mm`);
    }
    if (pick.what === 'todo' && src.profileId !== dst.profileId) {
      patch.profileId = src.profileId;
      done.push('perfil');
    }
    if (Object.keys(patch).length) st.updateExtraMember(def.id, patch);
  } else if (pick.what === 'largo') {
    toast('El largo de las piezas base lo definen las medidas del panel izquierdo; sólo se puede copiar a perfiles agregados.');
  }
  if (pick.what === 'todo') {
    const c = project.memberColors?.[src.key] ?? null;
    if ((project.memberColors?.[dst.key] ?? null) !== c) {
      st.setMemberColor(dst.key, c);
      done.push('color');
    }
    const ends = project.endCaps ?? {};
    const capA = ends[`${src.key}:0`];
    const capB = ends[`${src.key}:1`];
    if (capA !== undefined || capB !== undefined) {
      const next = { ...ends };
      if (capA !== undefined) next[`${dst.key}:0`] = capA;
      if (capB !== undefined) next[`${dst.key}:1`] = capB;
      st.updateProject({ endCaps: next });
      done.push('tapas');
    }
  }
  st.select({ kind: 'member', key: dst.key });
  toast(done.length ? `Copiado de ${src.id}: ${done.join(', ')}` : `Nada para copiar: ya era igual a ${src.id}`);
}
