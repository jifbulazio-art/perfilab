import { useEffect, useMemo, useRef, useState } from 'react';
import { useThree } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import type { Model } from '../engine/model';
import type { Vec3 } from '../domain/types';
import { sectionExtents } from '../domain/geometry';
import { useStore } from '../state/store';
import { clickAllowed } from './CadControls';
import { pointInPolygon } from '../engine/extraMembers';
import ScreenDots from './ScreenDots';

// ============================================================================
// Tabla de forma libre: se marcan las esquinas una por una sobre el plano de
// apoyo. El cursor se imanta a esquinas y bordes de perfiles y de otras tablas,
// a la alineación con el punto anterior y a una grilla de 5 mm.
// ============================================================================

type P2 = [number, number];
interface Cursor {
  p: P2;
  z: number;
  snap: 'esquina' | 'borde' | 'alineado' | 'grilla' | 'cierre';
}

const VERTEX_PX = 16;
const EDGE_PX = 10;
const ALIGN_PX = 8;
const SNAP_COLOR: Record<Cursor['snap'], string> = { esquina: '#ff5ea8', borde: '#4aa3ff', alineado: '#ffd166', grilla: '#9aa4b2', cierre: '#ffb02e' };
const SNAP_TXT: Record<Cursor['snap'], string> = { esquina: 'esquina viva (rosa)', borde: 'borde (azul)', alineado: 'alineado (amarillo)', grilla: 'grilla 5 mm (gris)', cierre: 'cerrar en la primera esquina' };

