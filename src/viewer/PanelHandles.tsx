import { useState } from 'react';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { ExtraPanel, Vec3 } from '../domain/types';
import { useStore } from '../state/store';
import type { Model } from '../engine/model';
import { axisIndex, planeAxes, sectionExtents } from '../domain/geometry';
import { cadBlock, dragGuard } from './CadControls';

type Rng = [number, number];
type Box = [Rng, Rng, Rng];
const toW = (v: Vec3) => new THREE.Vector3(v[0], v[2], -v[1]);
const AXN = ['x', 'y', 'z'] as const;
const EDGE_NAME: Record<number, [string, string]> = { 0: ['izquierdo', 'derecho'], 1: ['delantero', 'trasero'], 2: ['inferior', 'superior'] };
const SIZE_NAME = ['Ancho', 'Profundidad', 'Alto'];

/**
 * Manijas para agrandar o achicar una tabla agregada: una en el medio de cada
 * borde, sobre su plano (acostada: X e Y; parada: su largo y su alto). Se
 * arrastran con imán a las caras de los perfiles. Una tabla limitada por
 * perfiles pasa a ser un rectángulo propio la primera vez.
 */
export default function PanelHandles({ pkey, model }: { pkey: string; model: Model }) {
  const project = useStore((s) => s.projects.find((p) => p.id === s.currentId)!);
  const baseKey = pkey.split('~')[0];
  const def = (project.extraPanels ?? []).find((d) => `tabla-extra-${d.id}` === baseKey);
  const parts = model.assembly.panels.filter((p) => p.key.split('~')[0] === baseKey);
  if (!def || !parts.length) return null;
  if (def.mount === 'calada' && !def.plane) return null;
  // caja de toda la tabla (si un perfil la divide, todas sus partes)
  const box: Box = [0, 1, 2].map((i) => [Math.min(...parts.map((p) => p.min[i])), Math.max(...parts.map((p) => p.min[i] + p.size[i]))] as Rng) as Box;
  const normal = def.plane?.normal ?? 'z';
  const axes = planeAxes(normal);
  const ni = axisIndex(normal) as 0 | 1 | 2;
  const glass = parts[0].look.core === 'vidrio' || parts[0].look.core === 'acrilico';
  return (
    <>
      {(axes as (0 | 1 | 2)[]).flatMap((a) =>
        ([0, 1] as const).map((side) => (
          <EdgeHandle key={`${a}${side}`} axis={a} side={side} box={box} ni={ni} other={axes[0] === a ? axes[1] : axes[0]} def={def} glass={glass} model={model} />
        )),
      )}
    </>
  );
}

