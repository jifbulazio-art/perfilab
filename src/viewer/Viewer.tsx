import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Grid, Line, OrbitControls, OrthographicCamera, PerspectiveCamera } from '@react-three/drei';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Member, Panel, ProfileModel, Vec3 } from '../domain/types';
import { useStore } from '../state/store';
import type { Model } from '../engine/model';
import { memberCenter } from '../engine/assembly';
import { memberMatrix, profileGeometry } from './profileGeometry';
import { setExportRoot } from '../export/exportRoot';
import { markOf } from '../engine/cutlist';

const FINISH: Record<string, { color: string; metalness: number; roughness: number }> = {
  natural: { color: '#c4c8ce', metalness: 0.9, roughness: 0.34 },
  anodizado: { color: '#b3b8bf', metalness: 0.65, roughness: 0.5 },
  'anodizado-negro': { color: '#2b2d31', metalness: 0.55, roughness: 0.42 },
};
const MARK_COLORS = ['#4f9dff', '#ff9f43', '#2ecc71', '#e056fd', '#f9ca24', '#00cec9', '#ff6b6b', '#a29bfe', '#badc58', '#fd79a8'];

function EnvLight() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pm = new THREE.PMREMGenerator(gl);
    const tex = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = tex;
    return () => {
      tex.dispose();
      pm.dispose();
    };
  }, [gl, scene]);
  return null;
}

function ClipSetup({ on }: { on: boolean }) {
  const { gl } = useThree();
  useEffect(() => {
    gl.localClippingEnabled = on;
  }, [gl, on]);
  return null;
}

function explodeOffset(c: Vec3, center: Vec3, f: number): Vec3 {
  return [(c[0] - center[0]) * f * 0.6, (c[1] - center[1]) * f * 0.9, (c[2] - center[2]) * f * 0.6];
}

function MemberMesh({ m, p, color, metal, selected, hovered, technical, explode, center, clip, onSelect, onHover }: {
  m: Member;
  p: ProfileModel;
  color: string;
  metal: { metalness: number; roughness: number };
  selected: boolean;
  hovered: boolean;
  technical: boolean;
  explode: number;
  center: Vec3;
  clip: THREE.Plane[];
  onSelect: (e: ThreeEvent<MouseEvent>) => void;
  onHover: (on: boolean) => void;
}) {
  const geom = useMemo(() => profileGeometry(p, m.length), [p, m.length]);
  const edges = useMemo(() => (technical ? new THREE.EdgesGeometry(geom, 25) : null), [geom, technical]);
  const mat = useMemo(() => {
    const off = explodeOffset(memberCenter(m), center, explode);
    const mm = memberMatrix({ ...m, start: [m.start[0] + off[0], m.start[1] + off[1], m.start[2] + off[2]] });
    return mm;
  }, [m, explode, center]);
  return (
    <group matrixAutoUpdate={false} matrix={mat} userData={{ memberId: m.id }} name={m.id}>
      <mesh geometry={geom} onClick={onSelect} onPointerOver={(e) => (e.stopPropagation(), onHover(true))} onPointerOut={() => onHover(false)} castShadow receiveShadow>
        {technical ? (
          <meshBasicMaterial color={selected ? '#ffd27a' : hovered ? '#e8f0ff' : '#f4f5f7'} clippingPlanes={clip} side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1} />
        ) : (
          <meshStandardMaterial color={selected ? '#ffb02e' : color} emissive={hovered && !selected ? '#2a4a7a' : '#000000'} metalness={metal.metalness} roughness={metal.roughness} clippingPlanes={clip} side={THREE.DoubleSide} envMapIntensity={1.1} />
        )}
      </mesh>
      {edges && (
        <lineSegments geometry={edges}>
          <lineBasicMaterial color={selected ? '#b35c00' : '#1b1e24'} clippingPlanes={clip} />
        </lineSegments>
      )}
    </group>
  );
}

