import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { acceleratedRaycast, computeBoundsTree } from 'three-mesh-bvh';
import { useStore } from '../state/store';
import { openContextMenu } from '../ui/ctxBus';

// ============================================================================
// Navegación tipo CAD (todo referido al punto que está bajo el mouse):
//  - Rueda: zoom hacia el punto bajo el mouse, con un paso mínimo para que no
//    se frene al acercarse a una superficie (si hace falta la atraviesa).
//  - Clic izquierdo y arrastrar: órbita alrededor del punto bajo el mouse. Si
//    no hay pieza, se usa el punto del fondo a la profundidad del mueble.
//    El cursor queda fijo mientras se gira (pointer lock).
//  - Clic derecho o medio y arrastrar: desplazar "agarrando" el punto bajo el
//    mouse, que acompaña al cursor exactamente.
//  - Alt (o Shift) + clic derecho y arrastrar: gesto de vistas. Cada tirón gira
//    la vista 90° hacia ese lado y la deja alineada (frente, laterales, superior,
//    inferior, posterior). Se pueden encadenar sin soltar.
// El objetivo de OrbitControls se mantiene siempre sobre el eje de la vista y
// a una distancia razonable, para que nada dependa de distancias degeneradas.
// ============================================================================

/** Evita que un arrastre se interprete como clic de selección. */
export const dragGuard = { until: 0 };
export const clickAllowed = () => performance.now() > dragGuard.until;
/** Mientras se arrastra una manija (estirar perfil) la cámara no se mueve. */
export const cadBlock = { active: false };

type Ctl = { target: THREE.Vector3; update: () => void };

// raycast acelerado (BVH perezoso por geometría)
const bvhRaycast = function (this: THREE.Mesh, rc: THREE.Raycaster, hits: THREE.Intersection[]) {
  const g = this.geometry as THREE.BufferGeometry & { boundsTree?: unknown };
  if (!g.boundsTree && g.index !== undefined && g.attributes.position && g.attributes.position.count > 300) {
    try {
      computeBoundsTree.call(g);
    } catch {
      /* geometría no indexable: raycast normal */
    }
  }
  if (g.boundsTree) return acceleratedRaycast.call(this, rc, hits);
  return THREE.Mesh.prototype.raycast.call(this, rc, hits);
};