function EdgeHandle({ axis, side, box, ni, other, def, glass, model }: { axis: 0 | 1 | 2; side: 0 | 1; box: Box; ni: 0 | 1 | 2; other: 0 | 1 | 2; def: ExtraPanel; glass: boolean; model: Model }) {
  const { camera, gl } = useThree();
  const catalog = useStore((s) => s.catalog);
  const [hot, setHot] = useState(false);
  const r = Math.max(9, Math.min(22, Math.max(box[0][1] - box[0][0], box[1][1] - box[1][0], box[2][1] - box[2][0]) * 0.02));
  const pos: Vec3 = [0, 0, 0];
  pos[axis] = box[axis][side] + (side ? 1 : -1) * (r + 3);
  pos[other] = (box[other][0] + box[other][1]) / 2;
  // acostada: sobre la cara de arriba; parada: en el medio del espesor
  pos[ni] = ni === 2 ? box[2][1] + 2 : (box[ni][0] + box[ni][1]) / 2;

  const onDown = (ev: ThreeEvent<PointerEvent>) => {
    if (ev.button !== 0) return;
    ev.stopPropagation();
    cadBlock.active = true;
    const st = useStore.getState();
    const d0 = (st.current().extraPanels ?? []).find((d) => d.id === def.id);
    if (!d0) return;
    const fixed = box[axis][1 - side];
    const start = box[axis][side];
    const minSize = 20;
    let apply: (at: number) => void;
    if (d0.plane) {
      // tabla entre perfiles: cambia el rango del borde sobre su plano
      const P0 = d0.plane;
      const [iu] = planeAxes(P0.normal);
      const which = axis === iu ? 'u' : 'v';
      const rg0 = P0[which];
      const delta0 = start - rg0[side]; // la caja visible puede diferir del rango (no debería)
      apply = (at) => {
        const rg: Rng = [...rg0];
        rg[side] = at - delta0;
        useStore.getState().updateExtraPanel(def.id, { plane: { ...P0, [which]: rg } });
      };
    } else {
      // contorno de partida: el propio, o el rectángulo actual si la tabla estaba limitada por perfiles
      const convert = !(d0.outline && d0.outline.length >= 3);
      const outline0: [number, number][] = convert
        ? [
            [box[0][0], box[1][0]],
            [box[0][1], box[1][0]],
            [box[0][1], box[1][1]],
            [box[0][0], box[1][1]],
          ]
        : d0.outline!.map((q) => [q[0], q[1]] as [number, number]);
      let first = true;
      apply = (at) => {
        const k = (at - fixed) / (start - fixed);
        const outline = outline0.map((q) => {
          const n: [number, number] = [q[0], q[1]];
          n[axis as 0 | 1] = fixed + (q[axis as 0 | 1] - fixed) * k;
          return [Math.round(n[0] * 10) / 10, Math.round(n[1] * 10) / 10] as [number, number];
        });
        const patch: Partial<ExtraPanel> = { outline };
        if (convert && first) {
          // deja de depender de los perfiles que la limitaban: queda a la misma altura
          Object.assign(patch, { bounds: undefined, hint: undefined, side: undefined, mount: 'apoyada', z: box[2][0] - (glass ? 2 : 0) });
        }
        first = false;
        useStore.getState().updateExtraPanel(def.id, patch);
      };
    }
    // imán: caras (y ejes) de los perfiles que pasan cerca de la tabla
    const snaps: { at: number; label: string }[] = [{ at: start, label: 'borde actual' }];
    for (const m of model.assembly.members) {
      const pr = catalog.profiles.find((p) => p.id === m.profileId);
      if (!pr) continue;
      const ext = sectionExtents(m, pr);
      const lo = (k: 0 | 1 | 2) => (m.axis === AXN[k] ? m.start[k] : m.start[k] - ext[AXN[k]] / 2);
      const hi = (k: 0 | 1 | 2) => (m.axis === AXN[k] ? m.start[k] + m.length : m.start[k] + ext[AXN[k]] / 2);
      if (hi(ni) < box[ni][0] - 80 || lo(ni) > box[ni][1] + 80) continue;
      if (hi(other) < box[other][0] - 5 || lo(other) > box[other][1] + 5) continue;
      snaps.push({ at: lo(axis), label: `cara de ${m.id}` }, { at: hi(axis), label: `cara de ${m.id}` });
      if (m.axis !== AXN[axis]) snaps.push({ at: (lo(axis) + hi(axis)) / 2, label: `eje de ${m.id}` });
    }
    const el = gl.domElement;
    const ray = new THREE.Raycaster();
    const P0w = toW(pos);
    const dirV: Vec3 = [0, 0, 0];
    dirV[axis] = 1;
    const U = toW(dirV).normalize();
    const base = pos[axis];
    let raf = 0;
    let pending: { at: number; label?: string } | null = null;
    const ok = (v: number) => (side ? v >= fixed + minSize - 0.01 : v <= fixed - minSize + 0.01);
    const move = (pe: PointerEvent) => {
      const rc = el.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((pe.clientX - rc.left) / rc.width) * 2 - 1, -((pe.clientY - rc.top) / rc.height) * 2 + 1), camera);
      const w0 = P0w.clone().sub(ray.ray.origin);
      const b = U.dot(ray.ray.direction);
      const d = U.dot(w0);
      const e2 = ray.ray.direction.dot(w0);
      const den = 1 - b * b;
      if (den < 1e-6) return;
      const t = (b * e2 - d) / den;
      let at = base + t - (side ? 1 : -1) * (r + 3);
      at = side ? Math.max(fixed + minSize, at) : Math.min(fixed - minSize, at);
      const tol = Math.max(6, Math.min(30, camera.position.distanceTo(P0w) * 0.01));
      const near = snaps.filter((s) => Math.abs(s.at - at) < tol && ok(s.at)).sort((a, c) => Math.abs(a.at - at) - Math.abs(c.at - at))[0];
      pending = near ? { at: near.at, label: near.label } : { at: Math.round(at / 5) * 5 };
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          if (!pending) return;
          apply(pending.at);
          useStore.getState().setAddHint(`${SIZE_NAME[axis]} ${Math.round(Math.abs(pending.at - fixed) * 10) / 10} mm · borde ${EDGE_NAME[axis][side]}${pending.label ? ` · imán: ${pending.label}` : ''}`);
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

  // flecha doble sobre el eje del borde (coordenadas del mueble; el cilindro va sobre Y)
  const rot: [number, number, number] = axis === 0 ? [0, 0, Math.PI / 2] : axis === 2 ? [Math.PI / 2, 0, 0] : [0, 0, 0];
  const color = hot ? '#ffd166' : '#ffb02e';
  return (
    <group position={pos}>
      <mesh onPointerDown={onDown} onPointerOver={(ev) => (ev.stopPropagation(), setHot(true), (gl.domElement.style.cursor = 'grab'))} onPointerOut={() => (setHot(false), (gl.domElement.style.cursor = ''))} renderOrder={5}>
        <sphereGeometry args={[r, 20, 14]} />
        <meshBasicMaterial color={color} transparent opacity={0.9} depthTest={false} />
      </mesh>
      <mesh rotation={rot} renderOrder={6} raycast={() => null}>
        <cylinderGeometry args={[r * 0.18, r * 0.18, r * 3.2, 8]} />
        <meshBasicMaterial color={color} transparent opacity={0.75} depthTest={false} />
      </mesh>
    </group>
  );
}
