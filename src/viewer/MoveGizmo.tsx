import { useState } from 'react';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { Axis, Member, Vec3 } from '../domain/types';
import { otherAxis, sectionExtents } from '../domain/geometry';
import { useStore } from '../state/store';
import type { Model } from '../engine/model';
import { cadBlock, dragGuard } from './CadControls';
import { groupOthers, movePatches } from './group';

// ============================================================================
// Mover un perfil agregado (tecla M): flechas sobre los dos ejes en los que se
// puede correr. Se arrastra con el mouse, de a 5 mm; la cámara no se mueve.
// ============================================================================

const COLORS: Record<Axis, string> = { x: '#ff5a5a', y: '#4cd964', z: '#4aa3ff' };
const NAMES: Record<Axis, string> = { x: 'izquierda/derecha', y: 'adelante/atrás', z: 'arriba/abajo' };

export default function MoveGizmo({ m, model }: { m: Member; model: Model }) {
  const { camera, gl } = useThree();
  const project = useStore((s) => s.projects.find((p) => p.id === s.currentId)!);
  const def = (project.extraMembers ?? []).find((e) => `extra-${e.id}` === m.key);
  const [hot, setHot] = useState<string | null>(null);
  const [snapAt, setSnapAt] = useState<Vec3 | null>(null);
  const catalog = useStore((s) => s.catalog);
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
  const toW = (v: Vec3) => new THREE.Vector3(v[0], v[2], -v[1]);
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

  const onDown = (axis: Axis, field: Field) => (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    cadBlock.active = true;
    const el = gl.domElement;
    const ray = new THREE.Raycaster();
    const u: Vec3 = [0, 0, 0];
    u[axis === 'x' ? 0 : axis === 'y' ? 1 : 2] = 1;
    const P0 = toW(c);
    const U = toW(u).normalize();
    const kk = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
    const start = field === 'abs' ? m.start[kk] : def[field];
    const w0 = c[kk]; // coordenada del centro del perfil al empezar
    const tg = targets(axis, field);
    // selección múltiple: las demás piezas sueltas se corren lo mismo
    const group = field === 'abs' ? groupOthers(project, model, m.key) : [];
    // tolerancia del imán: ~12 px en pantalla, expresada en mm
    const dist = camera.position.distanceTo(toW(c));
    const tol = Math.max(4, Math.min(40, dist * 0.012));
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
      const near = tg.filter((x) => Math.abs(x.v - want) < tol).sort((a, b) => Math.abs(a.v - want) - Math.abs(b.v - want))[0];
      if (near) {
        pending = start + (near.v - w0);
        label = near.label;
        const sp: Vec3 = [...c];
        sp[kk] = near.v;
        snapPt = sp;
      } else {
        pending = start + Math.round((want - w0) / 5) * 5;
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
            useStore.getState().updateExtraMembers({ ...movePatches(group, kk, pending - start), [def.id]: { start: st, length: m.length } });
          } else useStore.getState().updateExtraMember(def.id, { [field]: pending });
          setSnapAt(snapPt);
          useStore.getState().setAddHint(`Moviendo ${group.length ? `${group.length + 1} piezas` : m.id} (${NAMES[axis]}): ${Math.round((pending - start) * 10) / 10} mm${label ? ` · imán: ${label}` : ''}`);
        });
    };
    const up = () => {
      cadBlock.active = false;
      setSnapAt(null);
      dragGuard.until = performance.now() + 150;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setTimeout(() => useStore.getState().setAddHint(null), 1500);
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
            </group>
          );
        }),
      )}
      <mesh renderOrder={8}>
        <sphereGeometry args={[7, 14, 10]} />
        <meshBasicMaterial color="#ffffff" depthTest={false} transparent />
      </mesh>
    </group>
    </>
  );
}
