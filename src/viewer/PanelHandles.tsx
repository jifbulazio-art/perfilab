import { viewToW } from './rotation';
import { rotationOf } from '../state/store';
import { useState, useEffect } from 'react';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { ExtraPanel, Vec3 } from '../domain/types';
import { useStore } from '../state/store';
import type { Model } from '../engine/model';
import { axisIndex, planeAxes, sectionExtents } from '../domain/geometry';
import { cadBlock, dragGuard } from './CadControls';
import { ownGeometryPatch } from '../engine/panelEdit';
import type { Panel } from '../domain/types';
import { FREE_HINT, freeDrag, snapTol, stepRound } from './dragSnap';

type Rng = [number, number];

const r1 = (v: number) => Math.round(v * 10) / 10;
/** caja de una tabla con todas sus partes */
const boxOf = (parts: Panel[]): Box => [0, 1, 2].map((i) => [Math.min(...parts.map((p) => p.min[i])), Math.max(...parts.map((p) => p.min[i] + p.size[i]))] as Rng) as Box;

/**
 * Lo mismo para otra tabla seleccionada: `grow` = cuánto se corre el borde hacia afuera
 * (manija de borde: sólo ese borde; manija de círculo: el radio, o los 4 bordes si es rectangular).
 */
function otherPatch(d: ExtraPanel, box: Box, axis: 0 | 1 | 2, side: 0 | 1, grow: number, circleHandle: boolean): Partial<ExtraPanel> | null {
  const circ = d.shape === 'circulo' && (d.plane?.normal ?? 'z') === 'z';
  const c = [(box[0][0] + box[0][1]) / 2, (box[1][0] + box[1][1]) / 2];
  const rect = (a: Rng, b: Rng): Partial<ExtraPanel> => (d.plane ? { plane: { ...d.plane, u: [r1(a[0]), r1(a[1])], v: [r1(b[0]), r1(b[1])] } } : { outline: [[r1(a[0]), r1(b[0])], [r1(a[1]), r1(b[0])], [r1(a[1]), r1(b[1])], [r1(a[0]), r1(b[1])]] });
  if (circ) {
    // círculo: con la manija de círculo crece el radio; con una de borde, el diámetro lo que se corrió el borde
    const R = Math.max(10, (box[0][1] - box[0][0]) / 2 + (circleHandle ? grow : grow / 2));
    return rect([c[0] - R, c[0] + R], [c[1] - R, c[1] + R]);
  }
  if (circleHandle) {
    if ((d.plane?.normal ?? 'z') !== 'z') return null;
    const a: Rng = [box[0][0] - grow, box[0][1] + grow];
    const b: Rng = [box[1][0] - grow, box[1][1] + grow];
    if (a[1] - a[0] < 20 || b[1] - b[0] < 20) return null;
    if (d.plane) return rect(a, b);
    // contorno libre: se escala desde el centro
    const kx = (a[1] - a[0]) / (box[0][1] - box[0][0]);
    const ky = (b[1] - b[0]) / (box[1][1] - box[1][0]);
    return { outline: d.outline!.map((q) => [r1(c[0] + (q[0] - c[0]) * kx), r1(c[1] + (q[1] - c[1]) * ky)] as [number, number]) };
  }
  const n = d.plane?.normal ?? 'z';
  if (!(planeAxes(n) as number[]).includes(axis)) return null;
  const move = side ? grow : -grow;
  const fixed = box[axis][1 - side];
  const start = box[axis][side];
  const at = start + move;
  if (Math.abs(at - fixed) < 20 || (side ? at < fixed : at > fixed)) return null;
  if (d.plane) {
    const [iu] = planeAxes(d.plane.normal);
    const which = axis === iu ? 'u' : 'v';
    const rg: Rng = [...d.plane[which]];
    rg[side] = r1(rg[side] + move);
    return { plane: { ...d.plane, [which]: rg } };
  }
  const k = (at - fixed) / (start - fixed);
  return { outline: d.outline!.map((q) => { const v: [number, number] = [q[0], q[1]]; v[axis as 0 | 1] = fixed + (q[axis as 0 | 1] - fixed) * k; return [r1(v[0]), r1(v[1])] as [number, number]; }) };
}
type Box = [Rng, Rng, Rng];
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
  // caja de toda la tabla (si un perfil la divide, todas sus partes)
  const box: Box = [0, 1, 2].map((i) => [Math.min(...parts.map((p) => p.min[i])), Math.max(...parts.map((p) => p.min[i] + p.size[i]))] as Rng) as Box;
  const normal = def.plane?.normal ?? 'z';
  const axes = planeAxes(normal);
  const ni = axisIndex(normal) as 0 | 1 | 2;
  return (
    <>
      {def.shape === 'circulo' && normal === 'z' ? (
        // círculo: una sola manija, agranda el diámetro desde el centro
        <EdgeHandle axis={0} side={1} box={box} ni={2} other={1} def={def} parts={parts} model={model} circle />
      ) : (
        (axes as (0 | 1 | 2)[]).flatMap((a) =>
          ([0, 1] as const).map((side) => (
            <EdgeHandle key={`${a}${side}`} axis={a} side={side} box={box} ni={ni} other={axes[0] === a ? axes[1] : axes[0]} def={def} parts={parts} model={model} />
          )),
        )
      )}
    </>
  );
}

