import type { ReactNode } from 'react';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { RoundedBox } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import type { AccPrim } from '../engine/accessories';
import { cornerBlockGeometry } from './csg';
import type { Vec3 } from '../domain/types';
import { TRIPLE_ARM, TRIPLE_TAB, triplePlate } from '../engine/corners';

// ============================================================================
// Modelos 3D de herrajes: tornillos con rosca y cabeza Allen / botón,
// escuadra interna en L con perfil en T que entra en la ranura, escuadra
// externa con nervio, tapones/tapas redondeados y patas niveladoras.
// ============================================================================

const ZINC = { color: '#b4b8be', metalness: 0.85, roughness: 0.32 };
// escuadra interna: acero zincado oscuro, para que se distinga del aluminio en la canaleta
const STEEL = { color: '#6f757e', metalness: 0.7, roughness: 0.38 };
const DARK = { color: '#151619', metalness: 0.2, roughness: 0.6 };
const SEL = '#ff9a1f';

type Common = { selected: boolean; ghost?: boolean; onClick?: (e: ThreeEvent<MouseEvent>) => void };

function mat(base: { color: string; metalness: number; roughness: number }, c: Common) {
  return (
    <meshStandardMaterial
      color={c.ghost ? '#2ecc71' : c.selected ? '#ffb02e' : base.color}
      metalness={c.selected ? 0.1 : base.metalness}
      roughness={c.selected ? 0.5 : base.roughness}
      emissive={c.selected ? SEL : '#000000'}
      emissiveIntensity={c.selected ? 0.7 : 0}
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
          {mat(STEEL, c)}
        </RoundedBox>
        <RoundedBox args={[armLen - 2, ribH + 0.5, rib]} radius={r} smoothness={3} position={[start + 1 + (armLen - 2) / 2, 0.2 - (ribH + 0.5) / 2, 0]} castShadow>
          {mat(STEEL, c)}
        </RoundedBox>
        {/* ala dentro de la pieza a tope (lado −X), a lo largo de Y */}
        <RoundedBox args={[tb, armLen, base]} radius={r} smoothness={3} position={[-(d0 + tb / 2), start + armLen / 2, 0]} castShadow>
          {mat(STEEL, c)}
        </RoundedBox>
        <RoundedBox args={[ribH + 0.5, armLen - 2, rib]} radius={r} smoothness={3} position={[0.2 - (ribH + 0.5) / 2, start + 1 + (armLen - 2) / 2, 0]} castShadow>
          {mat(STEEL, c)}
        </RoundedBox>
        {/* agujeros roscados */}
        <mesh position={[holeAt, -(d0 + tb) / 2, 0]}>
          <cylinderGeometry args={[2.6, 2.6, d0 + tb + 1, 18]} />
          <meshStandardMaterial color="#202226" roughness={0.7} />
        </mesh>
        <mesh position={[-(d0 + tb) / 2, holeAt, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[2.6, 2.6, d0 + tb + 1, 18]} />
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

function roundedRect(w: number, h: number, r: number) {
  const sh = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  r = Math.max(0.01, Math.min(r, w / 2 - 0.01, h / 2 - 0.01));
  sh.moveTo(x + r, y);
  sh.lineTo(x + w - r, y);
  sh.quadraticCurveTo(x + w, y, x + w, y + r);
  sh.lineTo(x + w, y + h - r);
  sh.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  sh.lineTo(x + r, y + h);
  sh.quadraticCurveTo(x, y + h, x, y + h - r);
  sh.lineTo(x, y + r);
  sh.quadraticCurveTo(x, y, x + r, y);
  return sh;
}

/** Tapa / tapón: planta con esquinas R del perfil; canto vivo contra el perfil
 *  y redondeo suave sólo del lado exterior (piso o vista). */
function Cap({ p, c }: { p: Extract<AccPrim, { kind: 'cap' }>; c: Common }) {
  const m = useMemo(() => basis(p.origin, p.U, p.V, p.n), [p]);
  const geos = useMemo(() => {
    const b = Math.min(0.5, p.th * 0.14);
    const shape = roundedRect(p.su, p.sv, p.r);
    const body = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.1, p.th - b), bevelEnabled: false, curveSegments: 6 });
    const inner = roundedRect(p.su - 2 * b, p.sv - 2 * b, Math.max(0.2, p.r - b));
    const tip = new THREE.ExtrudeGeometry(inner, { depth: 0.001, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 4, curveSegments: 6 });
    tip.translate(0, 0, p.th - b);
    return [body, tip];
  }, [p.su, p.sv, p.r, p.th]);
  const col = { color: p.color, metalness: 0.05, roughness: 0.6 };
  return (
    <group matrixAutoUpdate={false} matrix={m} onClick={c.onClick}>
      <mesh geometry={geos[0]} castShadow receiveShadow>
        {mat(col, c)}
      </mesh>
      <mesh geometry={geos[1]} castShadow receiveShadow>
        {mat(col, c)}
      </mesh>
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

function Ring({ p }: { p: Extract<AccPrim, { kind: 'ring' }> }) {
  const q = useMemo(() => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...p.axis)), [p.axis]);
  return (
    <mesh position={p.center} quaternion={q}>
      <torusGeometry args={[p.r + 0.6, 0.45, 8, 32]} />
      <meshBasicMaterial color={p.color} />
    </mesh>
  );
}

