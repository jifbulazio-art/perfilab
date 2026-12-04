import { useState } from 'react';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { Axis, Member, Vec3 } from '../domain/types';
import { otherAxis } from '../domain/geometry';
import { useStore } from '../state/store';
import type { Model } from '../engine/model';
import { cadBlock, dragGuard } from './CadControls';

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
  if (!def) return null;
  // ejes de movimiento → campo de la definición
  let axes: { axis: Axis; field: 'pos' | 'offset' }[] = [];
  if (def.base === 'tabla') axes = [{ axis: 'x', field: 'pos' }, { axis: 'y', field: 'offset' }];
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

  const onDown = (axis: Axis, field: 'pos' | 'offset') => (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    cadBlock.active = true;
    const el = gl.domElement;
    const ray = new THREE.Raycaster();
    const u: Vec3 = [0, 0, 0];
    u[axis === 'x' ? 0 : axis === 'y' ? 1 : 2] = 1;
    const P0 = toW(c);
    const U = toW(u).normalize();
    const start = def[field];
    let t0: number | null = null;
    let raf = 0;
    let pending: number | null = null;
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
      pending = Math.round((start + (t - t0)) / 5) * 5;
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          if (pending === null) return;
          useStore.getState().updateExtraMember(def.id, { [field]: pending });
          useStore.getState().setAddHint(`Moviendo ${m.id} (${NAMES[axis]}): ${Math.round(pending - start)} mm`);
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
  );
}
