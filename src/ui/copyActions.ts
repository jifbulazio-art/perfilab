import { useStore } from '../state/store';
import type { Model } from '../engine/model';
import { toast, toast as toastFn } from './widgets';
import { reachLength } from '../engine/extraMembers';
import { copyLedsToMembers } from './ledActions';

/** Copia de la pieza `srcKey` a la(s) pieza(s) objetivo pendiente(s) (largo, o largo + perfil + color). */
export function applyCopy(model: Model, srcKey: string) {
  const st = useStore.getState();
  const pick = st.copyPick;
  if (!pick) return;
  if (pick.what === 'tabla') return;
  const what = pick.what;
  const targets = (Array.isArray(pick.target) ? pick.target : [pick.target]).filter((k) => k !== srcKey);
  if (!targets.length) return;
  if (targets.length === 1) return copyOne(model, srcKey, targets[0], what, false);
  st.setCopyPick(null);
  const src = model.assembly.members.find((m) => m.key === srcKey);
  let ok = 0;
  for (const t of targets) if (copyOne(model, srcKey, t, what, true)) ok++;
  st.select(null);
  useStore.setState({ multi: targets, selection: { kind: 'member', key: targets[0] } });
  toast(ok ? `Copiado de ${src?.id} a ${ok} pieza(s)${ok < targets.length ? ` (${targets.length - ok} sin cambios)` : ''}` : 'Nada para copiar.');
}

function copyOne(model: Model, srcKey: string, dstKey: string, what: 'largo' | 'todo' | 'hasta', quiet: boolean): boolean {
  const st = useStore.getState();
  const pick = { what, target: dstKey };
  const members = model.assembly.members;
  const src = members.find((m) => m.key === srcKey);
  const dst = members.find((m) => m.key === dstKey);
  st.setCopyPick(null);
  if (!src || !dst) return false;
  const toast = quiet ? () => {} : toastFn;
  const project = st.current();
  const def = (project.extraMembers ?? []).find((e) => `extra-${e.id}` === dst.key);
  const done: string[] = [];
  if (pick.what === 'hasta' && def?.kind === 'fijo') {
    // pieza suelta: el extremo que mira hacia esa pieza llega hasta su cara (queda fijo, no la sigue)
    const i = dst.axis === 'x' ? 0 : dst.axis === 'y' ? 1 : 2;
    const fwd = reachLength(dst.axis, dst.start[i], 1, src.key, members, st.catalog);
    const back = fwd == null ? reachLength(dst.axis, dst.start[i] + dst.length, -1, src.key, members, st.catalog) : null;
    st.select({ kind: 'member', key: dst.key });
    if (fwd == null && back == null) return (toast(`${src.id} no está en la dirección de ${dst.id}.`), false);
    const start = [...dst.start] as typeof dst.start;
    if (fwd == null) start[i] = dst.start[i] + dst.length - back!;
    st.updateExtraMember(def.id, { start, length: fwd ?? back!, to: undefined });
    toast(`${dst.id} llega hasta ${src.id}: ${Math.round((fwd ?? back!) * 10) / 10} mm`);
    return true;
  }
  if (pick.what === 'hasta') {
    if (!def || (def.kind !== 'libre' && def.kind !== 'extremo')) return false;
    const i = dst.axis === 'x' ? 0 : dst.axis === 'y' ? 1 : 2;
    const sign = def.sign ?? 1;
    const base = sign > 0 ? dst.start[i] : dst.start[i] + dst.length;
    const L = reachLength(dst.axis, base, sign, src.key, members, st.catalog);
    st.select({ kind: 'member', key: dst.key });
    if (L == null) return (toast(`${src.id} no está en la dirección hacia la que crece ${dst.id}. Elegí una pieza que esté adelante de su extremo libre (o invertí el sentido).`), false);
    st.updateExtraMember(def.id, { to: src.key, length: L });
    toast(`${dst.id} llega hasta ${src.id}: ${Math.round(L * 10) / 10} mm (y lo sigue si cambian las medidas)`);
    return true;
  }
  if (def) {
    const patch: Record<string, unknown> = {};
    const legLike = src.role === 'pata' && dst.axis === 'z' && (def.kind === 'fijo' || ((def.kind === 'libre' || def.kind === 'extremo') && (def.sign ?? 1) < 0));
    if (legLike && def.to !== '@piso') {
      // copiar de una pata a un perfil que baja → queda como pata: hasta el piso y sigue a la altura
      Object.assign(patch, { to: '@piso', ...(def.kind === 'fijo' ? { role: 'pata' } : {}) });
      done.push('pata hasta el piso');
    } else if (!legLike && Math.abs(src.length - dst.length) > 0.05) {
      if (def.kind === 'fijo') Object.assign(patch, { start: [...dst.start], length: src.length, to: undefined });
      else if (def.kind === 'libre' || def.kind === 'extremo') Object.assign(patch, { length: src.length, to: undefined });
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
  } else if (Math.abs(src.length - dst.length) > 0.05) {
    // pieza base: sólo cambia ella (se mueve su extremo final)
    const t = st.current().memberTrim?.[dst.key] ?? [0, 0];
    st.setMemberTrim(dst.key, [t[0], t[1] + src.length - dst.length]);
    done.push(`largo ${Math.round(src.length * 10) / 10} mm`);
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
    if ((project.leds ?? []).some((l) => l.member === src.key)) {
      // largo ya copiado arriba: las tiras se ubican sobre la pieza con su largo nuevo
      const fresh = { ...dst, length: done.some((d) => d.startsWith('largo')) ? src.length : dst.length, profileId: src.profileId };
      const n = copyLedsToMembers(src, [fresh], (id) => st.catalog.profiles.find((x) => x.id === id));
      if (n) done.push(`${n} tira${n > 1 ? 's' : ''} LED`);
    }
  }
  if (!quiet) st.select({ kind: 'member', key: dst.key });
  toast(done.length ? `Copiado de ${src.id}: ${done.join(', ')}` : `Nada para copiar: ya era igual a ${src.id}`);
  return done.length > 0;
}