/** Unión de esquina: cubo externo (con tapitas en las caras libres) o escuadra triple del lado de adentro. */
function CornerPiece({ p, c }: { p: Extract<AccPrim, { kind: 'corner' }>; c: Common }) {
  // se dibuja alrededor del nudo (origen) y se ubica/gira con el grupo
  const wrap = (children: ReactNode) => (
    <group position={p.center} rotation={[0, 0, p.rotZ ?? 0]} onClick={c.onClick}>
      {children}
    </group>
  );
  if (p.mode === 'bloque') return wrap(<BlockCorner p={p} c={c} />);
  return wrap(<TripleCorner p={p} c={c} />);
}

/** Placa de planta rectangular con esquinas R: canto vivo del lado de apoyo (z = 0) y un redondeo chico
 *  sólo en el borde de afuera (z = th). */
function platePieces(su: number, sv: number, r: number, th: number, b: number): THREE.BufferGeometry[] {
  const body = new THREE.ExtrudeGeometry(roundedRect(su, sv, r), { depth: Math.max(0.1, th - b), bevelEnabled: false, curveSegments: 8 });
  const tip = new THREE.ExtrudeGeometry(roundedRect(su - 2 * b, sv - 2 * b, Math.max(0.2, r - b)), { depth: 0.001, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 3, curveSegments: 8 });
  tip.translate(0, 0, th - b);
  return [body, tip];
}

/**
 * Cubo de unión (bloque externo): cubo con aristas del radio del perfil, avellanados que se cruzan
 * adentro, tornillos de cabeza fresada al fondo de cada uno y tapitas opcionales.
 * Se arma en posición canónica (caras libres hacia −x, −y, −z) y se espeja según el nudo.
 */
