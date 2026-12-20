import { viewToW } from './rotation';
import { rotationOf } from '../state/store';
import { useEffect, useRef, useState } from 'react';
import { Html } from '@react-three/drei';
import { beginTyped, cancelTyped, parseMm, type TypedSession } from './typedMove';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { ExtraPanel, Vec3 } from '../domain/types';
import { sectionExtents } from '../domain/geometry';
import { useStore } from '../state/store';
import type { Model } from '../engine/model';
import { movePanelPatch, ownGeometryPatch } from '../engine/panelEdit';
import { extraGlassGap } from '../engine/extraMembers';
import { cadBlock, dragGuard } from './CadControls';
import { FREE_HINT, freeDrag, snapTol, stepRound } from './dragSnap';
import { groupOthers, movePanelsPatches, movePatches, panelGroupOthers } from './group';

// ============================================================================
// Mover una tabla agregada (tecla M): flechas en X, Y y Z. De a 5 mm, con imán
// a las caras de los perfiles (un borde de la tabla contra o a ras de una cara).
// ============================================================================

const AX = ['x', 'y', 'z'] as const;
const COLORS = ['#ff5a5a', '#4cd964', '#4aa3ff'];
const NAMES = ['izquierda/derecha', 'adelante/atrás', 'arriba/abajo'];