function PanelMesh({ pn, explode, technical, selected, onSelect, clip }: { pn: Panel; explode: number; technical: boolean; selected: boolean; onSelect: (e: ThreeEvent<MouseEvent>) => void; clip: THREE.Plane[] }) {
  const pos: Vec3 = [pn.min[0] + pn.size[0] / 2, pn.min[1] + pn.size[1] / 2, pn.min[2] + pn.size[2] / 2 + explode * 350];
  const geo = useMemo(() => new THREE.BoxGeometry(...pn.size), [pn.size]);
  const edges = useMemo(() => new THREE.EdgesGeometry(geo), [geo]);
  return (
    <group position={pos} name={pn.id}>
      <mesh geometry={geo} onClick={onSelect} castShadow receiveShadow>
        {technical ? (
          <meshBasicMaterial color={selected ? '#ffe3a6' : '#ffffff'} transparent opacity={0.35} clippingPlanes={clip} depthWrite={false} />
        ) : (
          <meshStandardMaterial color={selected ? '#ffcf73' : pn.color} roughness={0.75} metalness={0} clippingPlanes={clip} />
        )}
      </mesh>
      <lineSegments geometry={edges}>
        <lineBasicMaterial color={technical ? '#1b1e24' : '#5d4a36'} transparent opacity={technical ? 1 : 0.35} clippingPlanes={clip} />
      </lineSegments>
    </group>
  );
}

interface Label3D {
  pos: Vec3; // coordenadas del mueble (Z arriba)
  text: string;
  color: string;
}

function Dim({ a, b, color = '#3aa0ff' }: { a: Vec3; b: Vec3; color?: string }) {
  return <Line points={[a, b]} color={color} lineWidth={1.2} />;
}

const mid = (a: Vec3, b: Vec3): Vec3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];

/** Proyecta etiquetas 3D sobre una capa HTML sin crear raíces React adicionales. */
function LabelProjector({ labels, overlay }: { labels: Label3D[]; overlay: React.RefObject<HTMLDivElement | null> }) {
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera, size }) => {
    const el = overlay.current;
    if (!el) return;
    labels.forEach((l, i) => {
      const node = el.children[i] as HTMLElement | undefined;
      if (!node) return;
      v.set(l.pos[0], l.pos[2], -l.pos[1]).project(camera);
      const hidden = v.z > 1 || v.z < -1;
      node.style.display = hidden ? 'none' : 'block';
      node.style.transform = `translate(-50%, -50%) translate(${((v.x + 1) / 2) * size.width}px, ${((1 - v.y) / 2) * size.height}px)`;
    });
  });
  return null;
}

function CameraRig({ center, size }: { center: Vec3; size: number }) {
  const preset = useStore((s) => s.cameraPreset);
  const { camera, controls } = useThree() as unknown as { camera: THREE.Camera; controls: { target: THREE.Vector3; update: () => void } | null };
  useEffect(() => {
    // centro en coordenadas three (Y arriba)
    const c = new THREE.Vector3(center[0], center[2], -center[1]);
    const d = size * 1.6;
    const dirs: Record<string, [number, number, number]> = {
      iso: [0.85, 0.65, 1],
      frente: [0, 0, 1],
      lateral: [1, 0, 0],
      superior: [0, 1, 0.0001],
      posterior: [0, 0, -1],
    };
    const dir = new THREE.Vector3(...(dirs[preset?.name ?? 'iso'] ?? dirs.iso)).normalize();
    camera.position.copy(c.clone().add(dir.multiplyScalar(d)));
    camera.up.set(0, 1, 0);
    camera.lookAt(c);
    if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
      (camera as THREE.OrthographicCamera).zoom = 0.6 * Math.min(window.innerWidth, window.innerHeight) / size;
      (camera as THREE.OrthographicCamera).updateProjectionMatrix();
    }
    if (controls) {
      controls.target.copy(c);
      controls.update();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset?.n, controls, camera]);
  return null;
}

