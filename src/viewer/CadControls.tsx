import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';

// ============================================================================
// Navegación tipo CAD:
//  - Rueda: zoom hacia el punto bajo el mouse, con paso constante (no se frena).
//  - Clic izquierdo y arrastrar: órbita alrededor del punto de la pieza que está
//    bajo el mouse (o del centro de la pantalla si se apretó sobre el fondo).
//    El cursor queda fijo mientras se gira (pointer lock).
//  - Clic derecho: desplazar (lo hace OrbitControls).
// ============================================================================

/** Evita que un arrastre de órbita se interprete como clic de selección. */
export const dragGuard = { until: 0 };
export const clickAllowed = () => performance.now() > dragGuard.until;

type Ctl = { target: THREE.Vector3; update: () => void };

export default function CadControls() {
  const { camera, gl, scene, controls } = useThree() as unknown as { camera: THREE.PerspectiveCamera | THREE.OrthographicCamera; gl: THREE.WebGLRenderer; scene: THREE.Scene; controls: Ctl | null };

  useEffect(() => {
    const el = gl.domElement;
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();

    const pickPoint = (clientX: number, clientY: number): THREE.Vector3 | null => {
      const r = el.getBoundingClientRect();
      ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const root = scene.getObjectByName('mueble');
      if (!root) return null;
      const hits = ray.intersectObject(root, true).filter((h) => (h.object as THREE.Mesh).isMesh && h.object.visible);
      return hits[0]?.point.clone() ?? null;
    };
    /** Punto del rayo del mouse a la profundidad del objetivo (cuando no hay pieza). */
    const pointAtTargetDepth = (clientX: number, clientY: number): THREE.Vector3 => {
      const r = el.getBoundingClientRect();
      ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const tgt = controls?.target ?? new THREE.Vector3();
      const n = new THREE.Vector3();
      camera.getWorldDirection(n);
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n, tgt);
      const out = new THREE.Vector3();
      return ray.ray.intersectPlane(plane, out) ?? tgt.clone();
    };

    // ----------------------------------------------------------- zoom
    const onWheel = (e: WheelEvent) => {
      if (!controls) return;
      e.preventDefault();
      const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      const f = Math.exp(Math.max(-0.5, Math.min(0.5, delta * 0.0013))); // <1 acerca, >1 aleja
      const P = pickPoint(e.clientX, e.clientY) ?? pointAtTargetDepth(e.clientX, e.clientY);
      if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
        const cam = camera as THREE.OrthographicCamera;
        const shift = P.clone().sub(controls.target).multiplyScalar(1 - f);
        cam.zoom = Math.min(400, Math.max(0.005, cam.zoom / f));
        cam.updateProjectionMatrix();
        cam.position.add(shift);
        controls.target.add(shift);
      } else {
        const newPos = P.clone().add(camera.position.clone().sub(P).multiplyScalar(f));
        if (newPos.distanceTo(P) < 3 && f < 1) return; // no atravesar la pieza
        camera.position.copy(newPos);
        controls.target.copy(P.clone().add(controls.target.clone().sub(P).multiplyScalar(f)));
      }
      controls.update();
    };

    // ----------------------------------------------------------- órbita
    let down: { x: number; y: number; pivot: THREE.Vector3 } | null = null;
    let orbiting = false;
    const up = new THREE.Vector3(0, 1, 0);

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 || !controls) return;
      const P = pickPoint(e.clientX, e.clientY) ?? controls.target.clone();
      down = { x: e.clientX, y: e.clientY, pivot: P };
      orbiting = false;
    };
    const rotateAround = (pivot: THREE.Vector3, q: THREE.Quaternion) => {
      if (!controls) return;
      camera.position.sub(pivot).applyQuaternion(q).add(pivot);
      controls.target.sub(pivot).applyQuaternion(q).add(pivot);
      camera.quaternion.premultiply(q);
    };
    const onMove = (e: PointerEvent) => {
      if (!down || !controls) return;
      if (!orbiting) {
        if (Math.hypot(e.clientX - down.x, e.clientY - down.y) < 4) return;
        orbiting = true;
        try {
          const p = el.requestPointerLock?.() as unknown as Promise<void> | undefined;
          p?.catch?.(() => {});
        } catch {
          /* sin pointer lock: igual orbita */
        }
      }
      const mx = e.movementX || 0;
      const my = e.movementY || 0;
      // giro horizontal alrededor del eje vertical
      const yaw = new THREE.Quaternion().setFromAxisAngle(up, -mx * 0.006);
      rotateAround(down.pivot, yaw);
      // giro vertical alrededor del eje "derecha" de la cámara, sin dar vuelta
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
      const fwd = new THREE.Vector3();
      camera.getWorldDirection(fwd);
      const pitchAng = -my * 0.006;
      const nextFwd = fwd.clone().applyAxisAngle(right, pitchAng);
      if (Math.abs(nextFwd.dot(up)) < 0.985) rotateAround(down.pivot, new THREE.Quaternion().setFromAxisAngle(right, pitchAng));
      camera.up.set(0, 1, 0);
      controls.update();
    };
    const onUp = () => {
      if (orbiting) dragGuard.until = performance.now() + 150;
      down = null;
      orbiting = false;
      if (document.pointerLockElement === el) document.exitPointerLock?.();
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [camera, gl, scene, controls]);
  return null;
}
