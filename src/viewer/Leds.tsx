import { useEffect, useMemo, useState } from 'react';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import type { LedStrip, Member, ProfileModel, Vec3 } from '../domain/types';
import { ledGeometry, ledHex } from '../engine/leds';
import { useStore } from '../state/store';
import { cadBlock, dragGuard } from './CadControls';
import { FREE_HINT, freeDrag, snapTol, stepRound } from './dragSnap';
import { updateLeds } from '../ui/ledActions';

let lightsReady = false;
const initLights = () => {
  if (lightsReady) return;
  RectAreaLightUniformsLib.init();
  lightsReady = true;
};

const UNIT: Record<string, Vec3> = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
const DIFF_OPACITY = { opal: 0.93, satinado: 0.78, transparente: 0.4 } as const;

/** Una tira LED (y su difusor) en la canaleta, con la luz que tira hacia afuera. */
export function LedStripMesh({ l, m, p, off, on, light, selected, onSelect }: { l: LedStrip; m: Member; p: ProfileModel; off: Vec3; on: boolean; light: boolean; selected: boolean; onSelect?: (e: ThreeEvent<MouseEvent>) => void }) {
  const g = useMemo(() => ledGeometry(l, m, p), [l, m, p]);
  const hex = ledHex(l.color);
  const b = Math.max(0, Math.min(1, l.brightness));
  const glow = useMemo(() => {
    const c = new THREE.Color(hex);
    // con el brillo al mínimo queda apenas encendida
    return c.multiplyScalar(0.25 + 0.75 * b);
  }, [hex, b]);
  const lightQ = useMemo(() => {
    if (!g) return null;
    const X = new THREE.Vector3(...UNIT[g.mouth.axis]);
    const Z = new THREE.Vector3(...g.mouth.normal).negate();
    const Y = new THREE.Vector3().crossVectors(Z, X);
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
  }, [g]);
  useEffect(() => {
    if (light) initLights();
  }, [light]);
  if (!g) return null;
  const at = (c: Vec3): Vec3 => [c[0] + off[0], c[1] + off[1], c[2] + off[2]];
  const dt = l.diffuserType ?? 'opal';
  // luz: depende del brillo y del difusor (el opal se come parte de la luz)
  const power = (on ? b : 0) * (l.diffuser ? (dt === 'opal' ? 0.75 : dt === 'satinado' ? 0.85 : 0.95) : 1);
  return (
    <group>
      <mesh position={at(g.strip.center)} onClick={onSelect} userData={{ led: l.id }}>
        <boxGeometry args={g.strip.size} />
        {on ? <meshBasicMaterial color={glow} toneMapped={false} /> : <meshStandardMaterial color={selected ? '#ffd27a' : '#e9e4cf'} roughness={0.6} metalness={0} />}
      </mesh>
      {g.diffuser && (
        <mesh position={at(g.diffuser.center)} onClick={onSelect} userData={{ led: l.id }} renderOrder={2}>
          <boxGeometry args={g.diffuser.size} />
          <meshStandardMaterial color="#ffffff" transparent opacity={DIFF_OPACITY[dt]} roughness={dt === 'transparente' ? 0.15 : 0.55} metalness={0} emissive={on ? glow : '#000000'} emissiveIntensity={on ? (dt === 'opal' ? 1.4 : dt === 'satinado' ? 1.1 : 0.6) : 0} toneMapped={!on} depthWrite={false} />
        </mesh>
      )}
      {selected && (
        <mesh position={at(g.mouth.center)} raycast={() => null}>
          <boxGeometry args={g.strip.size.map((s, i) => (s < 3 ? 0.6 : i === 0 || i === 1 || i === 2 ? s + 0.5 : s)) as Vec3} />
          <meshBasicMaterial color="#ffb02e" transparent opacity={0.45} depthTest={false} />
        </mesh>
      )}
      {light && power > 0 && lightQ && (
        <rectAreaLight
          position={at(g.mouth.center)}
          quaternion={lightQ}
          width={Math.max(1, g.mouth.length)}
          height={Math.max(4, g.mouth.width * 2)}
          color={hex}
          intensity={power * 90}
        />
      )}
    </group>
  );
}

/** Manijas en las puntas de la tira seleccionada: se arrastran a lo largo del perfil ("extruir"). */
export function LedHandles({ l, m, p, off, others }: { l: LedStrip; m: Member; p: ProfileModel; off: Vec3; others: LedStrip[] }) {
  return (
    <>
      <LedEnd l={l} m={m} p={p} off={off} end="from" others={others} />
      <LedEnd l={l} m={m} p={p} off={off} end="to" others={others} />
    </>
  );
}