export default function PanelMoveGizmo({ pkey, model }: { pkey: string; model: Model }) {
  const { camera, gl } = useThree();
  // la manija desaparece (terminó de mover / copiar / estirar) sin 'salir' el mouse: la manito no queda pegada
  useEffect(() => () => void (gl.domElement.style.cursor = ''), [gl]);
  const catalog = useStore((s) => s.catalog);
  const project = useStore((s) => s.projects.find((p) => p.id === s.currentId)!);
  const [hot, setHot] = useState<number | null>(null);
  // casillero para escribir cuánto mover en el eje tocado (no bloquea: se puede seguir arrastrando)
  const [typeK, setTypeK] = useState<0 | 1 | 2 | null>(null);
  const [typed, setTyped] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const sess = useRef<TypedSession | null>(null);
  // al cerrar el movimiento sin Enter, lo escrito se descarta
  useEffect(() => () => cancelTyped(sess.current), []);
  useEffect(() => {
    if (typeK === null) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && /INPUT|TEXTAREA|SELECT/.test(t.tagName)) return;
      if (!e.ctrlKey && !e.metaKey && !e.altKey && /^[0-9.,-]$/.test(e.key)) inputRef.current?.focus();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [typeK]);
  const baseKey = pkey.split('~')[0];
  const def = (project.extraPanels ?? []).find((d) => `tabla-extra-${d.id}` === baseKey);
  const parts = model.assembly.panels.filter((p) => p.key.split('~')[0] === baseKey);
  if (!def || !parts.length) return null;
  const lo = [0, 1, 2].map((i) => Math.min(...parts.map((p) => p.min[i])));
  const hi = [0, 1, 2].map((i) => Math.max(...parts.map((p) => p.min[i] + p.size[i])));
  const c: Vec3 = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, hi[2] + 4];
  const L = 90;

  /** prepara el movimiento en el eje k (la tabla y lo demás seleccionado); devuelve cómo aplicar d mm */
  const prepare = (k: 0 | 1 | 2) => {
    const st = useStore.getState();
    const dcur = (st.current().extraPanels ?? []).find((d) => d.id === def.id);
    if (!dcur) return null;
    const own = ownGeometryPatch(dcur, parts);
    const d0: ExtraPanel = { ...dcur, ...(own ?? {}) };
    if (!d0.plane && !(d0.outline && d0.outline.length >= 3)) return null;
    const glass = parts[0].look.core === 'vidrio' || parts[0].look.core === 'acrilico';
    const z0 = d0.restOn ? lo[2] - (glass ? extraGlassGap(d0) : 0) : d0.z ?? lo[2] - (glass ? extraGlassGap(d0) : 0);
    const pg = panelGroupOthers(project, model, pkey);
    const mg = groupOthers(project, model, pkey);
    if (own || Object.keys(pg.own).length) st.updateExtras({}, { ...pg.own, ...(own ? { [def.id]: own } : {}) });
    const count = 1 + pg.items.length + mg.length;
    return { count, apply: (d: number) => useStore.getState().updateExtras(movePatches(mg, k, d), { ...movePanelsPatches(pg.items, k, d), [def.id]: movePanelPatch(d0, k, d, z0) }) };
  };
  const onType = (v: string) => {
    setTyped(v);
    if (typeK === null) return;
    if (!sess.current) {
      const mv = prepare(typeK);
      if (!mv) return;
      sess.current = beginTyped(mv.apply);
    }
    const d = parseMm(v);
    sess.current.apply(d);
    useStore.getState().setAddHint(`Vista previa: ${d > 0 ? '+' : ''}${d} mm en ${AX[typeK].toUpperCase()} (${NAMES[typeK]}) · Enter para dejarlo · Esc cancela`);
  };
  const cancel = () => {
    cancelTyped(sess.current);
    sess.current = null;
    setTyped('');
    useStore.getState().setAddHint(null);
  };
  const commitTyped = () => {
    if (typeK === null || !sess.current) return;
    const d = parseMm(typed);
    sess.current = null;
    setTyped('');
    useStore.getState().setAddHint(d ? `Movido ${d > 0 ? '+' : ''}${d} mm en ${AX[typeK].toUpperCase()} (${NAMES[typeK]}) · podés escribir otro número o seguir arrastrando` : null);
    setTimeout(() => useStore.getState().setAddHint(null), 2500);
  };

  const onDown = (k: 0 | 1 | 2) => (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    // lo que se estaba escribiendo sin Enter se descarta
    const hadPreview = !!sess.current;
    if (hadPreview) cancel();
    else if (typeK !== k) setTyped('');
    setTypeK(k);
    if (hadPreview || useStore.getState().current() !== project) return;
    const st = useStore.getState();
    const dcur = (st.current().extraPanels ?? []).find((d) => d.id === def.id);
    if (!dcur) return;
    const own = ownGeometryPatch(dcur, parts);
    const d0: ExtraPanel = { ...dcur, ...(own ?? {}) };
    if (!d0.plane && !(d0.outline && d0.outline.length >= 3)) return;
    cadBlock.active = true;
    const glass = parts[0].look.core === 'vidrio' || parts[0].look.core === 'acrilico';
    const z0 = d0.restOn ? lo[2] - (glass ? extraGlassGap(d0) : 0) : d0.z ?? lo[2] - (glass ? extraGlassGap(d0) : 0);
    // selección múltiple: las otras tablas y piezas sueltas se mueven lo mismo
    const pg = panelGroupOthers(project, model, pkey);
    const mg = groupOthers(project, model, pkey);
    if (own || Object.keys(pg.own).length) st.updateExtras({}, { ...pg.own, ...(own ? { [def.id]: own } : {}) });
    const count = 1 + pg.items.length + mg.length;
    // imán: bordes de la tabla contra / a ras de las caras de los perfiles cercanos
    const snaps: { d: number; label: string }[] = [];
    for (const m of model.assembly.members) {
      const pr = catalog.profiles.find((p) => p.id === m.profileId);
      if (!pr) continue;
      const ext = sectionExtents(m, pr);
      const mlo = (i: number) => (m.axis === AX[i] ? m.start[i] : m.start[i] - ext[AX[i]] / 2);
      const mhi = (i: number) => (m.axis === AX[i] ? m.start[i] + m.length : m.start[i] + ext[AX[i]] / 2);
      // cerca de la tabla en los otros dos ejes
      if (!([0, 1, 2] as const).filter((i) => i !== k).every((i) => mhi(i) > lo[i] - 150 && mlo(i) < hi[i] + 150)) continue;
      for (const f of [mlo(k), mhi(k)]) for (const b of [lo[k], hi[k]]) snaps.push({ d: f - b, label: `cara de ${m.id}` });
    }
    const el = gl.domElement;
    const ray = new THREE.Raycaster();
    const u: Vec3 = [0, 0, 0];
    u[k] = 1;
    const vw = viewToW(rotationOf(useStore.getState().current(), pkey));
    const P0 = vw.pt(c);
    const U = vw.dir(u).normalize();
    const tol = snapTol(camera, camera.position.distanceTo(P0));
    const param = (ev: PointerEvent) => {
      const r = el.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), camera);
      const w0 = P0.clone().sub(ray.ray.origin);
      const b = U.dot(ray.ray.direction);
      const d = U.dot(w0);
      const e2 = ray.ray.direction.dot(w0);
      const den = 1 - b * b;
      return den < 1e-6 ? null : (b * e2 - d) / den;
    };
    const t0 = param(e.nativeEvent);
    let raf = 0;
    let pending: { d: number; label?: string } | null = null;
    const move = (ev: PointerEvent) => {
      const t = param(ev);
      if (t === null || t0 === null) return;
      const want = t - t0;
      const free = freeDrag(ev);
      const near = free ? undefined : snaps.filter((s) => Math.abs(s.d - want) < tol).sort((a, b) => Math.abs(a.d - want) - Math.abs(b.d - want))[0];
      pending = near ? { d: near.d, label: near.label } : { d: stepRound(want, free) };
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          if (!pending) return;
          useStore.getState().updateExtras(movePatches(mg, k, pending.d), { ...movePanelsPatches(pg.items, k, pending.d), [def.id]: movePanelPatch(d0, k, pending.d, z0) });
          useStore.getState().setAddHint(`Moviendo ${count > 1 ? `${count} piezas` : 'la tabla'} (${NAMES[k]}): ${Math.round(pending.d * 10) / 10} mm${pending.label ? ` · imán: ${pending.label}` : ''} · ${free ? 'libre, de a 1 mm' : FREE_HINT}`);
        });
    };
    const up = () => {
      cadBlock.active = false;
      dragGuard.until = performance.now() + 150;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setTimeout(() => useStore.getState().setAddHint(null), 1500);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  return (
    <group position={c} userData={{ noPick: true }}>
      {([0, 1, 2] as const).map((k) =>
        ([1, -1] as const).map((s) => {
          const dir = new THREE.Vector3(k === 0 ? s : 0, k === 1 ? s : 0, k === 2 ? s : 0);
          const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
          const col = hot === k ? '#ffd166' : COLORS[k];
          return (
            <group key={`${k}${s}`} quaternion={q} onPointerDown={onDown(k)} onPointerOver={(e) => (e.stopPropagation(), setHot(k), (gl.domElement.style.cursor = 'grab'))} onPointerOut={() => (setHot(null), (gl.domElement.style.cursor = ''))}>
              <mesh position={[0, L / 2 + 10, 0]} renderOrder={8}>
                <cylinderGeometry args={[3.5, 3.5, L, 10]} />
                <meshBasicMaterial color={col} depthTest={false} transparent />
              </mesh>
              <mesh position={[0, L + 20, 0]} renderOrder={8}>
                <coneGeometry args={[11, 26, 16]} />
                <meshBasicMaterial color={col} depthTest={false} transparent />
              </mesh>
            </group>
          );
        }),
      )}
      {typeK !== null && (
        <Html position={[0, 0, 0]} zIndexRange={[30, 0]} style={{ transform: 'translate(24px, 18px)' }}>
          <div onPointerDown={(e) => e.stopPropagation()} style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'rgba(16,18,22,0.92)', border: `1px solid ${COLORS[typeK]}`, borderRadius: 4, padding: '3px 6px', whiteSpace: 'nowrap', font: '12px system-ui' }}>
            <span style={{ color: COLORS[typeK], fontWeight: 700 }}>{AX[typeK].toUpperCase()}</span>
            <input
              ref={inputRef}
              className="inp"
              inputMode="decimal"
              placeholder="± mm"
              value={typed}
              style={{ width: 64, padding: '1px 4px' }}
              onChange={(e) => onType(e.target.value)}
              onBlur={() => sess.current && cancel()}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') commitTyped();
                else if (e.key === 'Escape') (cancel(), inputRef.current?.blur());
              }}
            />
            <span style={{ color: '#aaa' }}>mm · Enter</span>
            <span style={{ color: '#777', cursor: 'pointer', marginLeft: 2 }} title="Cerrar" onClick={() => (cancel(), setTypeK(null))}>
              ×
            </span>
          </div>
        </Html>
      )}
      <mesh renderOrder={8}>
        <sphereGeometry args={[7, 14, 10]} />
        <meshBasicMaterial color="#ffffff" depthTest={false} transparent />
      </mesh>
    </group>
  );
}