export default function CadControls() {
  const { camera, gl, scene, controls } = useThree() as unknown as { camera: THREE.PerspectiveCamera | THREE.OrthographicCamera; gl: THREE.WebGLRenderer; scene: THREE.Scene; controls: Ctl | null };

  useEffect(() => {
    const el = gl.domElement;
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__cad = { camera, controls, scene, THREE };
    const isOrtho = !!(camera as THREE.OrthographicCamera).isOrthographicCamera;

    const setRay = (clientX: number, clientY: number) => {
      const r = el.getBoundingClientRect();
      ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
    };
    const forward = () => camera.getWorldDirection(new THREE.Vector3());

    /** Tamaño y centro del mueble (para pasos mínimos y profundidad del fondo). */
    // sólo las piezas: sin el piso invisible de "Agregar" ni marcas/ayudas (noPick), que lo agrandaban a
    // decenas de metros y hacían que el zoom y el giro saltaran
    const tmpBox = new THREE.Box3();
    const sceneInfo = () => {
      const root = scene.getObjectByName('mueble');
      const box = new THREE.Box3();
      if (root) {
        root.updateWorldMatrix(true, true);
        const walk = (o: THREE.Object3D) => {
          if (!o.visible || o.userData.noPick) return;
          const m = o as THREE.Mesh;
          const any = o as unknown as { isLineSegments2?: boolean; isLine2?: boolean };
          if (m.isMesh && m.geometry && !any.isLineSegments2 && !any.isLine2) {
            tmpBox.makeEmpty();
            if ((m as THREE.InstancedMesh).isInstancedMesh) {
              const im = m as THREE.InstancedMesh;
              if (!im.boundingBox) im.computeBoundingBox();
              if (im.boundingBox) tmpBox.copy(im.boundingBox);
            } else {
              if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
              if (m.geometry.boundingBox) tmpBox.copy(m.geometry.boundingBox);
            }
            if (!tmpBox.isEmpty()) box.union(tmpBox.applyMatrix4(m.matrixWorld));
          }
          for (const c of o.children) walk(c);
        };
        walk(root);
      }
      if (box.isEmpty()) return { center: controls?.target.clone() ?? new THREE.Vector3(), size: 1000 };
      return { center: box.getCenter(new THREE.Vector3()), size: Math.min(60000, Math.max(200, box.getSize(new THREE.Vector3()).length())) };
    };

    /** altura del piso en three (Y): abajo del mueble */
    let floorCache = { t: 0, y: 0 };
    const floorY = () => {
      const now = performance.now();
      if (now - floorCache.t > 500) {
        const root = scene.getObjectByName('mueble');
        let y = 0;
        if (root) {
          const b = new THREE.Box3();
          root.traverseVisible((o) => {
            const m = o as THREE.Mesh;
            if (m.isMesh && !o.userData.noPick && m.geometry) {
              if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
              if (m.geometry.boundingBox) b.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld));
            }
          });
          if (!b.isEmpty()) y = Math.min(0, b.min.y);
        }
        floorCache = { t: now, y };
      }
      return floorCache.y;
    };
    const hitsAt = (clientX: number, clientY: number): THREE.Intersection[] => {
      setRay(clientX, clientY);
      const root = scene.getObjectByName('mueble');
      if (!root) return [];
      const meshes: THREE.Mesh[] = [];
      const skip = (o: THREE.Object3D) => {
        for (let x: THREE.Object3D | null = o; x && x !== root; x = x.parent) if (x.userData.noPick) return true;
        return false;
      };
      root.traverseVisible((o) => {
        if (skip(o)) return;
        const m = o as THREE.Mesh;
        const any = o as unknown as { isLineSegments2?: boolean; isLine2?: boolean; isInstancedMesh?: boolean };
        if (m.isMesh && !o.userData.noPick && !any.isLineSegments2 && !any.isLine2) meshes.push(m);
      });
      const all: THREE.Intersection[] = [];
      const tmp: THREE.Intersection[] = [];
      for (const m of meshes) {
        tmp.length = 0;
        if (m.raycast === THREE.Mesh.prototype.raycast) bvhRaycast.call(m, ray, tmp);
        else m.raycast(ray, tmp);
        for (const h of tmp) if (h.distance > 0) all.push(h);
      }
      return all.sort((a, b) => a.distance - b.distance);
    };
    const hitPoint = (clientX: number, clientY: number): THREE.Vector3 | null => {
      const h = hitsAt(clientX, clientY)[0];
      return h ? h.point.clone() : null;
    };
    /** Pieza (perfil o tabla) bajo el mouse: la primera que se ve (atraviesa herrajes). */
    const pieceAt = (clientX: number, clientY: number): string | null => {
      for (const h of hitsAt(clientX, clientY)) {
        for (let o: THREE.Object3D | null = h.object; o; o = o.parent) {
          if (typeof o.userData?.pieceKey === 'string') return o.userData.pieceKey as string;
          if (typeof o.userData?.led === 'string') {
            const l = (useStore.getState().current().leds ?? []).find((x) => x.id === o!.userData.led);
            if (l) return l.member;
          }
        }
      }
      return null;
    };

    /** Punto bajo el mouse: pieza, o si no, el fondo a la profundidad del mueble. */
    const pointUnderMouse = (clientX: number, clientY: number): { p: THREE.Vector3; hit: boolean } => {
      const h = hitPoint(clientX, clientY);
      const { center, size } = sceneInfo();
      // un punto absurdamente lejos (casi en el horizonte) no sirve de pivote: se usa el fondo
      if (h && h.distanceTo(center) < size * 2) return { p: h, hit: true };
      const f = forward();
      let depth = center.clone().sub(camera.position).dot(f);
      if (!(depth > size * 0.05)) depth = Math.max(size * 0.3, controls ? controls.target.clone().sub(camera.position).dot(f) : size);
      setRay(clientX, clientY);
      // en el piso (si se apunta al piso cerca del mueble)
      const ground = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -floorY()), new THREE.Vector3());
      if (ground && ground.distanceTo(center) < size * 1.2) return { p: ground, hit: false };
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(f, camera.position.clone().addScaledVector(f, depth));
      const out = new THREE.Vector3();
      const p = ray.ray.intersectPlane(plane, out) ?? camera.position.clone().addScaledVector(ray.ray.direction, depth);
      // nunca un pivote lejos del mueble (giraría "volando")
      const off = p.clone().sub(center);
      if (off.length() > size * 0.75) p.copy(center).addScaledVector(off.normalize(), size * 0.75);
      return { p, hit: false };
    };

    /** Deja el objetivo sobre el eje de la vista, a la profundidad dada. */
    const retarget = (depth: number) => {
      if (!controls) return;
      const { size } = sceneInfo();
      const d = Math.max(size * 0.02, depth);
      controls.target.copy(camera.position).addScaledVector(forward(), d);
      controls.update();
    };

    // ----------------------------------------------------------- zoom
    // Se acumulan los eventos y se aplican una vez por cuadro (evita trabas).
    let wheelAcc = 0;
    let wheelPos = { x: 0, y: 0 };
    let raf = 0;
    const applyWheel = () => {
      raf = 0;
      const delta = wheelAcc;
      wheelAcc = 0;
      if (!controls || !delta) return;
      const f = Math.exp(Math.max(-0.6, Math.min(0.6, delta * 0.0015))); // <1 acerca
      const { p: P } = pointUnderMouse(wheelPos.x, wheelPos.y);
      const { size } = sceneInfo();
      if (isOrtho) {
        const cam = camera as THREE.OrthographicCamera;
        const before = cam.zoom;
        cam.zoom = Math.min(400, Math.max(0.005, cam.zoom / f));
        cam.updateProjectionMatrix();
        // mantener P bajo el mouse
        const k = 1 - before / cam.zoom;
        const fw = forward();
        const off = P.clone().sub(controls.target);
        off.addScaledVector(fw, -off.dot(fw));
        camera.position.addScaledVector(off, k);
        controls.target.addScaledVector(off, k);
        controls.update();
        return;
      }
      setRay(wheelPos.x, wheelPos.y);
      const dir = ray.ray.direction.clone();
      const dist = P.distanceTo(camera.position);
      const minStepBase = size * 0.04; // paso mínimo: nunca se frena del todo
      let step: number;
      if (f < 1) step = Math.max(dist, minStepBase) * (1 - f);
      else step = -Math.max(dist, minStepBase) * (f - 1);
      // no alejarse infinitamente
      const fromCenter = camera.position.clone().addScaledVector(dir, step).distanceTo(sceneInfo().center);
      if (step < 0 && fromCenter > size * 15) return;
      camera.position.addScaledVector(dir, step);
      // objetivo: a la profundidad del punto bajo el mouse (si quedó detrás, un poco adelante)
      retarget(P.clone().sub(camera.position).dot(forward()));
    };
    const onWheel = (e: WheelEvent) => {
      if (!controls) return;
      e.preventDefault();
      wheelAcc += e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
      wheelPos = { x: e.clientX, y: e.clientY };
      if (!raf) raf = requestAnimationFrame(applyWheel);
    };

    // ----------------------------------------------------- órbita / desplazar
    type Drag = { mode: 'orbit' | 'pan' | 'gesto'; x: number; y: number; pivot: THREE.Vector3; active: boolean; button: number };

    // ------------------------------------------------ gesto de vistas (Alt/Shift + clic derecho)
    const AX = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1)];
    const snapAxis = (v: THREE.Vector3) => AX.reduce((b, a) => (a.dot(v) > b.dot(v) ? a : b)).clone();
    // nombres en el mueble (three: +z = frente, +x = derecha, +y = arriba)
    const viewName = (eye: THREE.Vector3) => (eye.z > 0.5 ? 'Frente' : eye.z < -0.5 ? 'Posterior' : eye.x > 0.5 ? 'Lateral derecho' : eye.x < -0.5 ? 'Lateral izquierdo' : eye.y > 0.5 ? 'Superior' : 'Inferior');
    let anim = 0;
    const flyTo = (pivot: THREE.Vector3, eye: THREE.Vector3, upV: THREE.Vector3) => {
      const dist = Math.max(50, camera.position.distanceTo(pivot));
      const q0 = camera.quaternion.clone();
      const q1 = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(eye, new THREE.Vector3(), upV));
      const t0 = performance.now();
      cancelAnimationFrame(anim);
      const step = () => {
        const k = Math.min(1, (performance.now() - t0) / 220);
        const e = 1 - (1 - k) ** 3;
        camera.quaternion.slerpQuaternions(q0, q1, e);
        const back = new THREE.Vector3(0, 0, 1).applyQuaternion(camera.quaternion);
        camera.position.copy(pivot).addScaledVector(back, dist);
        camera.up.copy(upV);
        camera.updateMatrixWorld();
        if (controls) {
          controls.target.copy(pivot);
          // OrbitControls.update() reorienta con camera.up: sólo al final, con la orientación exacta
          if (k >= 1) {
            camera.quaternion.copy(q1);
            controls.update();
            camera.quaternion.copy(q1);
          }
        }
        if (k < 1) anim = requestAnimationFrame(step);
      };
      anim = requestAnimationFrame(step);
    };
    /** Tirón hacia (dx, dy) en pantalla → vista girada 90° hacia ese lado. */
    const gesture = (dx: number, dy: number, pivot: THREE.Vector3) => {
      const eye = snapAxis(forward().negate());
      let upS = snapAxis(new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion));
      if (Math.abs(upS.dot(eye)) > 0.5) upS = Math.abs(eye.y) > 0.5 ? new THREE.Vector3(0, 0, -eye.y) : new THREE.Vector3(0, 1, 0);
      const right = upS.clone().cross(eye);
      let nEye: THREE.Vector3;
      let nUp: THREE.Vector3;
      if (Math.abs(dx) >= Math.abs(dy)) {
        // izquierda → se ve el lado derecho (como si girara el mueble con la mano)
        nEye = dx < 0 ? right.clone() : right.clone().negate();
        nUp = upS.clone();
      } else {
        // abajo → se ve de arriba; arriba → de abajo
        nEye = dy > 0 ? upS.clone() : upS.clone().negate();
        nUp = dy > 0 ? eye.clone().negate() : eye.clone();
      }
      // la cámara siempre con Y arriba (como el resto de la navegación); en las
      // vistas de arriba/abajo, un desvío mínimo fija qué lado queda abajo en pantalla
      if (Math.abs(nEye.y) > 0.5) nEye.addScaledVector(nUp, nEye.y > 0 ? -0.002 : 0.002).normalize();
      nUp = new THREE.Vector3(0, 1, 0);
      flyTo(pivot, nEye, nUp);
      useStore.getState().setAddHint(`Vista: ${viewName(nEye)}`);
      setTimeout(() => useStore.getState().addHint === `Vista: ${viewName(nEye)}` && useStore.getState().setAddHint(null), 1200);
    };
    let drag: Drag | null = null;
    let wasLocked = false;
    let lockSettle = 0;
    const up = new THREE.Vector3(0, 1, 0);
    // táctil: un dedo gira, dos dedos acercan (pellizco) y desplazan
    const touches = new Map<number, { x: number; y: number }>();
    let pinch: { dist: number; mx: number; my: number; pivot: THREE.Vector3 } | null = null;
    const last = { x: 0, y: 0 };
    const twoFinger = () => {
      const [a, b] = [...touches.values()];
      return { dist: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
    };

    const onDown = (e: PointerEvent) => {
      if (!controls || cadBlock.active) return;
      last.x = e.clientX;
      last.y = e.clientY;
      if (e.pointerType === 'touch') {
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (touches.size === 2) {
          const t = twoFinger();
          pinch = { ...t, pivot: pointUnderMouse(t.mx, t.my).p };
          if (drag?.active) dragGuard.until = performance.now() + 150;
          drag = null;
          return;
        }
        if (touches.size > 2) return;
      }
      // Shift + arrastrar con el izquierdo: recuadro de selección (lo maneja BoxSelect)
      if (e.button === 0 && e.shiftKey && useStore.getState().tool === 'seleccionar') return;
      if (e.button === 0) {
        drag = { mode: 'orbit', x: e.clientX, y: e.clientY, pivot: pointUnderMouse(e.clientX, e.clientY).p, active: false, button: 0 };
        wasLocked = document.pointerLockElement === el;
      }
      else if (e.button === 2 && (e.altKey || e.shiftKey)) {
        e.preventDefault();
        // pivote: lo que está bajo el mouse; si no, lo que está en el centro de la pantalla; si no, el foco
        // actual de la cámara (nunca el centro de todo el diseño: la cámara "se iba" lejos de lo que se miraba)
        const rc = el.getBoundingClientRect();
        const h = hitPoint(e.clientX, e.clientY) ?? hitPoint(rc.left + rc.width / 2, rc.top + rc.height / 2);
        drag = { mode: 'gesto', x: e.clientX, y: e.clientY, pivot: h ?? controls.target.clone(), active: false, button: 2 };
      } else if (e.button === 1 || e.button === 2) {
        e.preventDefault();
        drag = { mode: 'pan', x: e.clientX, y: e.clientY, pivot: pointUnderMouse(e.clientX, e.clientY).p, active: false, button: e.button };
      }
    };
    const rotateAround = (pivot: THREE.Vector3, q: THREE.Quaternion) => {
      camera.position.sub(pivot).applyQuaternion(q).add(pivot);
      camera.quaternion.premultiply(q);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch' && touches.has(e.pointerId)) {
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pinch && touches.size === 2 && controls) {
          const t = twoFinger();
          // desplazar: el punto agarrado sigue al centro de los dedos
          camera.updateMatrixWorld();
          setRay(t.mx, t.my);
          const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(forward(), pinch.pivot);
          const q = ray.ray.intersectPlane(plane, new THREE.Vector3());
          if (q) {
            const d = pinch.pivot.clone().sub(q);
            camera.position.add(d);
            controls.target.add(d);
          }
          controls.update();
          // acercar: misma lógica que la rueda, hacia el centro de los dedos
          if (t.dist > 0 && pinch.dist > 0) {
            wheelAcc += -Math.log(t.dist / pinch.dist) / 0.0015;
            wheelPos = { x: t.mx, y: t.my };
            if (!raf) raf = requestAnimationFrame(applyWheel);
          }
          pinch.dist = t.dist;
          pinch.mx = t.mx;
          pinch.my = t.my;
          dragGuard.until = performance.now() + 250;
          return;
        }
      }
      if (!drag || !controls) return;
      // el clic lo tomó una manija (se registra después que este control): la cámara no se mueve
      if (cadBlock.active) {
        drag = null;
        if (document.pointerLockElement === el) document.exitPointerLock?.();
        return;
      }
      if (!drag.active) {
        if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
        drag.active = true;
        if (drag.mode === 'orbit' && e.pointerType === 'mouse') {
          try {
            const p = el.requestPointerLock?.() as unknown as Promise<void> | undefined;
            p?.catch?.(() => {});
          } catch {
            /* sin pointer lock: igual orbita */
          }
        }
      }
      if (drag.mode === 'gesto') {
        // cada tirón de ~50 px cambia de vista; se puede seguir sin soltar
        const dx = e.clientX - drag.x;
        const dy = e.clientY - drag.y;
        if (Math.hypot(dx, dy) >= 50) {
          gesture(dx, dy, drag.pivot);
          drag.x = e.clientX;
          drag.y = e.clientY;
        }
        return;
      }
      if (drag.mode === 'orbit') {
        // con el mouse bloqueado sólo hay movementX; en táctil/lápiz se calcula
        const locked = document.pointerLockElement === el;
        // al bloquear el puntero algunos navegadores mandan un primer movimiento enorme: se recorta
        // (el salto que "pierde" el mueble): se ignoran los primeros eventos tras bloquear y se recorta el resto
        const lim = (v: number) => Math.max(-60, Math.min(60, v));
        let mx = lim(locked ? e.movementX || 0 : e.clientX - last.x);
        let my = lim(locked ? e.movementY || 0 : e.clientY - last.y);
        last.x = e.clientX;
        last.y = e.clientY;
        if (locked !== wasLocked) {
          wasLocked = locked;
          lockSettle = 2;
        }
        if (lockSettle > 0) {
          lockSettle--;
          mx = 0;
          my = 0;
        }
        const depthBefore = drag.pivot.clone().sub(camera.position).dot(forward());
        rotateAround(drag.pivot, new THREE.Quaternion().setFromAxisAngle(up, -mx * 0.006));
        const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
        const pitchAng = -my * 0.006;
        const nextFwd = forward().applyAxisAngle(right, pitchAng);
        // cerca de la vista superior/inferior se puede salir siempre (sólo se frena si se acerca más a la vertical)
        if (Math.abs(nextFwd.dot(up)) < 0.985 || Math.abs(nextFwd.dot(up)) < Math.abs(forward().dot(up))) rotateAround(drag.pivot, new THREE.Quaternion().setFromAxisAngle(right, pitchAng));
        camera.up.set(0, 1, 0);
        // objetivo sobre el eje, a la profundidad del pivote (mantiene la orientación exacta)
        if (controls) controls.target.copy(camera.position).addScaledVector(forward(), Math.max(1, depthBefore));
        camera.updateMatrixWorld();
      } else {
        // desplazar: el punto agarrado sigue al cursor
        camera.updateMatrixWorld();
        setRay(e.clientX, e.clientY);
        const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(forward(), drag.pivot);
        const q = ray.ray.intersectPlane(plane, new THREE.Vector3());
        if (q) {
          const d = drag.pivot.clone().sub(q);
          camera.position.add(d);
          controls.target.add(d);
        }
      }
      controls.update();
    };
    const onUp = (e?: PointerEvent) => {
      if (e && e.pointerType === 'touch') {
        touches.delete(e.pointerId);
        if (pinch) {
          if (touches.size < 2) pinch = null;
          drag = null;
          return;
        }
      } else if (!e) {
        touches.clear();
        pinch = null;
      }
      if (drag?.active) dragGuard.until = performance.now() + 150;
      // clic derecho sin arrastrar: menú de atajos (arrastrar sigue desplazando la vista)
      if (e && drag && drag.mode === 'pan' && drag.button === 2 && !drag.active && e.button === 2 && !cadBlock.active) openContextMenu({ x: e.clientX, y: e.clientY, key: pieceAt(e.clientX, e.clientY) });
      drag = null;
      if (document.pointerLockElement === el) document.exitPointerLock?.();
    };
    const onContext = (e: Event) => e.preventDefault();
    const onBlur = () => onUp();
    const onCancel = (e: PointerEvent) => onUp(e);

    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('contextmenu', onContext);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('blur', onBlur);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      cancelAnimationFrame(anim);
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('contextmenu', onContext);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('blur', onBlur);
    };
  }, [camera, gl, scene, controls]);
  return null;
}