function BlockCorner({ p, c }: { p: Extract<AccPrim, { kind: 'corner' }>; c: Common }) {
  const m = p.module;
  const h = m / 2;
  const boreR = m * 0.29;
  const holeR = m >= 30 ? 4.5 : 3.3;
  const wall = Math.max(4, m * 0.18);
  const geo = useMemo(() => cornerBlockGeometry(m, p.r, boreR, holeR, wall), [m, p.r, boreR, holeR, wall]);
  const capGeos = useMemo(() => {
    const capR = boreR + Math.max(1, m * 0.035);
    const g = new THREE.CylinderGeometry(capR, capR, 0.9, 40);
    const plug = new THREE.CylinderGeometry(boreR - 0.2, boreR - 0.5, Math.max(3, m * 0.12), 32, 1, true);
    return [g, plug];
  }, [m, boreR]);
  // tornillo de cabeza fresada (avellanada) asentado en el fondo del avellanado; la caña sigue hacia el perfil
  const headR = Math.min(boreR - 0.8, holeR * 1.9);
  const headH = headR * 0.55;
  const bottom = -h + (m - wall); // fondo del avellanado (coordenada a lo largo de su eje)
  const alu = { color: '#c4c8ce', metalness: 0.55, roughness: 0.35 };
  const steel = { color: '#9aa1aa', metalness: 0.8, roughness: 0.3 };
  // ejes: [rotación del cilindro (eje Y → eje), vector]
  const axes: [number, number, number][] = [
    [0, 0, -Math.PI / 2],
    [0, 0, 0],
    [Math.PI / 2, 0, 0],
  ];
  return (
    <group scale={p.dirs}>
      <mesh geometry={geo} castShadow receiveShadow>
        {mat(alu, c)}
      </mesh>
      {axes.map((rot, i) => (
        <group key={i} rotation={rot}>
          {/* en el sistema del cilindro: +Y = hacia el perfil */}
          <mesh position={[0, bottom - headH / 2, 0]}>
            <cylinderGeometry args={[holeR * 0.95, headR, headH, 28]} />
            {mat(steel, c)}
          </mesh>
          <mesh position={[0, bottom - headH - 0.05, 0]}>
            <cylinderGeometry args={[headR * 0.42, headR * 0.42, 0.2, 6]} />
            {mat({ color: '#15171a', metalness: 0.2, roughness: 0.8 }, c)}
          </mesh>
          {p.caps && (
            <>
              <mesh geometry={capGeos[0]} position={[0, -h - 0.45, 0]}>
                {mat({ color: p.capColor, metalness: 0.05, roughness: 0.6 }, c)}
              </mesh>
              <mesh geometry={capGeos[1]} position={[0, -h + Math.max(3, m * 0.12) / 2, 0]}>
                {mat({ color: p.capColor, metalness: 0.05, roughness: 0.6 }, c)}
              </mesh>
            </>
          )}
        </group>
      ))}
    </group>
  );
}

/** Corredera en T que entra por la ranura: cuello del ancho de la boca + cabeza más ancha con chaflanes. */
function tSlideGeometry(slot: { opening: number; neck: number; innerWidth: number; innerDepth: number }, length: number) {
  const nw = Math.max(2.5, slot.opening - 0.4) / 2; // medio ancho del cuello
  const hw = Math.max(nw + 1, Math.min(slot.innerWidth - 1, slot.opening * 1.9)) / 2; // medio ancho de la cabeza
  const top = 0.2; // apenas hundida respecto de la cara
  const n = top + slot.neck; // fin del cuello
  const headH = Math.max(2, (slot.innerDepth - slot.neck) * 0.45);
  const ch = Math.min(headH * 0.6, hw - nw); // chaflán de la cabeza
  const sh = new THREE.Shape();
  // x = ancho, y = profundidad hacia adentro del perfil (0 = cara)
  sh.moveTo(-nw, top);
  sh.lineTo(nw, top);
  sh.lineTo(nw, n);
  sh.lineTo(hw, n);
  sh.lineTo(hw, n + headH - ch);
  sh.lineTo(hw - ch, n + headH);
  sh.lineTo(-hw + ch, n + headH);
  sh.lineTo(-hw, n + headH - ch);
  sh.lineTo(-hw, n);
  sh.lineTo(-nw, n);
  sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: length, bevelEnabled: true, bevelThickness: 0.25, bevelSize: 0.15, bevelSegments: 1 });
  g.computeVertexNormals();
  return g;
}

/** Matriz que lleva el espacio de la corredera (x ancho, y hacia adentro, z a lo largo) al de la esquina. */
function slideMatrix(origin: Vec3, inward: Vec3, along: Vec3) {
  const D = new THREE.Vector3(...inward);
  const L = new THREE.Vector3(...along);
  const W = new THREE.Vector3().crossVectors(D, L); // x = y × z: base derecha
  return new THREE.Matrix4().makeBasis(W, D, L).setPosition(...origin);
}

/**
 * Escuadra triple (esquinero): tapa cuadrada al ras de la cara de afuera de los acostados, sobre la punta
 * del parado, y correderas en T que entran en las ranuras de afuera: una en cada acostado y dos pestañas
 * en el parado, con sus prisioneros.
 */
