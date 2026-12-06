import { useState } from 'react';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { Panel, Vec3 } from '../domain/types';
import { useStore } from '../state/store';
import type { Model } from '../engine/model';
import { sectionExtents } from '../domain/geometry';
import { cadBlock, dragGuard } from './CadControls';

type Edge = { axis: 0 | 1; side: 0 | 1 };
const EDGES: Edge[] = [
  { axis: 0, side: 0 },
  { axis: 0, side: 1 },
  { axis: 1, side: 0 },
  { axis: 1, side: 1 },
];
const EDGE_NAME = ['izquierdo', 'derecho', 'delantero', 'trasero'];
const toW = (v: Vec3) => new THREE.Vector3(v[0], v[2], -v[1]);

/**
 * Manijas para agrandar o achicar una tabla agregada: una en el medio de cada
 * borde. Se arrastra sobre X o Y, con imán a las caras de los perfiles.
 * Una tabla limitada por perfiles pasa a ser un rectángulo propio la primera vez.
 */
export default function PanelHandles({ pkey, model }: { pkey: string; model: Model }) {
  const project = useStore((s) => s.projects.find((p) => p.id === s.currentId)!);
  const baseKey = pkey.split('~')[0];
  const def = (project.extraPanels ?? []).find((d) => `tabla-extra-${d.id}` === baseKey);
  const parts = model.assembly.panels.filter((p) => p.key.split('~')[0] === baseKey);
  if (!def || !parts.length || def.mount === 'calada') return null;
  // caja en planta de toda la tabla (si un perfil la divide, todas sus partes)
  const x0 = Math.min(...parts.map((p) => p.min[0]));
  const x1 = Math.max(...parts.map((p) => p.min[0] + p.size[0]));
  const y0 = Math.min(...parts.map((p) => p.min[1]));
  const y1 = Math.max(...parts.map((p) => p.min[1] + p.size[1]));
  const zTop = Math.max(...parts.map((p) => p.min[2] + p.size[2]));
  const zBot = Math.min(...parts.map((p) => p.min[2]));
  const box = [
    [x0, x1],
    [y0, y1],
  ];
  return (
    <>
      {EDGES.map((e) => (
        <EdgeHandle key={`${e.axis}${e.side}`} e={e} box={box} zTop={zTop} zBot={zBot} defId={def.id} parts={parts} model={model} />
      ))}
    </>
  );
}