function EdgeHandle({ axis, side, box, ni, other, def, parts, model, circle }: { axis: 0 | 1 | 2; side: 0 | 1; box: Box; ni: 0 | 1 | 2; other: 0 | 1 | 2; def: ExtraPanel; parts: Panel[]; model: Model; circle?: boolean }) {
  const { camera, gl } = useThree();
  // la manija desaparece (terminó de mover / copiar / estirar) sin 'salir' el mouse: la manito no queda pegada
  useEffect(() => () => void (gl.domElement.style.cursor = ''), [gl]);
  const catalog = useStore((s) => s.catalog);
  const [hot, setHot] = useState(false);
  // mismo tamaño que las manijas de los perfiles
  const r = 10;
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
    const dcur = (st.current().extraPanels ?? []).find((d) => d.id === def.id);
    if (!dcur) return;
    // si dependía de los perfiles que la limitan, pasa a tener medidas propias (se ve igual)
    const own = ownGeometryPatch(dcur, parts);
    if (own) st.updateExtraPanel(def.id, own);
    const d0: ExtraPanel = { ...dcur, ...(own ?? {}) };
    if (!d0.plane && !(d0.outline && d0.outline.length >= 3)) {
      cadBlock.active = false;
      return;
    }
    // las otras tablas seleccionadas cambian igual (mismo borde / mismo radio)
    const others = [...new Set(st.multi.filter((k) => k.startsWith('tabla-extra-')).map((k) => k.split('~')[0]))]
      .filter((k) => k !== `tabla-extra-${def.id}`)
      .flatMap((k) => {
        const od = (st.current().extraPanels ?? []).find((x) => `tabla-extra-${x.id}` === k);
        const op = model.assembly.panels.filter((p) => p.key.split('~')[0] === k);
        if (!od || !op.length) return [];
        const oo = ownGeometryPatch(od, op);
        const d1: ExtraPanel = { ...od, ...(oo ?? {}) };
        if (!d1.plane && !(d1.outline && d1.outline.length >= 3)) return [];
        return [{ d: d1, box: boxOf(op), own: oo }];
      });
    const ownOthers = Object.fromEntries(others.filter((o) => o.own).map((o) => [o.d.id, o.own!]));
    if (Object.keys(ownOthers).length) st.updateExtras({}, ownOthers);
    const center: Vec3 = [(box[0][0] + box[0][1]) / 2, (box[1][0] + box[1][1]) / 2, (box[2][0] + box[2][1]) / 2];
    const fixed = circle ? center[axis] - (box[axis][1] - box[axis][0]) / 2 : box[axis][1 - side];
    const start = box[axis][side];
    const minSize = 20;
    let apply: (at: number) => Partial<ExtraPanel>;
    if (circle) {
      // diámetro = 2 × distancia del centro al borde; queda cuadrada alrededor del mismo centro
      apply = (at) => {
        const R = Math.max(minSize / 2, at - center[axis]);
        const r = (v: number) => Math.round(v * 10) / 10;
        const a = [r(center[0] - R), r(center[0] + R)] as Rng;
        const b = [r(center[1] - R), r(center[1] + R)] as Rng;
        return d0.plane ? { plane: { ...d0.plane, u: a, v: b } } : { outline: [[a[0], b[0]], [a[1], b[0]], [a[1], b[1]], [a[0], b[1]]] };
      };
    } else if (d0.plane) {
      // tabla entre perfiles: cambia el rango del borde sobre su plano
      const P0 = d0.plane;
      const [iu] = planeAxes(P0.normal);
      const which = axis === iu ? 'u' : 'v';
      const rg0 = P0[which];
      const delta0 = start - rg0[side]; // la caja visible puede diferir del rango (no debería)
      apply = (at) => {
        const rg: Rng = [...rg0];
        rg[side] = at - delta0;
        return { plane: { ...P0, [which]: rg } };
      };
    } else {
      const outline0: [number, number][] = d0.outline!.map((q) => [q[0], q[1]] as [number, number]);
      apply = (at) => {
        const k = (at - fixed) / (start - fixed);
        const outline = outline0.map((q) => {
          const n: [number, number] = [q[0], q[1]];
          n[axis as 0 | 1] = fixed + (q[axis as 0 | 1] - fixed) * k;
          return [Math.round(n[0] * 10) / 10, Math.round(n[1] * 10) / 10] as [number, number];
        });
        return { outline };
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
    const vw = viewToW(rotationOf(useStore.getState().current(), `tabla-extra-${def.id}`));
    const P0w = vw.pt(pos);
    const dirV: Vec3 = [0, 0, 0];
    dirV[axis] = 1;
    const U = vw.dir(dirV).normalize();
    const base = pos[axis];
    let raf = 0;
    let pending: { at: number; label?: string } | null = null;
    const ok = (v: number) => (side ? v >= fixed + minSize - 0.01 : v <= fixed - minSize + 0.01);
    const param = (pe: PointerEvent) => {
      const rc = el.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((pe.clientX - rc.left) / rc.width) * 2 - 1, -((pe.clientY - rc.top) / rc.height) * 2 + 1), camera);
      const w0 = P0w.clone().sub(ray.ray.origin);
      const b = U.dot(ray.ray.direction);
      const d = U.dot(w0);
      const e2 = ray.ray.direction.dot(w0);
      const den = 1 - b * b;
      return den < 1e-6 ? null : (b * e2 - d) / den;
    };
    // se mide desde donde se agarró la bolita (sin salto inicial)
    const tGrab = param(ev.nativeEvent) ?? 0;
    const move = (pe: PointerEvent) => {
      const t1 = param(pe);
      if (t1 === null) return;
      const t = t1 - tGrab;
      let at = base + t - (side ? 1 : -1) * (r + 3);
      at = side ? Math.max(fixed + minSize, at) : Math.min(fixed - minSize, at);
      const tol = snapTol(camera, camera.position.distanceTo(P0w));
      const free = freeDrag(pe);
      const near = free ? undefined : snaps.filter((s) => Math.abs(s.at - at) < tol && ok(s.at)).sort((a, c) => Math.abs(a.at - at) - Math.abs(c.at - at))[0];
      pending = near ? { at: near.at, label: near.label } : { at: stepRound(at, free) };
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          if (!pending) return;
          // cuánto creció: radio (círculo) o lo que se corrió el borde hacia afuera
          const grow = circle ? Math.max(minSize / 2, pending.at - center[axis]) - (box[axis][1] - box[axis][0]) / 2 : side ? pending.at - start : start - pending.at;
          const patches: Record<string, Partial<ExtraPanel>> = { [def.id]: apply(pending.at) };
          for (const o of others) {
            const pt = otherPatch(o.d, o.box, axis, side, grow, !!circle);
            if (pt) patches[o.d.id] = pt;
          }
          useStore.getState().updateExtras({}, patches);
          useStore.getState().setAddHint(`${circle ? 'Diámetro' : SIZE_NAME[axis]}${others.length ? ` (y ${others.length} tabla${others.length > 1 ? 's' : ''} más)` : ''} ${Math.round((circle ? 2 * Math.max(minSize / 2, pending.at - center[axis]) : Math.abs(pending.at - fixed)) * 10) / 10} mm${circle ? '' : ` · borde ${EDGE_NAME[axis][side]}`}${pending.label ? ` · imán: ${pending.label}` : ''} · ${free ? 'libre, de a 1 mm' : FREE_HINT}`);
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

  const color = hot ? '#ffd166' : '#ffb02e';
  return (
    <group position={pos}>
      <mesh onPointerDown={onDown} onPointerOver={(ev) => (ev.stopPropagation(), setHot(true), (gl.domElement.style.cursor = 'grab'))} onPointerOut={() => (setHot(false), (gl.domElement.style.cursor = ''))} renderOrder={5}>
        <sphereGeometry args={[r, 20, 14]} />
        <meshBasicMaterial color={color} transparent opacity={0.9} depthTest={false} />
      </mesh>
    </group>
  );
}