function TripleCorner({ p, c }: { p: Extract<AccPrim, { kind: 'corner' }>; c: Common }) {
  const h = p.module / 2;
  const [dx, dy, dz] = p.dirs;
  const t = triplePlate(p.module);
  const armL = p.module * TRIPLE_ARM;
  const tabL = p.module * TRIPLE_TAB - t;
  const { arm, tab } = useMemo(() => ({ arm: tSlideGeometry(p.slot, armL + 1), tab: tSlideGeometry(p.slot, tabL) }), [p.slot, armL, tabL]);
  useEffect(() => () => { arm.dispose(); tab.dispose(); }, [arm, tab]);
  const plate = useMemo(() => platePieces(p.module, p.module, p.r, t, Math.min(0.6, t * 0.18)), [p.module, p.r, t]);
  // las correderas: [geometría, origen (en la cara), hacia adentro del perfil, a lo largo]
  const slides: [THREE.BufferGeometry, Vec3, Vec3, Vec3][] = [
    [arm, [dx * (h - 1), 0, -dz * h], [0, 0, dz], [dx, 0, 0]], // acostado en X, ranura de la cara de afuera
    [arm, [0, dy * (h - 1), -dz * h], [0, 0, dz], [0, dy, 0]], // acostado en Y
    [tab, [-dx * h, 0, -dz * (h - t)], [dx, 0, 0], [0, 0, dz]], // parado, cara de afuera en X
    [tab, [0, -dy * h, -dz * (h - t)], [0, dy, 0], [0, 0, dz]], // parado, cara de afuera en Y
  ];
  const mats = useMemo(() => slides.map(([, o, d, l]) => slideMatrix(o, d, l)), [dx, dy, dz, h, t]); // eslint-disable-line react-hooks/exhaustive-deps
  const alu = { color: '#c4c8ce', metalness: 0.55, roughness: 0.35 };
  const r = Math.max(1.2, p.slot.opening * 0.28); // agujero roscado con prisionero
  const holes: { pos: Vec3; rot: [number, number, number] }[] = [
    ...[0.35, 0.75].map((k) => ({ pos: [dx * (h + armL * k), 0, -dz * (h + 0.05)] as Vec3, rot: [Math.PI / 2, 0, 0] as [number, number, number] })),
    ...[0.35, 0.75].map((k) => ({ pos: [0, dy * (h + armL * k), -dz * (h + 0.05)] as Vec3, rot: [Math.PI / 2, 0, 0] as [number, number, number] })),
    { pos: [-dx * (h + 0.05), 0, -dz * (h - t) + dz * tabL * 0.6], rot: [0, 0, Math.PI / 2] },
    { pos: [0, -dy * (h + 0.05), -dz * (h - t) + dz * tabL * 0.6], rot: [0, 0, 0] },
  ];
  return (
    <>
      {/* tapa: del tamaño del perfil, esquinas con el radio del perfil, canto vivo contra el parado
          y redondeo chico sólo arriba; al ras de la cara de afuera de los acostados */}
      <group scale={[1, 1, dz]} position={[0, 0, -dz * (h - t)]} rotation={[Math.PI, 0, 0]}>
        {plate.map((g, i) => (
          <mesh key={i} geometry={g} castShadow receiveShadow>
            {mat(alu, c)}
          </mesh>
        ))}
      </group>
      {slides.map(([g], i) => (
        <mesh key={i} geometry={g} matrixAutoUpdate={false} matrix={mats[i]} castShadow>
          {mat({ ...alu, color: '#bcc1c8' }, c)}
        </mesh>
      ))}
      {holes.map((k, i) => (
        <mesh key={'h' + i} position={k.pos} rotation={k.rot}>
          <cylinderGeometry args={[r, r, 0.5, 20]} />
          {mat({ color: '#2a2c30', metalness: 0.4, roughness: 0.5 }, c)}
        </mesh>
      ))}
    </>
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
    case 'ring':
      return <Ring p={p} />;
    case 'corner':
      return <CornerPiece p={p} c={c} />;
    default:
      return <Simple p={p} c={c} />;
  }
}