function EdgeHandle({ e, box, zTop, zBot, defId, parts, model }: { e: Edge; box: number[][]; zTop: number; zBot: number; defId: string; parts: Panel[]; model: Model }) {
  const { camera, gl } = useThree();
  const catalog = useStore((s) => s.catalog);
  const [hot, setHot] = useState(false);
  const other = 1 - e.axis;
  const edgeAt = box[e.axis][e.side];
  const pos: Vec3 = [0, 0, zTop + 2];
  pos[e.axis] = edgeAt;
  pos[other] = (box[other][0] + box[other][1]) / 2;
  const r = Math.max(9, Math.min(22, Math.max(box[0][1] - box[0][0], box[1][1] - box[1][0]) * 0.02));
  // la manija queda un poco afuera del borde
  pos[e.axis] += (e.side ? 1 : -1) * (r + 3);

  const onDown = (ev: ThreeEvent<PointerEvent>) => {
    if (ev.button !== 0) return;
    ev.stopPropagation();
    cadBlock.active = true;
    const st = useStore.getState();
    const def = (st.current().extraPanels ?? []).find((d) => d.id === defId);
    if (!def) return;
    // contorno de partida: el propio, o el rectángulo actual si la tabla estaba limitada por perfiles
    const outline0: [number, number][] =
      def.outline && def.outline.length >= 3
        ? def.outline.map((q) => [q[0], q[1]] as [number, number])
        : [
            [box[0][0], box[1][0]],
            [box[0][1], box[1][0]],
            [box[0][1], box[1][1]],
            [box[0][0], box[1][1]],
          ];
    const convert = !(def.outline && def.outline.length >= 3);
    const glass = parts[0].look.core === 'vidrio' || parts[0].look.core === 'acrilico';
    const fixed = box[e.axis][1 - e.side];
    const start = box[e.axis][e.side];
    const minSize = 20;
    // imán: caras de los perfiles cerca de la altura de la tabla y el borde original
    const snaps: { at: number; label: string }[] = [{ at: start, label: 'borde actual' }];
    const ax = (['x', 'y'] as const)[e.axis];
    for (const m of model.assembly.members) {
      const pr = catalog.profiles.find((p) => p.id === m.profileId);
      if (!pr) continue;
      const ext = sectionExtents(m, pr);
      const lo = (k: 0 | 1 | 2) => (m.axis === (['x', 'y', 'z'] as const)[k] ? m.start[k] : m.start[k] - ext[(['x', 'y', 'z'] as const)[k]] / 2);
      const hi = (k: 0 | 1 | 2) => (m.axis === (['x', 'y', 'z'] as const)[k] ? m.start[k] + m.length : m.start[k] + ext[(['x', 'y', 'z'] as const)[k]] / 2);
      // sólo piezas que pasan cerca de la tabla en altura y que se cruzan con su franja
      if (hi(2) < zBot - 80 || lo(2) > zTop + 80) continue;
      const o = other as 0 | 1;
      if (hi(o) < box[o][0] - 5 || lo(o) > box[o][1] + 5) continue;
      const k = e.axis as 0 | 1;
      for (const [v, what] of [
        [lo(k), 'cara'],
        [hi(k), 'cara'],
      ] as const)
        snaps.push({ at: v, label: `${what} de ${m.id}` });
      if (m.axis !== ax) snaps.push({ at: (lo(k) + hi(k)) / 2, label: `eje de ${m.id}` });
    }
    const el = gl.domElement;
    const ray = new THREE.Raycaster();
    const P0 = toW(pos);
    const dirV: Vec3 = [0, 0, 0];
    dirV[e.axis] = 1;
    const U = toW(dirV).normalize();
    const base = pos[e.axis];
    let raf = 0;
    let pending: { at: number; label?: string } | null = null;
    let first = true;
    const apply = (at: number) => {
      const span = start - fixed;
      const nspan = at - fixed;
      const k = nspan / span;
      const outline = outline0.map((q) => {
        const n: [number, number] = [q[0], q[1]];
        n[e.axis] = fixed + (q[e.axis] - fixed) * k;
        return [Math.round(n[0] * 10) / 10, Math.round(n[1] * 10) / 10] as [number, number];
      });
      const patch: Parameters<typeof st.updateExtraPanel>[1] = { outline };
      if (convert && first) {
        // deja de depender de los perfiles que la limitaban: queda a la misma altura
        patch.bounds = undefined;
        patch.hint = undefined;
        patch.side = undefined;
        patch.mount = 'apoyada';
        patch.z = zBot - (glass ? 2 : 0);
      }
      first = false;
      useStore.getState().updateExtraPanel(defId, patch);
    };
    const move = (pe: PointerEvent) => {
      const rc = el.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((pe.clientX - rc.left) / rc.width) * 2 - 1, -((pe.clientY - rc.top) / rc.height) * 2 + 1), camera);
      const w0 = P0.clone().sub(ray.ray.origin);
      const b = U.dot(ray.ray.direction);
      const d = U.dot(w0);
      const e2 = ray.ray.direction.dot(w0);
      const den = 1 - b * b;
      if (den < 1e-6) return;
      const t = (b * e2 - d) / den;
      let at = base + t - (e.side ? 1 : -1) * (r + 3);
      // nunca más chica que el mínimo ni dada vuelta
      at = e.side ? Math.max(fixed + minSize, at) : Math.min(fixed - minSize, at);
      const tol = Math.max(6, Math.min(30, camera.position.distanceTo(P0) * 0.01));
      const near = snaps.filter((s) => Math.abs(s.at - at) < tol && (e.side ? s.at > fixed + minSize - 0.01 : s.at < fixed - minSize + 0.01)).sort((a, c) => Math.abs(a.at - at) - Math.abs(c.at - at))[0];
      pending = near ? { at: near.at, label: near.label } : { at: Math.round(at / 5) * 5 };
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          if (!pending) return;
          apply(pending.at);
          const size = Math.abs(pending.at - fixed);
          useStore.getState().setAddHint(`${e.axis === 0 ? 'Ancho' : 'Profundidad'} ${Math.round(size * 10) / 10} mm · borde ${EDGE_NAME[e.axis * 2 + e.side]}${pending.label ? ` · imán: ${pending.label}` : ''}`);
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

  // flecha doble sobre el eje del borde
  // (las coordenadas del grupo son las del mueble: Z arriba; el cilindro va sobre Y)
  const rot: [number, number, number] = e.axis === 0 ? [0, 0, Math.PI / 2] : [0, 0, 0];
  const color = hot ? '#ffd166' : '#ffb02e';
  return (
    <group position={pos}>
      <mesh onPointerDown={onDown} onPointerOver={(ev) => (ev.stopPropagation(), setHot(true), (gl.domElement.style.cursor = e.axis === 0 ? 'ew-resize' : 'ns-resize'))} onPointerOut={() => (setHot(false), (gl.domElement.style.cursor = ''))} renderOrder={5}>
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
