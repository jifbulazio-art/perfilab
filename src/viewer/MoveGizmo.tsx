import { viewToW } from './rotation';
import { beginTyped, cancelTyped, parseMm, type TypedSession } from './typedMove';
import { rotationOf } from '../state/store';
import { useEffect, useRef, useState } from 'react';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import type { Axis, Member, Vec3 } from '../domain/types';
import { otherAxis, sectionExtents } from '../domain/geometry';
import { useStore } from '../state/store';
import type { Model } from '../engine/model';
import { cadBlock, dragGuard } from './CadControls';
import { groupOthers, movePanelsPatches, movePatches, panelGroupOthers } from './group';
import { FREE_HINT, freeDrag, snapTol, stepRound } from './dragSnap';

// ============================================================================
// Mover un perfil agregado (tecla M): flechas sobre los dos ejes en los que se
// puede correr. Se arrastra con el mouse, de a 5 mm; la cámara no se mueve.
// ============================================================================

const COLORS: Record<Axis, string> = { x: '#ff5a5a', y: '#4cd964', z: '#4aa3ff' };
const NAMES: Record<Axis, string> = { x: 'izquierda/derecha', y: 'adelante/atrás', z: 'arriba/abajo' };

export default function MoveGizmo({ m, model }: { m: Member; model: Model }) {
  const { camera, gl } = useThree();
  // la manija desaparece (terminó de mover / copiar / estirar) sin 'salir' el mouse: la manito no queda pegada
  useEffect(() => () => void (gl.domElement.style.cursor = ''), [gl]);
  const project = useStore((s) => s.projects.find((p) => p.id === s.currentId)!);
  const def = (project.extraMembers ?? []).find((e) => `extra-${e.id}` === m.key);
  const [hot, setHot] = useState<string | null>(null);
  const [snapAt, setSnapAt] = useState<Vec3 | null>(null);
  const catalog = useStore((s) => s.catalog);
  // casillero para escribir cuánto mover en el eje tocado (no bloquea: se puede seguir arrastrando)
  const [typeAxis, setTypeAxis] = useState<{ axis: Axis; field: 'pos' | 'offset' | 'abs' } | null>(null);
  const [typed, setTyped] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const sess = useRef<TypedSession | null>(null);
  // al cerrar el movimiento sin Enter, lo escrito se descarta
  useEffect(() => () => cancelTyped(sess.current), []);
  useEffect(() => {
    if (!typeAxis) return;
    // con un eje elegido, escribir un número en cualquier momento va al casillero
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && /INPUT|TEXTAREA|SELECT/.test(t.tagName)) return;
      if (!e.ctrlKey && !e.metaKey && !e.altKey && /^[0-9.,-]$/.test(e.key)) inputRef.current?.focus();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [typeAxis]);
  if (!def) return null;
  // ejes de movimiento → campo de la definición
  type Field = 'pos' | 'offset' | 'abs';
  let axes: { axis: Axis; field: Field }[] = [];
  if (def.kind === 'fijo') axes = (['x', 'y', 'z'] as const).filter((a) => !(a === 'z' && def.to === '@piso')).map((axis) => ({ axis, field: 'abs' as const }));
  else if (def.base === 'tabla') axes = [{ axis: 'x', field: 'pos' }, { axis: 'y', field: 'offset' }];
  else if (def.kind !== 'extremo') {
    const A = model.assembly.members.find((x) => x.key === def.a);
    if (!A) return null;
    axes = [{ axis: A.axis, field: 'pos' }, { axis: otherAxis(A.axis, def.dir), field: 'offset' }];
  }
  if (!axes.length) return null;
  const i = m.axis === 'x' ? 0 : m.axis === 'y' ? 1 : 2;
  const c: Vec3 = [...m.start];
  c[i] += m.length / 2;
  const L = 90;

  /** Puntos de imán sobre el eje (coordenada del mueble) con su nombre. */
  const targets = (axis: Axis, field: Field): { v: number; label: string }[] => {
    const k = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
    const box = (o: Member) => {
      const p = catalog.profiles.find((x) => x.id === o.profileId);
      const e = p ? sectionExtents(o, p) : { x: 40, y: 40, z: 40 };
      return ([0, 1, 2] as const).map((i) => {
        const ax = (['x', 'y', 'z'] as const)[i];
        return ax === o.axis ? [o.start[i], o.start[i] + o.length] : [o.start[i] - e[ax] / 2, o.start[i] + e[ax] / 2];
      });
    };
    const out: { v: number; label: string }[] = [];
    const others = model.assembly.members.filter((o) => o.key !== m.key);
    if (field === 'abs') {
      // pieza suelta: apoyarla contra otra, a ras de sus caras o centrada con ella
      const mine = box(m)[k];
      const lo = c[k] - mine[0];
      const hi = mine[1] - c[k];
      for (const o of others) {
        const b = box(o)[k];
        out.push({ v: b[0] - hi, label: `contra ${o.id}` }, { v: b[1] + lo, label: `contra ${o.id}` });
        out.push({ v: b[0] + lo, label: `a ras de ${o.id}` }, { v: b[1] - hi, label: `a ras de ${o.id}` });
        out.push({ v: (b[0] + b[1]) / 2 - (hi - lo) / 2, label: `centrado con ${o.id}` });
      }
      return out;
    }
    if (def.base === 'tabla') {
      const P = model.assembly.panels.find((x) => x.key === def.a);
      if (P) out.push({ v: P.min[k] + P.size[k] / 2, label: `centro de ${P.id}` });
    } else {
      const A = model.assembly.members.find((x) => x.key === def.a);
      if (A) {
        const bA = box(A);
        if (field === 'offset') out.push({ v: (bA[k][0] + bA[k][1]) / 2, label: `centrado en ${A.id}` });
        else {
          out.push({ v: (bA[k][0] + bA[k][1]) / 2, label: `mitad de ${A.id}` });
          // perfiles que llegan a A (cortándolo): mitad entre cada par vecino
          const stops: { v: number; id: string }[] = [{ v: bA[k][0], id: 'extremo' }, { v: bA[k][1], id: 'extremo' }];
          for (const o of others) {
            if (o.axis === axis) continue;
            const b = box(o);
            const touch = ([0, 1, 2] as const).every((i) => b[i][0] <= bA[i][1] + 2 && b[i][1] >= bA[i][0] - 2);
            if (touch && b[k][0] >= bA[k][0] - 1 && b[k][1] <= bA[k][1] + 1) stops.push({ v: (b[k][0] + b[k][1]) / 2, id: o.id });
          }
          stops.sort((a, b) => a.v - b.v);
          for (let i = 0; i < stops.length - 1; i++) {
            const a = stops[i], b = stops[i + 1];
            if (b.v - a.v < 30) continue;
            const name = a.id === 'extremo' && b.id === 'extremo' ? `mitad de ${A.id}` : `mitad entre ${a.id === 'extremo' ? `el extremo de ${A.id}` : a.id} y ${b.id === 'extremo' ? `el extremo de ${A.id}` : b.id}`;
            out.push({ v: (a.v + b.v) / 2, label: name });
          }
        }
      }
    }
    // alineado con perfiles paralelos
    for (const o of others) if (o.axis === m.axis) out.push({ v: o.start[k], label: `alineado con ${o.id}` });
    return out;
  };

  /** prepara mover en el eje (desde donde está ahora) y devuelve cómo dejarlo corrido d mm */
  const prepareDelta = (axis: Axis, field: Field) => {
    const kk = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
    if (field === 'abs') {
      const group = groupOthers(project, model, m.key);
      const pg = panelGroupOthers(project, model, m.key);
      if (Object.keys(pg.own).length) useStore.getState().updateExtras({}, pg.own);
      return (d: number) => {
        const st = [...m.start] as Vec3;
        st[kk] += d;
        useStore.getState().updateExtras({ ...movePatches(group, kk, d), [def.id]: { start: st, length: m.length } }, movePanelsPatches(pg.items, kk as 0 | 1 | 2, d));
      };
    }
    const v0 = def[field] ?? 0;
    return (d: number) => useStore.getState().updateExtraMember(def.id, { [field]: v0 + d });
  };
  // escribir los mm: vista previa al instante; Enter lo deja; Esc / clic afuera lo deshace
  const onType = (v: string) => {
    setTyped(v);
    if (!typeAxis) return;
    if (!sess.current) sess.current = beginTyped(prepareDelta(typeAxis.axis, typeAxis.field));
    const d = parseMm(v);
    sess.current.apply(d);
    useStore.getState().setAddHint(`Vista previa: ${d > 0 ? '+' : ''}${d} mm en ${typeAxis.axis.toUpperCase()} (${NAMES[typeAxis.axis]}) · Enter para dejarlo · Esc cancela`);
  };
  const cancel = () => {
    cancelTyped(sess.current);
    sess.current = null;
    setTyped('');
    useStore.getState().setAddHint(null);
  };
  const commitTyped = () => {
    if (!typeAxis || !sess.current) return;
    const d = parseMm(typed);
    sess.current = null;
    setTyped('');
    useStore.getState().setAddHint(d ? `Movido ${d > 0 ? '+' : ''}${d} mm en ${typeAxis.axis.toUpperCase()} (${NAMES[typeAxis.axis]}) · podés escribir otro número o seguir arrastrando` : null);
    setTimeout(() => useStore.getState().setAddHint(null), 2500);
  };
  const onDown = (axis: Axis, field: Field) => (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    // lo que se estaba escribiendo sin Enter se descarta (y este clic sólo elige el eje)
    const hadPreview = !!sess.current;
    if (hadPreview) cancel();
    else if (typeAxis?.axis !== axis) setTyped('');
    setTypeAxis({ axis, field });
    if (hadPreview || useStore.getState().current() !== project) return;
    cadBlock.active = true;
    const el = gl.domElement;
    const ray = new THREE.Raycaster();
    const u: Vec3 = [0, 0, 0];
    u[axis === 'x' ? 0 : axis === 'y' ? 1 : 2] = 1;
    const vw = viewToW(rotationOf(useStore.getState().current(), m.key));
    const P0 = vw.pt(c);
    const U = vw.dir(u).normalize();
    const kk = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
    const start = field === 'abs' ? m.start[kk] : def[field];
    const w0 = c[kk]; // coordenada del centro del perfil al empezar
    const tg = targets(axis, field);
    // selección múltiple: las demás piezas sueltas se corren lo mismo
    const group = field === 'abs' ? groupOthers(project, model, m.key) : [];
    const pg = field === 'abs' ? panelGroupOthers(project, model, m.key) : { items: [], own: {} };
    if (Object.keys(pg.own).length) useStore.getState().updateExtras({}, pg.own);
    // tolerancia del imán: ~5 px en pantalla, expresada en mm (antes era grande y "pegaba" de a 40 mm)
    const dist = camera.position.distanceTo(P0);
    const tol = snapTol(camera, dist);
    let t0: number | null = null;
    let raf = 0;
    let pending: number | null = null;
    let label = '';
    let snapPt: Vec3 | null = null;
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
    t0 = param(e.nativeEvent);
    const move = (ev: PointerEvent) => {
      const t = param(ev);
      if (t === null || t0 === null) return;
      const want = w0 + (t - t0);
      // Shift: sin imán, de a 1 mm · Alt: sin imán, de a 5 mm
      const free = freeDrag(ev);
      const near = ev.altKey || free ? undefined : tg.filter((x) => Math.abs(x.v - want) < tol).sort((a, b) => Math.abs(a.v - want) - Math.abs(b.v - want))[0];
      if (near) {
        pending = start + (near.v - w0);
        label = near.label;
        const sp: Vec3 = [...c];
        sp[kk] = near.v;
        snapPt = sp;
      } else {
        pending = start + stepRound(want - w0, free);
        label = '';
        snapPt = null;
      }
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          if (pending === null) return;
          if (field === 'abs') {
            const st = [...m.start] as Vec3;
            st[kk] = pending;
            useStore.getState().updateExtras({ ...movePatches(group, kk, pending - start), [def.id]: { start: st, length: m.length } }, movePanelsPatches(pg.items, kk as 0 | 1 | 2, pending - start));
          } else useStore.getState().updateExtraMember(def.id, { [field]: pending });
          setSnapAt(snapPt);
          useStore.getState().setAddHint(`Moviendo ${group.length + pg.items.length ? `${group.length + pg.items.length + 1} piezas` : m.id} en ${axis.toUpperCase()} (${NAMES[axis]}): ${Math.round((pending - start) * 10) / 10} mm${label ? ` · imán: ${label}` : ''} · ${free ? 'libre, de a 1 mm' : FREE_HINT}`);
        });
    };
    const up = () => {
      cadBlock.active = false;
      setSnapAt(null);
      dragGuard.until = performance.now() + 150;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setTimeout(() => useStore.getState().addHint?.startsWith('Moviendo') && useStore.getState().setAddHint(null), 1500);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  return (
    <>
    {snapAt && (
      <mesh position={snapAt} renderOrder={9} raycast={() => null}>
        <sphereGeometry args={[14, 16, 12]} />
        <meshBasicMaterial color="#ff5ea8" depthTest={false} transparent opacity={0.85} />
      </mesh>
    )}
    <group position={c} userData={{ noPick: true }}>
      {axes.map(({ axis, field }) =>
        ([1, -1] as const).map((s) => {
          const dir = new THREE.Vector3(axis === 'x' ? s : 0, axis === 'y' ? s : 0, axis === 'z' ? s : 0);
          const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
          const k = `${axis}${s}`;
          const col = hot === axis ? '#ffd166' : COLORS[axis];
          return (
            <group key={k} quaternion={q} onPointerDown={onDown(axis, field)} onPointerOver={(e) => (e.stopPropagation(), setHot(axis), (gl.domElement.style.cursor = 'grab'))} onPointerOut={() => (setHot(null), (gl.domElement.style.cursor = ''))}>
              <mesh position={[0, L / 2 + 10, 0]} renderOrder={8}>
                <cylinderGeometry args={[3.5, 3.5, L, 10]} />
                <meshBasicMaterial color={col} depthTest={false} transparent />
              </mesh>
              <mesh position={[0, L + 20, 0]} renderOrder={8}>
                <coneGeometry args={[11, 26, 16]} />
                <meshBasicMaterial color={col} depthTest={false} transparent />
              </mesh>
              <Html position={[0, L + 52, 0]} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none', userSelect: 'none' }}>
                <div style={{ color: COLORS[axis], fontWeight: 700, fontSize: 13, textShadow: '0 0 3px #000, 0 0 3px #000', whiteSpace: 'nowrap' }}>
                  {s > 0 ? '+' : '−'}
                  {axis.toUpperCase()}
                </div>
              </Html>
            </group>
          );
        }),
      )}
      {typeAxis && axes.some((a) => a.axis === typeAxis.axis) && (
        <Html position={[0, 0, 0]} zIndexRange={[30, 0]} style={{ transform: 'translate(24px, 18px)' }}>
          <div onPointerDown={(e) => e.stopPropagation()} style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'rgba(16,18,22,0.92)', border: `1px solid ${COLORS[typeAxis.axis]}`, borderRadius: 4, padding: '3px 6px', whiteSpace: 'nowrap', font: '12px system-ui' }}>
            <span style={{ color: COLORS[typeAxis.axis], fontWeight: 700 }}>{typeAxis.axis.toUpperCase()}</span>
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
            <span style={{ color: '#777', cursor: 'pointer', marginLeft: 2 }} title="Cerrar" onClick={() => (cancel(), setTypeAxis(null))}>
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
    </>
  );
}
