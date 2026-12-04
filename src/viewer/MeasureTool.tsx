import { useEffect, useMemo, useRef, useState } from 'react';
import { useThree } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import type { Vec3 } from '../domain/types';
import { sectionExtents } from '../domain/geometry';
import type { Model } from '../engine/model';
import { useStore } from '../state/store';
import { clickAllowed } from './CadControls';
import ScreenDots from './ScreenDots';

// ============================================================================
// Medir: dos clics → distancia total y por eje. Los puntos se imantan a las
// esquinas "teóricas" de cada pieza (el vértice de su sección nominal, donde se
// cortarían las caras si no hubiera redondeo), a sus aristas y a sus caras planas.
// ============================================================================

type Box = { min: Vec3; max: Vec3; name: string };
interface Snap {
  p: Vec3;
  kind: 'esquina' | 'arista' | 'cara';
  name: string;
}

const VERTEX_PX = 14;
const EDGE_PX = 10;

/** Cajas nominales de piezas y tablas (con esquinas vivas). */
function boxesOf(model: Model, catalog: ReturnType<typeof useStore.getState>['catalog'], hidden: Set<string>): Box[] {
  const out: Box[] = [];
  for (const m of model.assembly.members) {
    if (hidden.has(m.key)) continue;
    const p = catalog.profiles.find((x) => x.id === m.profileId);
    if (!p) continue;
    const e = sectionExtents(m, p);
    const min: Vec3 = [0, 0, 0];
    const max: Vec3 = [0, 0, 0];
    (['x', 'y', 'z'] as const).forEach((ax, i) => {
      if (ax === m.axis) {
        min[i] = m.start[i];
        max[i] = m.start[i] + m.length;
      } else {
        min[i] = m.start[i] - e[ax] / 2;
        max[i] = m.start[i] + e[ax] / 2;
      }
    });
    out.push({ min, max, name: m.id });
  }
  for (const pn of model.assembly.panels) {
    if (hidden.has(pn.key)) continue;
    out.push({ min: [...pn.min], max: [pn.min[0] + pn.size[0], pn.min[1] + pn.size[1], pn.min[2] + pn.size[2]], name: pn.id });
    for (const st of pn.inset?.strips ?? []) out.push({ min: [...st.min], max: [st.min[0] + st.size[0], st.min[1] + st.size[1], st.min[2] + st.size[2]], name: `${pn.id} (lengüeta)` });
  }
  return out;
}

const corners = (b: Box): Vec3[] => {
  const r: Vec3[] = [];
  for (const x of [b.min[0], b.max[0]]) for (const y of [b.min[1], b.max[1]]) for (const z of [b.min[2], b.max[2]]) r.push([x, y, z]);
  return r;
};
const edges = (b: Box): [Vec3, Vec3][] => {
  const c = corners(b); // índice = 4x + 2y + z
  const out: [Vec3, Vec3][] = [];
  for (let i = 0; i < 8; i++)
    for (const bit of [1, 2, 4]) {
      const j = i | bit;
      if (j !== i) out.push([c[i], c[j]]);
    }
  return out;
};

