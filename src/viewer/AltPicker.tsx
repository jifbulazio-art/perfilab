import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useStore } from '../state/store';
import { dragGuard } from './CadControls';

// Alt + pasar el mouse: se marca el herraje (tornillo, escuadra, tuerca…) que está debajo
// del cursor aunque esté escondido adentro de un perfil o una tabla; Alt + clic lo selecciona
// (después se borra con Supr como cualquier herraje).

const fill = new THREE.MeshBasicMaterial({ color: '#ffd166', transparent: true, opacity: 0.55, depthTest: false, depthWrite: false });
const selFill = new THREE.MeshBasicMaterial({ color: '#ffb02e', transparent: true, opacity: 0.45, depthTest: false, depthWrite: false });
const line = new THREE.LineBasicMaterial({ color: '#ffb02e', transparent: true, opacity: 0.95, depthTest: false });

const accIdOf = (o: THREE.Object3D | null) => {
  for (let x = o; x; x = x.parent) if (typeof x.userData?.accId === 'string') return { id: x.userData.accId as string, root: x };
  return null;
};

export default function AltPicker() {
  const { camera, gl, scene } = useThree();
  const hover = useRef<{ id: string; root: THREE.Object3D } | null>(null);
  const overlay = useRef<THREE.Group>(new THREE.Group());
  // herraje seleccionado: se sigue viendo en amarillo a través de lo que lo tapa
  const selOv = useRef<THREE.Group>(new THREE.Group());
  const selSrc = useRef<{ root: THREE.Object3D | null; pairs: [THREE.Object3D, THREE.Object3D][] }>({ root: null, pairs: [] });
  useEffect(() => {
    const g = selOv.current;
    scene.add(g);
    return () => {
      scene.remove(g);
    };
  }, [scene]);
  useFrame(() => {
    const sel = useStore.getState().selection;
    const acc = sel?.kind === 'accessory' ? scene.getObjectByName('herrajes') : undefined;
    let root: THREE.Object3D | null = null;
    if (acc && sel) acc.traverse((o) => { if (!root && o.userData?.accId === sel.key) root = o; });
    const cur = selSrc.current;
    const g = selOv.current;
    if (root !== cur.root) {
      for (const c of [...g.children]) {
        g.remove(c);
        if (c instanceof THREE.LineSegments) c.geometry.dispose();
      }
      cur.pairs = [];
      cur.root = root;
      if (root) {
        (root as THREE.Object3D).traverse((o) => {
          if (!(o instanceof THREE.Mesh) || !o.visible) return;
          const m = new THREE.Mesh(o.geometry, selFill);
          const e = new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, 30), line);
          for (const x of [m, e]) {
            x.matrixAutoUpdate = false;
            x.raycast = () => {};
            g.add(x);
            cur.pairs.push([o, x]);
          }
          m.renderOrder = 18;
          e.renderOrder = 19;
        });
      }
    }
    for (const [o, x] of cur.pairs) x.matrix.copy(o.matrixWorld);
  });

  useEffect(() => {
    const ov = overlay.current;
    ov.renderOrder = 20;
    scene.add(ov);
    const el = gl.domElement;
    const ray = new THREE.Raycaster();
    const clear = () => {
      for (const c of [...ov.children]) {
        ov.remove(c);
        if (c instanceof THREE.LineSegments) c.geometry.dispose();
      }
      hover.current = null;
      el.style.cursor = '';
    };
    const show = (h: { id: string; root: THREE.Object3D }) => {
      if (hover.current?.id === h.id) return;
      clear();
      hover.current = h;
      h.root.updateWorldMatrix(true, true);
      h.root.traverse((o) => {
        if (!(o instanceof THREE.Mesh) || !o.visible) return;
        const m = new THREE.Mesh(o.geometry, fill);
        m.matrixAutoUpdate = false;
        m.matrix.copy(o.matrixWorld);
        m.renderOrder = 20;
        m.raycast = () => {};
        ov.add(m);
        const e = new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, 30), line);
        e.matrixAutoUpdate = false;
        e.matrix.copy(o.matrixWorld);
        e.renderOrder = 21;
        e.raycast = () => {};
        ov.add(e);
      });
      el.style.cursor = 'pointer';
    };
    const pick = (ev: PointerEvent) => {
      const acc = scene.getObjectByName('herrajes');
      if (!acc) return null;
      const r = el.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), camera);
      // el herraje más cercano sobre el rayo, sin importar lo que tenga adelante
      for (const hit of ray.intersectObject(acc, true)) {
        if (!hit.object.visible) continue;
        const a = accIdOf(hit.object);
        if (a) return a;
      }
      return null;
    };
    const active = (ev: { altKey: boolean }) => ev.altKey && useStore.getState().tool === 'seleccionar';
    const onMove = (ev: PointerEvent) => {
      if (!active(ev) || ev.buttons) return hover.current && clear();
      const h = pick(ev);
      if (h) show(h);
      else if (hover.current) clear();
    };
    let down: { x: number; y: number; id: string } | null = null;
    const onDown = (ev: PointerEvent) => {
      down = ev.button === 0 && active(ev) && hover.current ? { x: ev.clientX, y: ev.clientY, id: hover.current.id } : null;
    };
    const onUp = (ev: PointerEvent) => {
      if (!down) return;
      const d = down;
      down = null;
      if (Math.hypot(ev.clientX - d.x, ev.clientY - d.y) > 4) return;
      // que el clic no llegue también al perfil de adelante
      dragGuard.until = performance.now() + 200;
      useStore.getState().select({ kind: 'accessory', key: d.id });
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Alt') ev.preventDefault(); // que Alt no abra el menú del navegador
      if (ev.type === 'keyup' && ev.key === 'Alt') clear();
    };
    const onBlur = () => clear();
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerdown', onDown, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    window.addEventListener('blur', onBlur);
    return () => {
      clear();
      scene.remove(ov);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('blur', onBlur);
    };
  }, [camera, gl, scene]);
  return null;
}