export default function Viewer({ model }: { model: Model }) {
  const catalog = useStore((s) => s.catalog);
  const flags = useStore((s) => s.flags);
  const selection = useStore((s) => s.selection);
  const select = useStore((s) => s.select);
  const project = useStore((s) => s.projects.find((p) => p.id === s.currentId)!);
  const [hover, setHover] = useState<string | null>(null);
  const asm = model.assembly;
  const finish = FINISH[String(project.params.finish ?? 'natural')] ?? FINISH.natural;

  const { min, max } = asm.bbox;
  const center: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  const size = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2], 300);

  const clipPlanes = useMemo(() => (flags.clip ? [new THREE.Plane(new THREE.Vector3(-1, 0, 0), min[0] + flags.clipPos * (max[0] - min[0]))] : []), [flags.clip, flags.clipPos, min, max]);


  const hidden = new Set(flags.hidden);
  const profOf = (id: string) => catalog.profiles.find((p) => p.id === id)!;
  const markIdx = (id: string) => {
    const mk = markOf(model.cutList, id);
    return mk ? mk.charCodeAt(0) - 65 : 0;
  };

  const selMember = selection?.kind === 'member' ? asm.members.find((m) => m.key === selection.key) : undefined;
  const selJoint = selection?.kind === 'joint' ? asm.joints.find((j) => j.key === selection.key) : undefined;
  const W = max[0] - min[0];
  const D = max[1] - min[1];
  const H = max[2] - min[2];
  const off = Math.max(60, size * 0.06);
  const overlayRef = useRef<HTMLDivElement>(null);
  const dimLines: { a: Vec3; b: Vec3; color: string; text: string }[] =
    flags.showDims && flags.explode === 0
      ? [
          { a: [min[0], min[1] - off, min[2]], b: [max[0], min[1] - off, min[2]], color: '#3aa0ff', text: `${Math.round(W)} mm` },
          { a: [max[0] + off, min[1], min[2]], b: [max[0] + off, max[1], min[2]], color: '#3aa0ff', text: `${Math.round(D)} mm` },
          { a: [max[0] + off, min[1], min[2]], b: [max[0] + off, min[1], max[2]], color: '#3aa0ff', text: `${Math.round(H)} mm` },
        ]
      : [];
  let selDim: { a: Vec3; b: Vec3 } | null = null;
  const labels: Label3D[] = dimLines.map((d) => ({ pos: mid(d.a, d.b), text: d.text, color: d.color }));
  if (selMember && flags.explode === 0) {
    const e: Vec3 = [...selMember.start];
    e[selMember.axis === 'x' ? 0 : selMember.axis === 'y' ? 1 : 2] += selMember.length;
    selDim = { a: selMember.start, b: e };
    labels.push({ pos: mid(selMember.start, e), text: `${selMember.id} · ${Math.round(selMember.length * 10) / 10} mm`, color: '#ffb02e' });
  }
  if (selJoint) labels.push({ pos: selJoint.point, text: selJoint.id, color: '#ffb02e' });

  return (
    <div style={{ position: 'absolute', inset: 0 }}>
    <Canvas shadows="percentage" dpr={[1, 2]} gl={{ antialias: true, preserveDrawingBuffer: true }} onPointerMissed={() => select(null)} style={{ background: flags.technical ? '#fbfbfc' : undefined }}>
      {flags.ortho ? <OrthographicCamera makeDefault near={-50000} far={50000} position={[2000, 1500, 2500]} zoom={0.35} /> : <PerspectiveCamera makeDefault fov={35} near={5} far={60000} position={[2200, 1600, 2600]} />}
      <OrbitControls makeDefault enableDamping dampingFactor={0.12} />
      <CameraRig center={center} size={size} />
      <ClipSetup on={flags.clip} />
      {!flags.technical && <EnvLight />}
      <ambientLight intensity={flags.technical ? 1 : 0.35} />
      <directionalLight position={[1500, 3000, 2000]} intensity={1.4} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-2500} shadow-camera-right={2500} shadow-camera-top={2500} shadow-camera-bottom={-2500} shadow-camera-far={10000} />
      <directionalLight position={[-2000, 1200, -1500]} intensity={0.4} />
      {!flags.technical && (
        <Grid position={[center[0], -0.5, -center[1]]} args={[10000, 10000]} cellSize={100} sectionSize={500} cellColor="#2a2f38" sectionColor="#3a4250" fadeDistance={9000} infiniteGrid />
      )}
      {!flags.technical && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[center[0], -0.6, -center[1]]} receiveShadow>
          <planeGeometry args={[12000, 12000]} />
          <shadowMaterial opacity={0.25} />
        </mesh>
      )}

      {/* Mueble en sistema Z-arriba → Y-arriba de three */}
      <group rotation={[-Math.PI / 2, 0, 0]} name="mueble">
        <group ref={(g) => setExportRoot(g)} name="geometria">
        {asm.members
          .filter((m) => !hidden.has(m.key))
          .map((m) => (
            <MemberMesh
              key={m.key}
              m={m}
              p={profOf(m.profileId)}
              color={flags.colorByMark ? MARK_COLORS[markIdx(m.id) % MARK_COLORS.length] : finish.color}
              metal={flags.colorByMark ? { metalness: 0.2, roughness: 0.6 } : finish}
              selected={selection?.kind === 'member' && selection.key === m.key}
              hovered={hover === m.key}
              technical={flags.technical}
              explode={flags.explode}
              center={center}
              clip={clipPlanes}
              onSelect={(e) => {
                e.stopPropagation();
                select({ kind: 'member', key: m.key });
              }}
              onHover={(on) => setHover(on ? m.key : null)}
            />
          ))}
        {flags.showTop &&
          asm.panels
            .filter((pn) => !hidden.has(pn.key))
            .map((pn) => (
              <PanelMesh
                key={pn.key}
                pn={pn}
                explode={flags.explode}
                technical={flags.technical}
                clip={clipPlanes}
                selected={selection?.kind === 'panel' && selection.key === pn.key}
                onSelect={(e) => {
                  e.stopPropagation();
                  select({ kind: 'panel', key: pn.key });
                }}
              />
            ))}
        {flags.showScrews &&
          asm.screws.map((s, i) => {
            const a = new THREE.Vector3(...s.from);
            const b = new THREE.Vector3(...s.to);
            const len = a.distanceTo(b);
            const mid = a.clone().add(b).multiplyScalar(0.5);
            const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
            return (
              <group key={i}>
                <mesh position={mid} quaternion={q}>
                  <cylinderGeometry args={[s.diameter / 2, s.diameter / 2, len, 12]} />
                  <meshStandardMaterial color="#d4a017" metalness={0.6} roughness={0.4} />
                </mesh>
                <mesh position={a} quaternion={q}>
                  <cylinderGeometry args={[s.diameter * 0.8, s.diameter * 0.8, 3, 16]} />
                  <meshStandardMaterial color="#d4a017" metalness={0.6} roughness={0.4} />
                </mesh>
              </group>
            );
          })}
        </group>
        {flags.showJoints &&
          asm.joints.map((j) => {
            const sel = selection?.kind === 'joint' && selection.key === j.key;
            return (
              <mesh
                key={j.key}
                position={j.point}
                onClick={(e) => {
                  e.stopPropagation();
                  select({ kind: 'joint', key: j.key });
                }}
              >
                <sphereGeometry args={[sel ? 11 : 8, 16, 12]} />
                <meshBasicMaterial color={sel ? '#ffb02e' : j.spec.method === 'tornillo-axial' ? '#ff4d6d' : '#2ecc71'} depthTest={false} transparent opacity={0.9} />
              </mesh>
            );
          })}

        {flags.showDims && flags.explode === 0 && (
          <group>
            {dimLines.map((d, i) => (
              <Dim key={i} a={d.a} b={d.b} color={d.color} />
            ))}
          </group>
        )}
        {selDim && <Dim a={selDim.a} b={selDim.b} color="#ffb02e" />}
      </group>
      <LabelProjector labels={labels} overlay={overlayRef} />
    </Canvas>
    <div ref={overlayRef} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }}>
      {labels.map((l, i) => (
        <div key={i} className="dim-label" style={{ position: 'absolute', left: 0, top: 0, borderColor: l.color, display: 'none' }}>
          {l.text}
        </div>
      ))}
    </div>
    </div>
  );
}