export default function MeasureTool({ model }: { model: Model }) {
  const { camera, gl, scene } = useThree();
  const catalog = useStore((s) => s.catalog);
  const hiddenList = useStore((s) => s.flags.hidden);
  const measures = useStore((s) => s.measures);
  const [a, setA] = useState<Snap | null>(null);
  const [cur, setCur] = useState<Snap | null>(null);
  const [marks, setMarks] = useState<Vec3[]>([]);
  const st = useRef({ a });
  st.current = { a };
  const boxes = useMemo(() => boxesOf(model, catalog, new Set(hiddenList)), [model, catalog, hiddenList]);

  useEffect(() => {
    const el = gl.domElement;
    const ray = new THREE.Raycaster();
    const toW = (p: Vec3) => new THREE.Vector3(p[0], p[2], -p[1]);
    const screen = (p: Vec3, r: DOMRect) => {
      const v = toW(p).project(camera);
      return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height] as [number, number];
    };
    let lastNear: Box[] = [];
    const compute = (cx: number, cy: number): Snap | null => {
      lastNear = [];
      const r = el.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), camera);
      const root = scene.getObjectByName('mueble');
      if (!root) return null;
      const h = ray.intersectObject(root, true).find((x) => {
        const o = x.object as THREE.Object3D & { isLineSegments?: boolean; isLine2?: boolean };
        return !o.userData.noPick && !o.isLineSegments && !o.isLine2 && x.face && o.visible;
      });
      if (!h) return null;
      const q: Vec3 = [h.point.x, -h.point.z, h.point.y];
      const d = (p: Vec3) => Math.hypot(...screen(p, r).map((v, i) => v - [cx, cy][i]));
      // piezas bajo el mouse (la caja nominal contiene el punto tocado)
      const near = boxes.filter((b) => [0, 1, 2].every((i) => q[i] >= b.min[i] - 3 && q[i] <= b.max[i] + 3));
      lastNear = near;
      // esquinas (de las piezas tocadas primero, después de cualquiera cerca en pantalla)
      let best: Snap | null = null;
      let bd = VERTEX_PX;
      for (const b of near.length ? near : boxes)
        for (const c of corners(b)) {
          const dd = d(c);
          if (dd < bd) {
            bd = dd;
            best = { p: c, kind: 'esquina', name: b.name };
          }
        }
      if (best) return best;
      // aristas
      let ed = EDGE_PX;
      for (const b of near)
        for (const [p0, p1] of edges(b)) {
          const k = [0, 1, 2].find((i) => p0[i] !== p1[i]) ?? 0;
          const t = Math.max(p0[k], Math.min(p1[k], q[k]));
          const pt: Vec3 = [...p0];
          pt[k] = t;
          const dd = d(pt);
          if (dd < ed) {
            ed = dd;
            best = { p: pt.map((v) => Math.round(v * 10) / 10) as Vec3, kind: 'arista', name: b.name };
          }
        }
      if (best) return best;
      // cara plana: el punto se lleva a la cara nominal más cercana de la pieza tocada
      const b = near.sort((u, v) => (u.max[0] - u.min[0]) * (u.max[1] - u.min[1]) * (u.max[2] - u.min[2]) - (v.max[0] - v.min[0]) * (v.max[1] - v.min[1]) * (v.max[2] - v.min[2]))[0];
      if (!b) return { p: q, kind: 'cara', name: '' };
      let fi = 0;
      let fv = 0;
      let fd = Infinity;
      for (let i = 0; i < 3; i++)
        for (const v of [b.min[i], b.max[i]]) {
          const dd = Math.abs(q[i] - v);
          if (dd < fd) {
            fd = dd;
            fi = i;
            fv = v;
          }
        }
      const p: Vec3 = q.map((v) => Math.round(v * 10) / 10) as Vec3;
      p[fi] = fv;
      return { p, kind: 'cara', name: b.name };
    };
    const onMove = (e: PointerEvent) => {
      setCur(compute(e.clientX, e.clientY));
      // esquinas vivas de la pieza bajo el mouse, premarcadas
      setMarks(lastNear.flatMap(corners));
    };
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || !clickAllowed()) return;
      const s = compute(e.clientX, e.clientY);
      if (!s) return;
      const A = st.current.a;
      if (!A) return setA(s);
      useStore.getState().setMeasures([...useStore.getState().measures, { a: A.p, b: s.p }]);
      setA(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && st.current.a) {
        e.stopImmediatePropagation();
        setA(null);
      }
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('click', onClick);
    window.addEventListener('keydown', onKey, true);
    return () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('click', onClick);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [camera, gl, scene, boxes]);

  const setAddHint = useStore((s) => s.setAddHint);
  useEffect(() => {
    const where = cur ? `${cur.kind}${cur.name ? ` de ${cur.name}` : ''}` : 'nada';
    if (!a) setAddHint(`Clic en el primer punto (imán: ${where}). Se toman las esquinas vivas de cada pieza, aunque el perfil tenga cantos redondeados.`);
    else if (cur) {
      const dx = cur.p[0] - a.p[0], dy = cur.p[1] - a.p[1], dz = cur.p[2] - a.p[2];
      setAddHint(`${fmt(Math.hypot(dx, dy, dz))} mm · X ${fmt(Math.abs(dx))} · Y ${fmt(Math.abs(dy))} · Z ${fmt(Math.abs(dz))} (imán: ${where}) · clic para fijar · Esc cancela`);
    } else setAddHint('Clic en el segundo punto · Esc cancela');
  }, [a, cur, setAddHint]);
  useEffect(() => () => setAddHint(null), [setAddHint]);

  const live = a && cur ? [{ a: a.p, b: cur.p }] : [];
  return (
    <group userData={{ noPick: true }}>
      {[...measures, ...live].map((m, i) => (
        <MeasureLine key={i} a={m.a} b={m.b} live={i >= measures.length} />
      ))}
      <ScreenDots points={marks} color="#ffffff" size={6} opacity={0.75} order={7} />
      {a && <Dot p={a.p} color="#ffb02e" />}
      {cur && <Dot p={cur.p} size={12} color={cur.kind === 'esquina' ? '#ff5ea8' : cur.kind === 'arista' ? '#4aa3ff' : '#9aa4b2'} />}
    </group>
  );
}

export const fmt = (v: number) => (Math.round(v * 10) / 10).toLocaleString('es-AR');

function Dot({ p, color, size = 10 }: { p: Vec3; color: string; size?: number }) {
  return <ScreenDots points={[p]} color={color} size={size} />;
}

/** Línea de medición con sus componentes por eje (en guiones). */
export function MeasureLine({ a, b, live }: { a: Vec3; b: Vec3; live?: boolean }) {
  const c1: Vec3 = [b[0], a[1], a[2]];
  const c2: Vec3 = [b[0], b[1], a[2]];
  const axes = [
    [a, c1, '#ff5a5a'],
    [c1, c2, '#4cd964'],
    [c2, b, '#4aa3ff'],
  ] as const;
  return (
    <group>
      <Line points={[a, b]} color={live ? '#ffd166' : '#ffb02e'} lineWidth={2.5} depthTest={false} renderOrder={8} />
      {axes.map(([p, q, col], i) => (Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) > 0.5 ? <Line key={i} points={[p, q]} color={col} lineWidth={1} dashed dashSize={8} gapSize={6} depthTest={false} renderOrder={7} /> : null))}
      <Dot p={a} color="#ffb02e" />
      <Dot p={b} color="#ffb02e" />
    </group>
  );
}
