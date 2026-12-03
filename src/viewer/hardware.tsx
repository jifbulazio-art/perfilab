import { useMemo } from 'react';
import * as THREE from 'three';
import { RoundedBox } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import type { AccPrim } from '../engine/accessories';
import type { Vec3 } from '../domain/types';

// ============================================================================
// Modelos 3D de herrajes: tornillos con rosca y cabeza Allen / botón,
// escuadra interna en L con perfil en T que entra en la ranura, escuadra
// externa con nervio, tapones/tapas redondeados y patas niveladoras.
// ============================================================================

const ZINC = { color: '#b4b8be', metalness: 0.85, roughness: 0.32 };
const DARK = { color: '#151619', metalness: 0.2, roughness: 0.6 };
const SEL = '#ff9a1f';

type Common = { selected: boolean; ghost?: boolean; onClick?: (e: ThreeEvent<MouseEvent>) => void };

function mat(base: { color: string; metalness: number; roughness: number }, c: Common) {
  return (
    <meshStandardMaterial
      color={c.ghost ? '#2ecc71' : base.color}
      metalness={base.metalness}
      roughness={base.roughness}
      emissive={c.selected ? SEL : '#000000'}
      emissiveIntensity={c.selected ? 0.45 : 0}
      transparent={!!c.ghost}
      opacity={c.ghost ? 0.5 : 1}
      depthWrite={!c.ghost}
      side={THREE.DoubleSide}
    />
  );
}

/** Matriz con ejes locales X, Y, Z (mundo del mueble) en un origen. */
function basis(o: Vec3, X: Vec3, Y: Vec3, Z: Vec3) {
  const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(...X), new THREE.Vector3(...Y), new THREE.Vector3(...Z));
  m.setPosition(o[0], o[1], o[2]);
  return m;
}

function threadLathe(d: number, length: number, pitch: number) {
  const pts: THREE.Vector2[] = [new THREE.Vector2(0, -length)];
  const rMaj = d / 2;
  const rMin = d / 2 - pitch * 0.54;
  pts.push(new THREE.Vector2(rMin, -length));
  for (let y = -length + pitch / 2, k = 0; y < -0.2; y += pitch / 2, k++) pts.push(new THREE.Vector2(k % 2 ? rMin : rMaj, y));
  pts.push(new THREE.Vector2(rMaj * 0.92, 0), new THREE.Vector2(0, 0));
  return new THREE.LatheGeometry(pts, 20);
}

function Screw({ p, c }: { p: Extract<AccPrim, { kind: 'screw' }>; c: Common }) {
  const q = useMemo(() => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...p.u)), [p.u]);
  const shank = useMemo(() => threadLathe(p.d, p.length, p.d >= 8 ? 1.25 : p.d >= 6 ? 1 : 0.8), [p.d, p.length]);
  const head = useMemo(() => {
    const r = p.dk / 2;
    const pts =
      p.head === 'allen'
        ? [new THREE.Vector2(0, 0), new THREE.Vector2(r - 0.4, 0), new THREE.Vector2(r, 0.4), new THREE.Vector2(r, p.k - 0.7), new THREE.Vector2(r - 0.7, p.k), new THREE.Vector2(0, p.k)]
        : Array.from({ length: 12 }, (_, i) => {
            const a = (i / 11) * (Math.PI / 2);
            return new THREE.Vector2(r * Math.cos(a), p.k * Math.sin(a));
          });
    return new THREE.LatheGeometry(pts, 32);
  }, [p.dk, p.k, p.head]);
  const sock = p.head === 'allen' ? p.d * 0.43 : p.d * 0.32; // radio del hexágono interior
  return (
    <group position={p.origin} quaternion={q} onClick={c.onClick}>
      <mesh geometry={shank} castShadow>
        {mat(ZINC, c)}
      </mesh>
      <mesh geometry={head} castShadow>
        {mat(ZINC, c)}
      </mesh>
      <mesh position={[0, p.k - p.k * 0.25 + 0.05, 0]}>
        <cylinderGeometry args={[sock, sock, p.k * 0.5, 6]} />
        <meshStandardMaterial color="#0d0e10" roughness={0.8} />
      </mesh>
    </group>
  );
}