export default function PolyPicker({ model, thickness }: { model: Model; thickness: number }) {
  const { camera, gl, scene } = useThree();
  const catalog = useStore((s) => s.catalog);
  const [pts, setPts] = useState<P2[]>([]);
  const [z, setZ] = useState<number | null>(null);
  const [cursor, setCursor] = useState<Cursor | null>(null);
  const state = useRef({ pts, z, cursor });
  state.current = { pts, z, cursor };

  /** Rectángulos (en planta) de los perfiles a la altura z, y contornos de tablas cercanas. */
  const geom = useMemo(() => {
    const rects: { min: P2; max: P2 }[] = [];
    const polys: P2[][] = [];
    for (const m of model.assembly.members) {
      const p = catalog.profiles.find((x) => x.id === m.profileId);
      if (!p) continue;
      const e = sectionExtents(m, p);
      const r = (ax: 0 | 1 | 2): P2 => (['x', 'y', 'z'][ax] === m.axis ? [m.start[ax], m.start[ax] + m.length] : [m.start[ax] - e[(['x', 'y', 'z'] as const)[ax]] / 2, m.start[ax] + e[(['x', 'y', 'z'] as const)[ax]] / 2]);
      const zr = r(2);
      if (z !== null && (zr[1] < z - 1 || zr[0] > z + 1)) continue;
      const xr = r(0);
      const yr = r(1);
      rects.push({ min: [xr[0], yr[0]], max: [xr[1], yr[1]] });
    }
    for (const pn of model.assembly.panels) {
      if (z !== null && (pn.min[2] > z + 40 || pn.min[2] + pn.size[2] < z - 40)) continue;
      polys.push(pn.outline ?? [[pn.min[0], pn.min[1]], [pn.min[0] + pn.size[0], pn.min[1]], [pn.min[0] + pn.size[0], pn.min[1] + pn.size[1]], [pn.min[0], pn.min[1] + pn.size[1]]]);
    }
    const verts: P2[] = [];
    const segs: [P2, P2][] = [];
    for (const r of rects) {
      const c: P2[] = [r.min, [r.max[0], r.min[1]], r.max, [r.min[0], r.max[1]]];
      verts.push(...c);
      c.forEach((a, i) => segs.push([a, c[(i + 1) % 4]]));
    }
    for (const pl of polys) {
      verts.push(...pl);
      pl.forEach((a, i) => segs.push([a, pl[(i + 1) % pl.length]]));
    }
    return { verts, segs };
  }, [model, catalog, z]);

  useEffect(() => {
    const el = gl.domElement;
    const ray = new THREE.Raycaster();
    const setRay = (cx: number, cy: number) => {
      const r = el.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), camera);
      return r;
    };
    const toScreen = (p: P2, zz: number, r: DOMRect) => {
      const v = new THREE.Vector3(p[0], zz, -p[1]).project(camera);
      return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height] as P2;
    };
    /** Altura de apoyo: la cara de arriba del perfil horizontal (o tabla) que está bajo el mouse. */
    const pickZ = (): number | null => {
      const root = scene.getObjectByName('mueble');
      if (!root) return null;
      const h = ray.intersectObject(root, true).find((x) => {
        const o = x.object as THREE.Object3D & { isLineSegments?: boolean; isLine2?: boolean };
        return !o.userData.noPick && !o.isLineSegments && !o.isLine2 && x.face;
      });
      if (!h) return null;
      const q: Vec3 = [h.point.x, -h.point.z, h.point.y];
      for (const m of model.assembly.members) {
        if (m.axis === 'z') continue;
        const p = catalog.profiles.find((x) => x.id === m.profileId);
        if (!p) continue;
        const e = sectionExtents(m, p);
        const i = m.axis === 'x' ? 0 : 1;
        const o = 1 - i;
        if (q[i] < m.start[i] - 1 || q[i] > m.start[i] + m.length + 1) continue;
        if (Math.abs(q[o] - m.start[o]) > (o === 0 ? e.x : e.y) / 2 + 1) continue;
        if (Math.abs(q[2] - m.start[2]) > e.z / 2 + 1) continue;
        return m.start[2] + e.z / 2;
      }
      // cara de arriba de un perfil vertical (el cuadradito)
      for (const m of model.assembly.members) {
        if (m.axis !== 'z') continue;
        const p = catalog.profiles.find((x) => x.id === m.profileId);
        if (!p) continue;
        const e = sectionExtents(m, p);
        const top = m.start[2] + m.length;
        if (Math.abs(q[2] - top) > 2) continue;
        if (Math.abs(q[0] - m.start[0]) > e.x / 2 + 1 || Math.abs(q[1] - m.start[1]) > e.y / 2 + 1) continue;
        return top;
      }
      for (const pn of model.assembly.panels) {
        if (q[0] >= pn.min[0] - 1 && q[0] <= pn.min[0] + pn.size[0] + 1 && q[1] >= pn.min[1] - 1 && q[1] <= pn.min[1] + pn.size[1] + 1 && Math.abs(q[2] - (pn.min[2] + pn.size[2])) < 2) return pn.min[2] + pn.size[2];
      }
      return null;
    };
    const compute = (cx: number, cy: number): Cursor | null => {
      const r = setRay(cx, cy);
      const { pts: ps, z: zz0 } = state.current;
      const zz = zz0 ?? pickZ();
      if (zz === null) return null;
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -zz);
      const W = ray.ray.intersectPlane(plane, new THREE.Vector3());
      if (!W) return null;
      const P: P2 = [W.x, -W.z];
      const m: P2 = [cx, cy];
      const dpx = (a: P2) => Math.hypot(a[0] - m[0], a[1] - m[1]);
      // cerrar sobre el primer punto
      if (ps.length >= 3 && dpx(toScreen(ps[0], zz, r)) < VERTEX_PX) return { p: ps[0], snap: 'cierre', z: zz };
      // esquinas
      let best: P2 | null = null;
      let bd = VERTEX_PX;
      for (const v of [...geom.verts, ...ps]) {
        const d = dpx(toScreen(v, zz, r));
        if (d < bd) {
          bd = d;
          best = v;
        }
      }
      if (best) return { p: [best[0], best[1]], snap: 'esquina', z: zz };
      // bordes
      let eb: P2 | null = null;
      let ed = EDGE_PX;
      for (const [a, b] of geom.segs) {
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const L2 = dx * dx + dy * dy;
        if (L2 < 1) continue;
        const t = Math.max(0, Math.min(1, ((P[0] - a[0]) * dx + (P[1] - a[1]) * dy) / L2));
        const q: P2 = [a[0] + t * dx, a[1] + t * dy];
        const d = dpx(toScreen(q, zz, r));
        if (d < ed) {
          ed = d;
          eb = q;
        }
      }
      if (eb) return { p: [Math.round(eb[0] * 10) / 10, Math.round(eb[1] * 10) / 10], snap: 'borde', z: zz };
      // alineado con el punto anterior (o el primero)
      const g = (v: number) => Math.round(v / 5) * 5;
      for (const ref of ps.length ? [ps[ps.length - 1], ps[0]] : []) {
        const ax: P2 = [ref[0], P[1]];
        const ay: P2 = [P[0], ref[1]];
        if (dpx(toScreen(ax, zz, r)) < ALIGN_PX) return { p: [ref[0], g(P[1])], snap: 'alineado', z: zz };
        if (dpx(toScreen(ay, zz, r)) < ALIGN_PX) return { p: [g(P[0]), ref[1]], snap: 'alineado', z: zz };
      }
      return { p: [g(P[0]), g(P[1])], snap: 'grilla', z: zz };
    };
    const onMove = (e: PointerEvent) => {
      const c = compute(e.clientX, e.clientY);
      setCursor(c);
    };
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || !clickAllowed()) return;
      const c = compute(e.clientX, e.clientY);
      if (!c) return;
      if (state.current.z === null) setZ(c.z);
      if (c.snap === 'cierre') return finish();
      const ps = state.current.pts;
      const last = ps[ps.length - 1];
      if (last && Math.hypot(last[0] - c.p[0], last[1] - c.p[1]) < 1) return;
      setPts([...ps, c.p]);
    };
    const finish = () => {
      const { pts: ps, z: zz } = state.current;
      if (ps.length < 3 || zz === null) return;
      const st = useStore.getState();
      // pieza de apoyo: un perfil horizontal a esa altura dentro de la forma (o el más cercano)
      const cx = ps.reduce((a, p) => a + p[0], 0) / ps.length;
      const cy = ps.reduce((a, p) => a + p[1], 0) / ps.length;
      let a = '';
      let ad = Infinity;
      for (const m of model.assembly.members) {
        if (m.axis === 'z') continue;
        const p = catalog.profiles.find((x) => x.id === m.profileId);
        if (!p) continue;
        const top = m.start[2] + sectionExtents(m, p).z / 2;
        if (Math.abs(top - zz) > 1) continue;
        const i = m.axis === 'x' ? 0 : 1;
        const mid: P2 = [m.start[0], m.start[1]];
        mid[i] += m.length / 2;
        const d = pointInPolygon(mid, ps) ? 0 : Math.hypot(mid[0] - cx, mid[1] - cy);
        if (d < ad) {
          ad = d;
          a = m.key;
        }
      }
      const id = st.addExtraPanel({ a, outline: ps, z: zz, thickness, overhang: 0, mount: 'apoyada' });
      setPts([]);
      setZ(null);
      st.select({ kind: 'panel', key: `tabla-extra-${id}` });
    };
    const onKey = (e: KeyboardEvent) => {
      const { pts: ps } = state.current;
      if (e.key === 'Enter') {
        e.preventDefault();
        finish();
      } else if (e.key === 'Backspace' && ps.length) {
        e.preventDefault();
        e.stopImmediatePropagation();
        setPts(ps.slice(0, -1));
        if (ps.length === 1) setZ(null);
      } else if (e.key === 'Escape' && ps.length) {
        e.stopImmediatePropagation();
        setPts([]);
        setZ(null);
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
  }, [camera, gl, scene, geom, model, catalog, thickness]);

  const setAddHint = useStore((s) => s.setAddHint);
  useEffect(() => {
    const n = pts.length;
    const snap = cursor ? ` · imán: ${SNAP_TXT[cursor.snap]}` : '';
    if (!n) setAddHint(`Forma libre: hacé clic en la cara de arriba de un perfil para marcar la primera esquina (define la altura). Los puntitos blancos son las esquinas vivas de cada perfil (donde se cruzan sus caras, sin el redondeo): al pasar cerca, el cursor se pone rosa y toma ese punto exacto${snap}.`);
    else {
      let len = '';
      if (cursor) {
        const l = pts[n - 1];
        len = ` · tramo ${Math.round(Math.hypot(cursor.p[0] - l[0], cursor.p[1] - l[1]))} mm`;
      }
      setAddHint(`${n} esquina${n > 1 ? 's' : ''}${len}${snap} · ${n >= 3 ? 'Enter o clic en la primera esquina para crear la tabla · ' : ''}Retroceso borra la última · Esc empieza de nuevo`);
    }
  }, [pts, cursor, setAddHint]);
  useEffect(() => () => setAddHint(null), [setAddHint]);

  // esquinas vivas premarcadas (donde se cruzan las caras del perfil, sin el redondeo):
  // a la altura elegida, o antes del primer clic en las caras de arriba de los perfiles horizontales y tablas
  const marks = useMemo((): Vec3[] => {
    const out = new Map<string, Vec3>();
    const add = (x: number, y: number, h: number) => out.set(`${Math.round(x * 10)},${Math.round(y * 10)},${Math.round(h)}`, [x, y, h + 1.5]);
    if (z !== null) for (const v of geom.verts) add(v[0], v[1], z);
    else {
      for (const m of model.assembly.members) {
        const p = catalog.profiles.find((x) => x.id === m.profileId);
        if (!p) continue;
        const e = sectionExtents(m, p);
        if (m.axis === 'z') {
          // perfil vertical: las 4 esquinas de su cara de arriba
          const top = m.start[2] + m.length;
          // sólo si la cara de arriba queda a la vista (no tiene otra pieza encima)
          const covered = model.assembly.members.some((o) => {
            if (o.key === m.key) return false;
            const po = catalog.profiles.find((x) => x.id === o.profileId);
            if (!po) return false;
            const eo = sectionExtents(o, po);
            return ([0, 1, 2] as const).every((k) => {
              const q = k === 2 ? top + 1 : m.start[k];
              const ax = (['x', 'y', 'z'] as const)[k];
              return o.axis === ax ? q > o.start[k] - 0.5 && q < o.start[k] + o.length + 0.5 : Math.abs(q - o.start[k]) < eo[ax] / 2 + 0.5;
            });
          });
          if (!covered) for (const dx of [-e.x / 2, e.x / 2]) for (const dy of [-e.y / 2, e.y / 2]) add(m.start[0] + dx, m.start[1] + dy, top);
          continue;
        }
        const top = m.start[2] + e.z / 2;
        const i = m.axis === 'x' ? 0 : 1;
        const o = 1 - i;
        const w = (o === 0 ? e.x : e.y) / 2;
        for (const a of [m.start[i], m.start[i] + m.length])
          for (const b of [m.start[o] - w, m.start[o] + w]) {
            const q: [number, number] = [0, 0];
            q[i] = a;
            q[o] = b;
            add(q[0], q[1], top);
          }
      }
      for (const pn of model.assembly.panels) {
        const t = pn.min[2] + pn.size[2];
        for (const v of pn.outline ?? [[pn.min[0], pn.min[1]], [pn.min[0] + pn.size[0], pn.min[1]], [pn.min[0] + pn.size[0], pn.min[1] + pn.size[1]], [pn.min[0], pn.min[1] + pn.size[1]]]) add(v[0], v[1], t);
      }
    }
    return [...out.values()];
  }, [geom, z, model, catalog]);

  const zz = z ?? 0;
  const lift = 1.5;
  const at = (p: P2): Vec3 => [p[0], p[1], zz + lift];
  const poly = [...pts, ...(cursor && z !== null ? [cursor.p] : [])];
  const fill = useMemo(() => {
    if (poly.length < 3 || z === null) return null;
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(poly.map((p) => new THREE.Vector2(p[0], p[1]))), { depth: thickness, bevelEnabled: false });
    g.translate(0, 0, z);
    return g;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(poly), z, thickness]);
  return (
    <group userData={{ noPick: true }}>
      {fill && (
        <mesh geometry={fill} raycast={() => null} userData={{ noPick: true }} renderOrder={3}>
          <meshStandardMaterial color="#2ecc71" transparent opacity={0.4} depthWrite={false} />
        </mesh>
      )}
      {poly.length >= 2 && <Line points={[...poly.map(at), ...(poly.length >= 3 ? [at(poly[0])] : [])]} color="#2ecc71" lineWidth={2} depthTest={false} renderOrder={6} />}
      <ScreenDots points={marks} color="#ffffff" size={6} opacity={0.75} order={7} />
      <ScreenDots points={pts.slice(1).map(at)} color="#2ecc71" size={10} order={8} />
      {pts.length > 0 && <ScreenDots points={[at(pts[0])]} color="#ffb02e" size={12} order={8} />}
      {cursor && <ScreenDots points={[[cursor.p[0], cursor.p[1], cursor.z + lift]]} color={SNAP_COLOR[cursor.snap]} size={cursor.snap === 'grilla' ? 7 : 12} order={9} />}
    </group>
  );
}