function LedEnd({ l, m, p, off, end, others }: { l: LedStrip; m: Member; p: ProfileModel; off: Vec3; end: 'from' | 'to'; others: LedStrip[] }) {
  const { camera, gl } = useThree();
  const [hot, setHot] = useState(false);
  const g = ledGeometry(l, m, p);
  if (!g) return null;
  const ai = m.axis === 'x' ? 0 : m.axis === 'y' ? 1 : 2;
  const v = end === 'from' ? Math.min(l.from, l.to) : Math.max(l.from, l.to);
  const pos: Vec3 = [g.mouth.center[0] + off[0], g.mouth.center[1] + off[1], g.mouth.center[2] + off[2]];
  pos[ai] = m.start[ai] + v + off[ai];
  // un poco afuera de la boca, para agarrarla
  for (let k = 0; k < 3; k++) pos[k] += g.mouth.normal[k] * 4;
  const r = Math.max(3.5, p.module * 0.16);
  const onDown = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    cadBlock.active = true;
    const el = gl.domElement;
    const ray = new THREE.Raycaster();
    // coordenadas three (Y arriba): (x, z, -y)
    const P0 = new THREE.Vector3(pos[0], pos[2], -pos[1]);
    const U = new THREE.Vector3(...([UNIT[m.axis][0], UNIT[m.axis][2], -UNIT[m.axis][1]] as Vec3));
    const param = (ev: PointerEvent) => {
      const rc = el.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((ev.clientX - rc.left) / rc.width) * 2 - 1, -((ev.clientY - rc.top) / rc.height) * 2 + 1), camera);
      const w0 = P0.clone().sub(ray.ray.origin);
      const bb = U.dot(ray.ray.direction);
      const d = U.dot(w0);
      const e2 = ray.ray.direction.dot(w0);
      const den = 1 - bb * bb;
      return den < 1e-6 ? null : (bb * e2 - d) / den;
    };
    const t0 = param(e.nativeEvent) ?? 0;
    // imanes: las puntas del perfil, la mitad y las puntas de las otras tiras de la misma pieza
    const snaps: { at: number; label: string }[] = [
      { at: 0, label: 'punta A' },
      { at: m.length, label: 'punta B' },
      { at: m.length / 2, label: 'mitad' },
    ];
    for (const o of others) if (o.id !== l.id && o.member === l.member) snaps.push({ at: o.from, label: 'a la par de otra tira' }, { at: o.to, label: 'a la par de otra tira' });
    let raf = 0;
    let pending: { v: number; label?: string } | null = null;
    const move = (ev: PointerEvent) => {
      const t1 = param(ev);
      if (t1 === null) return;
      const raw = Math.max(0, Math.min(m.length, v + (t1 - t0)));
      const free = freeDrag(ev);
      const tol = snapTol(camera, camera.position.distanceTo(P0));
      const near = free ? undefined : snaps.filter((s) => Math.abs(s.at - raw) < tol).sort((a, b) => Math.abs(a.at - raw) - Math.abs(b.at - raw))[0];
      pending = near ? { v: near.at, label: near.label } : { v: Math.max(0, Math.min(m.length, stepRound(raw, free))) };
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          if (!pending) return;
          const other = end === 'from' ? Math.max(l.from, l.to) : Math.min(l.from, l.to);
          const nv = end === 'from' ? Math.min(pending.v, other - 5) : Math.max(pending.v, other + 5);
          const patch = end === 'from' ? { from: nv, to: other } : { from: other, to: nv };
          updateLeds([l.id], () => patch);
          useStore.getState().setAddHint(`Tira LED ${Math.round(Math.abs(patch.to - patch.from))} mm (desde ${Math.round(patch.from)} hasta ${Math.round(patch.to)} mm de la punta A)${pending.label ? ` · imán: ${pending.label}` : ''} · ${free ? 'libre, de a 1 mm' : FREE_HINT}`);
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
    <mesh position={pos} onPointerDown={onDown} onPointerOver={(e) => (e.stopPropagation(), setHot(true), (gl.domElement.style.cursor = 'grab'))} onPointerOut={() => (setHot(false), (gl.domElement.style.cursor = ''))} renderOrder={6}>
      <sphereGeometry args={[r, 16, 12]} />
      <meshBasicMaterial color={hot ? '#ffe08a' : '#ffb02e'} transparent opacity={0.92} depthTest={false} />
    </mesh>
  );
}