function Bracket({ p, c }: { p: Extract<AccPrim, { kind: 'bracket' }>; c: Common }) {
  const m = useMemo(() => basis(p.origin, p.X, p.Y, p.Z), [p.origin, p.X, p.Y, p.Z]);
  const L = p.L;
  if (p.type === 'interna') {
    // perfil en T: pestaña por la abertura de la ranura + base en la cámara
    const rib = Math.max(2, p.slot.opening - 0.4);
    const ribH = Math.max(1, p.slot.neck - 0.3);
    const base = Math.max(4, p.slot.innerWidth - 1);
    const tb = Math.min(5, Math.max(2.5, p.slot.innerDepth - p.slot.neck - 2));
    const d0 = ribH + 0.3; // profundidad hasta la base
    const start = -(d0 + tb);
    const armLen = L - start;
    const holeAt = L * 0.62;
    const r = 0.6;
    return (
      <group matrixAutoUpdate={false} matrix={m} onClick={c.onClick}>
        {/* ala dentro de la pieza continua (lado −Y), a lo largo de X */}
        <RoundedBox args={[armLen, tb, base]} radius={r} smoothness={3} position={[start + armLen / 2, -(d0 + tb / 2), 0]} castShadow>
          {mat(ZINC, c)}
        </RoundedBox>
        <RoundedBox args={[armLen - 2, ribH, rib]} radius={r} smoothness={3} position={[start + 1 + (armLen - 2) / 2, -(0.3 + ribH / 2), 0]} castShadow>
          {mat(ZINC, c)}
        </RoundedBox>
        {/* ala dentro de la pieza a tope (lado −X), a lo largo de Y */}
        <RoundedBox args={[tb, armLen, base]} radius={r} smoothness={3} position={[-(d0 + tb / 2), start + armLen / 2, 0]} castShadow>
          {mat(ZINC, c)}
        </RoundedBox>
        <RoundedBox args={[ribH, armLen - 2, rib]} radius={r} smoothness={3} position={[-(0.3 + ribH / 2), start + 1 + (armLen - 2) / 2, 0]} castShadow>
          {mat(ZINC, c)}
        </RoundedBox>
        {/* agujeros roscados */}
        <mesh position={[holeAt, -(d0 + tb) / 2, 0]}>
          <cylinderGeometry args={[2.6, 2.6, d0 + tb + 0.4, 18]} />
          <meshStandardMaterial color="#202226" roughness={0.7} />
        </mesh>
        <mesh position={[-(d0 + tb) / 2, holeAt, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[2.6, 2.6, d0 + tb + 0.4, 18]} />
          <meshStandardMaterial color="#202226" roughness={0.7} />
        </mesh>
      </group>
    );
  }
  // exterior: dos alas sobre las caras + nervio triangular
  const th = Math.max(3, p.module * 0.1);
  const w = p.module * 0.9;
  return (
    <group matrixAutoUpdate={false} matrix={m} onClick={c.onClick}>
      <RoundedBox args={[th, L, w]} radius={1} smoothness={3} position={[th / 2, L / 2, 0]} castShadow>
        {mat({ color: '#c3c7cc', metalness: 0.55, roughness: 0.5 }, c)}
      </RoundedBox>
      <RoundedBox args={[L, th, w]} radius={1} smoothness={3} position={[L / 2, th / 2, 0]} castShadow>
        {mat({ color: '#c3c7cc', metalness: 0.55, roughness: 0.5 }, c)}
      </RoundedBox>
      <mesh position={[0, 0, -1.5]} castShadow>
        <extrudeGeometry args={[new THREE.Shape([new THREE.Vector2(th, th), new THREE.Vector2(L * 0.78, th), new THREE.Vector2(th, L * 0.78)]), { depth: 3, bevelEnabled: false }]} />
        {mat({ color: '#c3c7cc', metalness: 0.55, roughness: 0.5 }, c)}
      </mesh>
    </group>
  );
}

function Cap({ p, c }: { p: Extract<AccPrim, { kind: 'cap' }>; c: Common }) {
  const m = useMemo(() => basis([p.origin[0] + (p.n[0] * p.th) / 2, p.origin[1] + (p.n[1] * p.th) / 2, p.origin[2] + (p.n[2] * p.th) / 2], p.U, p.V, p.n), [p]);
  const r = Math.min(2, p.th / 2 - 0.05, Math.min(p.su, p.sv) / 6);
  return (
    <group matrixAutoUpdate={false} matrix={m} onClick={c.onClick}>
      <RoundedBox args={[p.su, p.sv, p.th]} radius={Math.max(0.2, r)} smoothness={4} castShadow receiveShadow>
        {mat({ color: p.color, metalness: 0.05, roughness: 0.65 }, c)}
      </RoundedBox>
    </group>
  );
}

function Leveler({ p, c }: { p: Extract<AccPrim, { kind: 'leveler' }>; c: Common }) {
  const h = p.top[2] - p.floor[2];
  const baseH = Math.min(6, Math.max(2, h * 0.5));
  const rod = useMemo(() => threadLathe(p.rodR * 2, Math.max(0.5, h - baseH), 1.25), [p.rodR, h, baseH]);
  const base = useMemo(() => {
    const r = p.baseR;
    return new THREE.LatheGeometry([new THREE.Vector2(0, 0), new THREE.Vector2(r - 1.5, 0), new THREE.Vector2(r, 1.5), new THREE.Vector2(r - 1, baseH), new THREE.Vector2(0, baseH)], 32);
  }, [p.baseR, baseH]);
  return (
    <group position={p.floor} rotation={[Math.PI / 2, 0, 0]} onClick={c.onClick}>
      <mesh geometry={base} castShadow>
        {mat(DARK, c)}
      </mesh>
      <mesh geometry={rod} position={[0, h, 0]} castShadow>
        {mat(ZINC, c)}
      </mesh>
      {h - baseH > 7 && (
        <mesh position={[0, h - 3, 0]} castShadow>
          <cylinderGeometry args={[7.5, 7.5, 5, 6]} />
          {mat(ZINC, c)}
        </mesh>
      )}
    </group>
  );
}

function Simple({ p, c }: { p: Extract<AccPrim, { kind: 'cyl' | 'box' }>; c: Common }) {
  if (p.kind === 'box') {
    return (
      <mesh position={p.center} onClick={c.onClick}>
        <boxGeometry args={p.size} />
        {mat({ color: p.color, metalness: p.metal, roughness: 0.45 }, c)}
      </mesh>
    );
  }
  const a = new THREE.Vector3(...p.a);
  const b = new THREE.Vector3(...p.b);
  const l = a.distanceTo(b);
  if (l < 1e-6) return null;
  const mid = a.clone().add(b).multiplyScalar(0.5);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return (
    <mesh position={mid} quaternion={q}>
      <cylinderGeometry args={[p.r, p.r, l, 24]} />
      <meshStandardMaterial color={p.color} metalness={p.metal} roughness={0.8} />
    </mesh>
  );
}

export function HardwareMesh({ p, selected, onClick }: { p: AccPrim; selected: boolean; onClick?: (e: ThreeEvent<MouseEvent>) => void }) {
  const c: Common = { selected, ghost: p.group === 'escuadras-libres', onClick };
  switch (p.kind) {
    case 'screw':
      return <Screw p={p} c={c} />;
    case 'bracket':
      return <Bracket p={p} c={c} />;
    case 'cap':
      return <Cap p={p} c={c} />;
    case 'leveler':
      return <Leveler p={p} c={c} />;
    default:
      return <Simple p={p} c={c} />;
  }
}
