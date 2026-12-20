import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Grid, Line, OrbitControls, OrthographicCamera, PerspectiveCamera } from '@react-three/drei';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import type { DrawerDef, Member, Panel, ProfileModel, Vec3, ExtraMember } from '../domain/types';
import { useStore } from '../state/store';
import type { Model } from '../engine/model';
import { memberCenter } from '../engine/assembly';
import { memberToFixed } from '../engine/freeze';
import { memberBox, sectionExtents } from '../domain/geometry';
import { memberMatrix, profileGeometry } from './profileGeometry';
import { boardOutlineEdges, drilledGeometry, holedBoardGeometry, notchedBoardGeometry, subtractHoles, subtractNotches, polygonBoardGeometry, withHoleEdges, type BoardHole } from './csg';
import { setExportRoot } from '../export/exportRoot';
import { brushedTexture, panelFaceMaterial, roundedBoardGeometry } from './textures';
import { applyCopy } from '../ui/copyActions';
import { autoBounds, betweenPanelDef, findBridgeCandidate, findPanelPostCandidate, resolveExtraPanels, type BridgeCandidate } from '../engine/extraMembers';
import { findDrawerOpening } from '../engine/drawers';
import { buildAccessories, type AccPrim } from '../engine/accessories';
import { findBoardScrewCandidate, findScrewCandidate, type BoardScrewCandidate, type ScrewCandidate } from '../engine/freeScrews';
import { HardwareMesh } from './hardware';
import PolyPicker from './PolyPicker';
import MoveGizmo from './MoveGizmo';
import PanelHandles from './PanelHandles';
import MeasureTool, { MeasureLine, fmt as fmtMm } from './MeasureTool';
import { lieOnCandidate } from '../engine/lieOn';
import { LedHandles, LedLightPool, LedStripMesh, ledLightSpec, lightPoolSize } from './Leds';
import { effLed, lampGroups, lightBudget } from '../engine/leds';
import CadControls, { cadBlock, clickAllowed, dragGuard } from './CadControls';
import { toggleBracketSide } from '../ui/bracketActions';
import type { ExtraPanel, JointSpec, Warning } from '../domain/types';
import { markOf } from '../engine/cutlist';
import { locateWarnings } from '../engine/warnLocate';
import BoxSelect from './BoxSelect';
import { toast } from '../ui/widgets';
import PanelMoveGizmo from './PanelMoveGizmo';
import AltPicker from './AltPicker';
import { groupOthers, stretchPatches } from './group';
import { FREE_HINT, freeDrag, snapTol, stepRound } from './dragSnap';
import { roundProfile, shapedNotchedGeometry } from './boardShape';
import { hideMemberPrims, rotatePrims, viewToW } from './rotation';
import { newProfileOf, rotationOf } from '../state/store';
import LengthPrompt, { placedLength } from './LengthPrompt';
import type { ViewRotation } from '../domain/types';

const NO_CLIP: THREE.Plane[] = [];

/** giro sólo de vista alrededor de un eje vertical (en coordenadas del dominio) */
function RotWrap({ r, children }: { r?: ViewRotation; children: React.ReactNode }) {
  if (!r || !r.angle) return <>{children}</>;
  return (
    <group position={[r.pivot[0], r.pivot[1], 0]} rotation={[0, 0, (r.angle * Math.PI) / 180]}>
      <group position={[-r.pivot[0], -r.pivot[1], 0]}>{children}</group>
    </group>
  );
}

const FINISH: Record<string, { color: string; metalness: number; roughness: number; brushed: number }> = {
  natural: { color: '#c9cdd2', metalness: 0.82, roughness: 0.38, brushed: 1 },
  anodizado: { color: '#bfc3c9', metalness: 0.6, roughness: 0.52, brushed: 0.7 },
  'anodizado-negro': { color: '#2b2d31', metalness: 0.5, roughness: 0.45, brushed: 0.5 },
  pintado: { color: '#1e1f22', metalness: 0.1, roughness: 0.55, brushed: 0 },
};

/** Variación de tono muy sutil a lo largo del perfil (casi imperceptible). */
function brushedMap(strength: number): THREE.Texture | null {
  if (strength <= 0) return null;
  const t = brushedTexture('#ffffff', strength).clone();
  t.needsUpdate = true;
  t.repeat.set(1 / 120, 1 / 900);
  return t;
}
const MARK_COLORS = ['#4f9dff', '#ff9f43', '#2ecc71', '#e056fd', '#f9ca24', '#00cec9', '#ff6b6b', '#a29bfe', '#badc58', '#fd79a8'];

function EnvLight({ amb = 1 }: { amb?: number }) {
  const { gl, scene, get } = useThree();
  useEffect(() => {
    scene.environmentIntensity = amb;
  }, [scene, amb]);
  useEffect(() => {
    const pm = new THREE.PMREMGenerator(gl);
    const tex = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = tex;
    // los espejos (cámara virtual del reflector) ven el mismo ambiente que ilumina la
    // escena; la cámara principal mantiene el fondo transparente (degradé CSS)
    scene.onBeforeRender = (_r, _s, cam) => {
      scene.background = cam === get().camera ? null : tex;
    };
    return () => {
      scene.onBeforeRender = () => {};
      scene.background = null;
      tex.dispose();
      pm.dispose();
    };
  }, [gl, scene, get]);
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

function MemberMesh({ m, p, color, metal, selected, hovered, technical, explode, center, clip, onSelect, onHover, onMove, map, ghost, xray, endColor }: {
  /** color de los extremos cortados (si difiere del acabado: aluminio a la vista) */
  endColor?: string;
  xray?: boolean;
  map: THREE.Texture | null;
  ghost?: boolean;
  onMove?: (e: ThreeEvent<PointerEvent>) => void;
  m: Member;
  p: ProfileModel;
  color: string;
  metal: { metalness: number; roughness: number; brushed?: number };
  selected: boolean;
  hovered: boolean;
  technical: boolean;
  explode: number;
  center: Vec3;
  clip: THREE.Plane[];
  onSelect: (e: ThreeEvent<MouseEvent>) => void;
  onHover: (on: boolean) => void;
}) {
  const baseGeom = useMemo(() => profileGeometry(p, m.length), [p, m.length]);
  const geom = useMemo(() => (ghost ? baseGeom : drilledGeometry(baseGeom, m, p)), [baseGeom, m, p, ghost]);
  const edges = useMemo(() => (technical ? new THREE.EdgesGeometry(geom, 25) : null), [geom, technical]);
  // mientras se prueba una opción con la vista previa no se tiñe (se ve el color real)
  const previewing = useStore((s) => !!s.preview || s.pickOpen);
  const tint = selected && !previewing;
  // ExtrudeGeometry: grupo 0 = cortes de los extremos, grupo 1 = caras a lo largo
  const mats = useMemo(() => {
    const c = tint ? '#ffb02e' : color;
    const em = hovered && !selected ? '#2a4a7a' : '#000000';
    const see = ghost || xray;
    const common = { transparent: !!see, opacity: ghost ? 0.55 : xray ? 0.28 : 1, depthWrite: !see, clippingPlanes: clip, side: THREE.DoubleSide, emissive: new THREE.Color(em) };
    const side = new THREE.MeshStandardMaterial({ ...common, color: c, map: tint ? null : map, metalness: metal.metalness, roughness: metal.roughness, envMapIntensity: 1.1 });
    const bare = !!endColor && !tint;
    const cap = bare
      ? new THREE.MeshStandardMaterial({ ...common, color: endColor, metalness: 0.6, roughness: 0.6 })
      : new THREE.MeshStandardMaterial({ ...common, color: new THREE.Color(c).lerp(new THREE.Color('#ffffff'), 0.08), metalness: Math.max(0, metal.metalness - 0.25), roughness: Math.min(1, metal.roughness + 0.25) });
    return [cap, side];
  }, [color, endColor, selected, tint, hovered, ghost, xray, clip, map, metal.metalness, metal.roughness]);
  const mat = useMemo(() => {
    const off = explodeOffset(memberCenter(m), center, explode);
    const mm = memberMatrix({ ...m, start: [m.start[0] + off[0], m.start[1] + off[1], m.start[2] + off[2]] });
    return mm;
  }, [m, explode, center]);
  return (
    <group matrixAutoUpdate={false} matrix={mat} userData={{ memberId: m.id, pieceKey: m.key }} name={m.id}>
      <mesh geometry={geom} material={technical ? undefined : mats} onClick={onSelect} onDoubleClick={(e) => (e.stopPropagation(), useStore.getState().focusOn(memberCenter(m), Math.max(40, m.length / 3)))} onPointerMove={onMove} onPointerOver={(e) => (e.stopPropagation(), onHover(true))} onPointerOut={() => onHover(false)} castShadow={!ghost} receiveShadow raycast={ghost ? () => null : undefined}>
        {technical ? (
          <meshBasicMaterial color={selected ? '#ffd27a' : hovered ? '#e8f0ff' : '#f4f5f7'} clippingPlanes={clip} side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1} />
        ) : (
          null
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

/** Cara espejada: reflejo plano real de la escena (sin iluminar, como un espejo de verdad)
 *  apoyado sobre la cara superior (+Z local) de la tabla. */
const MIRROR_TINT: Record<string, string> = { espejo: '#8c9294', 'espejo-bronce': '#a88a66', 'espejo-fume': '#454a4d' };

function MirrorFace({ sx, sy, z, radius, outline, tint, kind, onSelect }: { sx: number; sy: number; z: number; radius: number; outline?: [number, number][]; tint: boolean; kind: string; onSelect: (e: ThreeEvent<MouseEvent>) => void }) {
  const okey = JSON.stringify(outline ?? []);
  const refl = useMemo(() => {
    const sh = new THREE.Shape();
    if (outline && outline.length >= 3) {
      sh.moveTo(outline[0][0], outline[0][1]);
      for (const q of outline.slice(1)) sh.lineTo(q[0], q[1]);
    } else {
      const r = Math.max(0, Math.min(radius, sx / 2 - 0.1, sy / 2 - 0.1));
      const x = -sx / 2;
      const y = -sy / 2;
      sh.moveTo(x + r, y);
      sh.lineTo(x + sx - r, y);
      if (r) sh.quadraticCurveTo(x + sx, y, x + sx, y + r);
      sh.lineTo(x + sx, y + sy - r);
      if (r) sh.quadraticCurveTo(x + sx, y + sy, x + sx - r, y + sy);
      sh.lineTo(x + r, y + sy);
      if (r) sh.quadraticCurveTo(x, y + sy, x, y + sy - r);
      sh.lineTo(x, y + r);
      if (r) sh.quadraticCurveTo(x, y, x + r, y);
    }
    const g = new THREE.ShapeGeometry(sh, 6);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rf = new Reflector(g, { color: 0x8c9294, textureWidth: Math.round(1024 * dpr), textureHeight: Math.round(1024 * dpr), clipBias: 0.003 });
    // la tabla misma queda pegada al plano del espejo: se oculta mientras se calcula el reflejo
    const orig = rf.onBeforeRender.bind(rf);
    rf.onBeforeRender = (...args) => {
      const sibs = (rf.parent?.children ?? []).filter((c) => c !== rf && c.visible);
      for (const c of sibs) c.visible = false;
      try {
        orig(...args);
      } finally {
        for (const c of sibs) c.visible = true;
      }
    };
    const m = rf.material as THREE.ShaderMaterial;
    m.polygonOffset = true;
    m.polygonOffsetFactor = -2;
    m.polygonOffsetUnits = -2;
    return rf;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sx, sy, radius, okey]);
  useEffect(() => () => {
    refl.geometry.dispose();
    refl.dispose();
  }, [refl]);
  useEffect(() => {
    (refl.material as THREE.ShaderMaterial).uniforms.color.value.set(tint ? '#c9a24a' : MIRROR_TINT[kind] ?? MIRROR_TINT.espejo);
  }, [refl, tint, kind]);
  return <primitive object={refl} position={[0, 0, z]} onClick={onSelect} />;
}

function Board({ min, size: wsize, look, textured, technical, selected, clip, seed, lift, onSelect, radius = 0, notches: wnotches, outline: woutline, grain: wgrain, normal, profile, holes: wholes, xray }: { xray?: boolean; holes?: Panel['holes']; grain?: 'x' | 'y'; min: Vec3; size: Vec3; look: Panel['look']; textured: boolean; technical: boolean; selected: boolean; clip: THREE.Plane[]; seed: number; lift: number; onSelect: (e: ThreeEvent<MouseEvent>) => void; radius?: number; notches?: Panel['notches']; outline?: Panel['outline']; normal?: 'x' | 'y'; profile?: Panel['edgeProfile'] }) {
  const pos: Vec3 = [min[0] + wsize[0] / 2, min[1] + wsize[1] / 2, min[2] + wsize[2] / 2 + lift];
  // tabla parada: se arma acostada (espesor en z) y se gira; sin recortes ni forma libre
  // claves por valor: las tablas que no cambiaron no rehacen su geometría ni sus materiales
  const wkey = wsize.join(',');
  const mkey = min.join(',');
  const size = useMemo<Vec3>(() => (normal === 'y' ? [wsize[0], wsize[2], wsize[1]] : normal === 'x' ? [wsize[2], wsize[1], wsize[0]] : wsize), [normal, wkey]); // eslint-disable-line react-hooks/exhaustive-deps
  const rot: [number, number, number] = normal === 'y' ? [Math.PI / 2, 0, 0] : normal === 'x' ? [0, -Math.PI / 2, 0] : [0, 0, 0];
  const notches = normal ? undefined : wnotches;
  const outline = normal ? undefined : woutline;
  const grain = normal ? undefined : wgrain;
  const holes = normal ? undefined : wholes;
  const nkey = JSON.stringify(notches ?? []) + JSON.stringify(outline ?? []) + (grain ?? '') + JSON.stringify(profile ?? null) + JSON.stringify(holes ?? []);
  const gx = grain ? grain === 'x' : undefined;
  const { geo, edges } = useMemo(() => {
    const hl: BoardHole[] = (holes ?? []).map((h) => ({ c: [h.at[0] - pos[0], h.at[1] - pos[1]], r: h.d / 2, cb: h.cb ? { r: h.cb.d / 2, depth: h.cb.depth } : undefined }));
    if (hl.length && !profile) {
      // cantos rectos: agujeros armados en la forma (sin grietas de CSG en la cara)
      const ol: [number, number][] = outline && outline.length >= 3 ? outline.map((p) => [p[0] - pos[0], p[1] - pos[1]] as [number, number]) : [[-size[0] / 2, -size[1] / 2], [size[0] / 2, -size[1] / 2], [size[0] / 2, size[1] / 2], [-size[0] / 2, size[1] / 2]];
      const loc = (notches ?? []).map((n) => ({ c: [(n.min[0] + n.max[0]) / 2 - pos[0], (n.min[1] + n.max[1]) / 2 - pos[1]] as [number, number], s: [n.max[0] - n.min[0], n.max[1] - n.min[1]] as [number, number] }));
      const base = holedBoardGeometry(ol, size[2], hl, gx ?? size[0] >= size[1]);
      const g = loc.length ? subtractNotches(base, loc, size[2]) : base;
      return { geo: g, edges: withHoleEdges(boardOutlineEdges(ol, loc, g), hl, size[2]) };
    }
    const r = raw();
    if (!hl.length) return r;
    return { geo: subtractHoles(r.geo, hl, size[2]), edges: withHoleEdges(r.edges, hl, size[2]) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, radius, nkey, mkey, normal]);
  function raw() {
    const loc = (notches ?? []).map((n) => ({ c: [(n.min[0] + n.max[0]) / 2 - pos[0], (n.min[1] + n.max[1]) / 2 - pos[1]] as [number, number], s: [n.max[0] - n.min[0], n.max[1] - n.min[1]] as [number, number] }));
    const rectOl: [number, number][] = [[-size[0] / 2, -size[1] / 2], [size[0] / 2, -size[1] / 2], [size[0] / 2, size[1] / 2], [-size[0] / 2, size[1] / 2]];
    if (profile || (outline && outline.length >= 3 && radius > 0.05) || (radius > 0.05 && loc.length > 0)) {
      // contorno propio (círculo, esquinas) y/o canto perfilado arriba y abajo
      const ol: [number, number][] = outline && outline.length >= 3 ? outline.map((p) => [p[0] - pos[0], p[1] - pos[1]] as [number, number]) : rectOl;
      // los recortes (perfiles que atraviesan la tabla) se restan del contorno: llevan el mismo canto que el borde
      const g = shapedNotchedGeometry(ol, loc, size[2], profile?.top ?? roundProfile(radius), profile?.bottom ?? roundProfile(radius), gx ?? size[0] >= size[1], roundProfile(radius));
      return { geo: g, edges: new THREE.EdgesGeometry(g, 25) as THREE.BufferGeometry };
    }
    if (outline && outline.length >= 3) {
      const ol = outline.map((p) => [p[0] - pos[0], p[1] - pos[1]] as [number, number]);
      const g = polygonBoardGeometry(ol, size[2], loc, gx ?? size[0] >= size[1]);
      return { geo: g, edges: boardOutlineEdges(ol, loc, g) };
    }
    const g = notchedBoardGeometry(roundedBoardGeometry(size[0], size[1], size[2], radius, gx), loc, size[2], gx);
    return { geo: g, edges: new THREE.EdgesGeometry(g, 30) as THREE.BufferGeometry };
  }
  const previewing = useStore((s) => !!s.preview || s.pickOpen);
  const tint = selected && !previewing;
  const lookKey = JSON.stringify(look);
  const mats = useMemo(() => {
    if (technical) return null;
    const m = [panelFaceMaterial(look, 'face', size[2], textured, seed), panelFaceMaterial(look, 'edge', size[2], textured, seed)];
    for (const x of m) {
      x.clippingPlanes = clip;
      // seleccionada: tinte amarillo (no mientras se previsualiza una terminación)
      if (tint) {
        // amarillo bien visible (como los perfiles): la madera se tiñe y además brilla un poco
        x.color = new THREE.Color('#ffc04a');
        x.emissive = new THREE.Color('#8a5200');
        x.emissiveIntensity = 1;
        // vidrio / acrílico: casi no tienen color propio → se tiñen de amarillo
        if (look.core === 'vidrio' || look.core === 'acrilico') {
          x.color = new THREE.Color('#ffc14d');
          x.opacity = Math.max(x.opacity, 0.35);
        }
      }
      // Transparente (rayos X): las tablas también
      if (xray) {
        x.transparent = true;
        x.opacity = Math.min(x.opacity, 0.25);
        x.depthWrite = false;
      }
      // vidrio/acrílico apoyado directo: que no "pelee" con la cara de la tabla que toca
      if (look.core === 'vidrio' || look.core === 'acrilico') {
        x.polygonOffset = true;
        x.polygonOffsetFactor = -2;
        x.polygonOffsetUnits = -4;
      }
    }
    return m;
  }, [lookKey, size, textured, seed, technical, tint, clip, xray]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <group position={pos} rotation={rot}>
      {technical ? (
        <mesh geometry={geo} onClick={onSelect}>
          <meshBasicMaterial color={selected ? '#ffe3a6' : '#ffffff'} transparent opacity={0.35} clippingPlanes={clip} depthWrite={false} />
        </mesh>
      ) : (
        <mesh geometry={geo} material={mats!} onClick={onSelect} castShadow={!xray && look.core !== 'vidrio' && look.core !== 'acrilico'} receiveShadow renderOrder={look.core === 'vidrio' || look.core === 'acrilico' ? 2 : 0} />
      )}
      {!technical && look.core === 'vidrio' && String(look.coreSpecies).startsWith('espejo') && clip.length === 0 && (
        <MirrorFace sx={size[0]} sy={size[1]} z={size[2] / 2 + 0.3} radius={radius} outline={outline?.map((p) => [p[0] - pos[0], p[1] - pos[1]] as [number, number])} tint={tint} kind={String(look.coreSpecies)} onSelect={onSelect} />
      )}
      <lineSegments geometry={edges}>
        <lineBasicMaterial color={tint && !technical ? '#ffb02e' : technical ? '#1b1e24' : look.core === 'vidrio' ? '#5fa595' : look.core === 'acrilico' ? '#9fb8c0' : '#3d3126'} transparent opacity={technical || tint ? 1 : look.core === 'vidrio' || look.core === 'acrilico' ? 0.7 : 0.25} clippingPlanes={clip} />
      </lineSegments>
    </group>
  );
}

function PanelMesh({ pn, explode, technical, textured, selected, onSelect, clip, onMove, onOut, xray }: { xray?: boolean; pn: Panel; explode: number; technical: boolean; textured: boolean; selected: boolean; onSelect: (e: ThreeEvent<MouseEvent>) => void; clip: THREE.Plane[]; onMove?: (e: ThreeEvent<PointerEvent>) => void; onOut?: () => void }) {
  const lift = explode * 350;
  const seed = pn.id.charCodeAt(2) + pn.id.charCodeAt(1);
  return (
    <group name={pn.id} onPointerMove={onMove} onPointerOut={onOut}>
      <Board holes={pn.holes} normal={pn.normal} grain={pn.grain} notches={pn.notches} outline={pn.outline} profile={pn.edgeProfile} radius={pn.edgeRadius ?? 0} min={pn.min} size={pn.size} look={pn.look} textured={textured} technical={technical} selected={selected} clip={clip} seed={seed} lift={lift} onSelect={onSelect} xray={xray} />
      {pn.inset?.strips.map((st, i) => (
        <Board key={i} normal={pn.normal} grain={pn.grain} min={st.min} size={st.size} look={pn.look} textured={textured} technical={technical} selected={selected} clip={clip} seed={seed + i} lift={lift} onSelect={onSelect} xray={xray} />
      ))}
    </group>
  );
}

/**
 * Manijas para estirar: perfiles agregados libres (en la punta) y piezas base
 * (en los dos extremos; sólo cambia esa pieza, el resto del mueble queda igual).
 */
function StretchHandle({ m, model }: { m: Member; model: Model }) {
  const project = useStore((s) => s.projects.find((p) => p.id === s.currentId)!);
  const def = (project.extraMembers ?? []).find((e) => `extra-${e.id}` === m.key);
  if (def) {
    const st = useStore.getState();
    const i = m.axis === 'x' ? 0 : m.axis === 'y' ? 1 : 2;
    /** nueva geometría con un extremo fijo: sign 1 = cambia el final, -1 = cambia el inicio */
    const geom = (sign: 1 | -1, length: number) => {
      const start = [...m.start] as Vec3;
      if (sign < 0) start[i] = m.start[i] + m.length - length;
      return { start, length };
    };
    // pieza suelta (o anclada, que se suelta al tirar del extremo anclado)
    const fixedApply = (sign: 1 | -1) => (length: number, to?: string) => {
      const g = geom(sign, length);
      if (def.kind === 'fijo') {
        const keepFloor = def.to === '@piso' && sign > 0;
        // selección múltiple: las demás piezas paralelas se estiran lo mismo del mismo lado
        const others = stretchPatches(groupOthers(project, model, m.key), m.axis, sign, length - m.length);
        st.updateExtraMembers({ ...others, [def.id]: { ...g, to: to === '@piso' ? '@piso' : keepFloor ? '@piso' : undefined, ...(to === '@piso' ? { role: 'pata' as const } : {}) } });
      } else {
        st.updateExtraMember(def.id, { ...memberToFixed({ ...m, start: g.start, length: g.length }, def.id), ...(to === '@piso' ? { to: '@piso', role: 'pata' as const } : {}) });
      }
    };
    if (def.kind === 'fijo')
      return (
        <>
          <EndHandle m={m} model={model} sign={1} apply={fixedApply(1)} />
          <EndHandle m={m} model={model} sign={-1} apply={fixedApply(-1)} />
        </>
      );
    if (def.kind !== 'libre' && def.kind !== 'extremo')
      // puente: estirar cualquiera de los dos extremos lo suelta
      return (
        <>
          <EndHandle m={m} model={model} sign={1} apply={fixedApply(1)} />
          <EndHandle m={m} model={model} sign={-1} apply={fixedApply(-1)} />
        </>
      );
    const sg = def.sign ?? 1;
    return (
      <>
        <EndHandle m={m} model={model} sign={sg} apply={(length, to) => useStore.getState().updateExtraMember(def.id, { length, to })} />
        {/* el extremo de donde sale: al tirarlo, el perfil se suelta y queda independiente */}
        <EndHandle m={m} model={model} sign={(-sg) as 1 | -1} apply={fixedApply((-sg) as 1 | -1)} detaches />
      </>
    );
  }
  if (m.key.startsWith('extra-')) return null;
  // pieza base: una manija en cada extremo; sólo cambia esta pieza
  const setEnd = (end: 0 | 1) => (length: number) => {
    // valores del momento en que se empezó a arrastrar (m y project son de ese render)
    const cur = project.memberTrim?.[m.key] ?? [0, 0];
    const next: [number, number] = [...cur];
    next[end] = cur[end] + (length - m.length);
    useStore.getState().setMemberTrim(m.key, next);
  };
  const orig = m.length - (project.memberTrim?.[m.key]?.[0] ?? 0) - (project.memberTrim?.[m.key]?.[1] ?? 0);
  return (
    <>
      <EndHandle m={m} model={model} sign={1} apply={setEnd(1)} original={orig + (project.memberTrim?.[m.key]?.[0] ?? 0)} />
      <EndHandle m={m} model={model} sign={-1} apply={setEnd(0)} original={orig + (project.memberTrim?.[m.key]?.[1] ?? 0)} />
    </>
  );
}

/**
 * Manija en un extremo de un perfil: se mueve sobre su eje con imán a las caras
 * de las piezas que cruza (queda "hasta" esa pieza), al largo original y a 5 mm.
 * sign = 1 → extremo final (el inicio queda fijo); -1 → extremo inicial.
 */
function EndHandle({ m, model, sign, apply, original, detaches }: { m: Member; model: Model; sign: 1 | -1; apply: (length: number, to?: string) => void; original?: number; detaches?: boolean }) {
  const { camera, gl } = useThree();
  // la manija desaparece (terminó de mover / copiar / estirar) sin 'salir' el mouse: la manito no queda pegada
  useEffect(() => () => void (gl.domElement.style.cursor = ''), [gl]);
  const catalog = useStore((s) => s.catalog);
  const [hot, setHot] = useState(false);
  const i = m.axis === 'x' ? 0 : m.axis === 'y' ? 1 : 2;
  const base = sign > 0 ? m.start[i] : m.start[i] + m.length;
  const tip: Vec3 = [...m.start];
  tip[i] = sign > 0 ? m.start[i] + m.length : m.start[i];
  const dirV: Vec3 = [0, 0, 0];
  dirV[i] = sign;
  const onDown = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    cadBlock.active = true;
    const el = gl.domElement;
    const ray = new THREE.Raycaster();
    const vw = viewToW(rotationOf(useStore.getState().current(), m.key));
    const P0 = vw.pt(tip);
    const U = vw.dir(dirV).normalize();
    // caras de otras piezas sobre el eje (para el imán)
    const faces: { at: number; key?: string; label: string; guide?: Vec3 }[] = [];
    if (original && Math.abs(original - m.length) > 0.5) faces.push({ at: original, label: 'largo original' });
    if (m.axis === 'z' && sign < 0) {
      // piso: el mismo nivel que las patas (un perfil agregado queda como pata y sigue a la altura)
      const legs = model.assembly.members.filter((o) => o.role === 'pata' && o.axis === 'z' && !o.key.startsWith('extra-'));
      if (legs.length) {
        const fz = Math.min(...legs.map((o) => o.start[2]));
        if (base - fz > 5) faces.push({ at: base - fz, key: m.key.startsWith('extra-') ? '@piso' : undefined, label: m.key.startsWith('extra-') ? 'piso (queda como pata)' : 'piso' });
      }
    }
    for (const o of model.assembly.members) {
      if (o.key === m.key) continue;
      const po = catalog.profiles.find((x) => x.id === o.profileId)!;
      const ext = sectionExtents(o, po);
      const lo = (ax: 0 | 1 | 2) => (o.axis === ['x', 'y', 'z'][ax] ? o.start[ax] : o.start[ax] - ext[(['x', 'y', 'z'] as const)[ax]] / 2);
      const hi = (ax: 0 | 1 | 2) => (o.axis === ['x', 'y', 'z'][ax] ? o.start[ax] + o.length : o.start[ax] + ext[(['x', 'y', 'z'] as const)[ax]] / 2);
      // la línea del perfil tiene que pasar por la sección de la otra pieza
      const others = ([0, 1, 2] as const).filter((k) => k !== i);
      if (!others.every((k) => m.start[k] > lo(k) - 1 && m.start[k] < hi(k) + 1)) continue;
      for (const [f, what] of [[sign > 0 ? lo(i as 0 | 1 | 2) : hi(i as 0 | 1 | 2), 'hasta'], [sign > 0 ? hi(i as 0 | 1 | 2) : lo(i as 0 | 1 | 2), 'pasando']] as const) {
        const L = (f - base) * sign;
        if (L > 5) faces.push({ at: L, key: what === 'hasta' ? o.key : undefined, label: `${what} ${o.id}` });
      }
    }
    // alineación: el extremo a la par de las puntas/caras de cualquier otra pieza, y el mismo largo que las paralelas
    for (const o of model.assembly.members) {
      if (o.key === m.key) continue;
      const po = catalog.profiles.find((x) => x.id === o.profileId)!;
      const b = memberBox(o, po);
      const c: Vec3 = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
      for (const f of [b.min[i], b.max[i]]) {
        const L = (f - base) * sign;
        if (L <= 5) continue;
        const g: Vec3 = [...c];
        g[i] = f;
        faces.push({ at: L, label: `a la par de ${o.id}`, guide: g });
      }
      if (o.axis === m.axis && Math.abs(o.length - m.length) > 0.05) faces.push({ at: o.length, label: `mismo largo que ${o.id} (${Math.round(o.length * 10) / 10} mm)` });
    }
    let raf = 0;
    let pending: { length: number; to?: string; label?: string; guide?: Vec3 } | null = null;
    // punto del eje más cercano al rayo del mouse (medido desde donde se agarró la bolita: sin salto inicial)
    const param = (ev: PointerEvent) => {
      const r = el.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), camera);
      const w0 = P0.clone().sub(ray.ray.origin);
      const b = U.dot(ray.ray.direction);
      const d = U.dot(w0);
      const e2 = ray.ray.direction.dot(w0);
      const den = 1 - b * b;
      return den < 1e-6 ? null : (b * e2 - d) / den;
    };
    const tGrab = param(e.nativeEvent) ?? 0;
    const move = (ev: PointerEvent) => {
      const t1 = param(ev);
      if (t1 === null) return;
      const t = t1 - tGrab;
      const L = Math.max(10, m.length + t);
      const tol = snapTol(camera, camera.position.distanceTo(P0));
      const free = freeDrag(ev);
      // entre imanes a la misma distancia, primero los que dejan el perfil unido ("hasta") y el mismo largo
      const rank = (f: (typeof faces)[number]) => Math.abs(f.at - L) + (f.key ? -0.01 : 0) + (f.guide ? 0.005 : 0);
      const near = free ? undefined : faces.filter((f) => Math.abs(f.at - L) < tol).sort((a, c) => rank(a) - rank(c))[0];
      // varios imanes en el mismo punto: se nombran todos
      const same = near ? [...new Set(faces.filter((f) => Math.abs(f.at - near.at) < 0.05).map((f) => f.label))] : [];
      pending = near ? { length: near.at, to: faces.find((f) => Math.abs(f.at - near.at) < 0.05 && f.key)?.key, label: same.slice(0, 3).join(' · '), guide: faces.find((f) => Math.abs(f.at - near.at) < 0.05 && f.guide)?.guide } : { length: stepRound(L, free) };
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          if (!pending) return;
          apply(pending.length, pending.to);
          const tipNow: Vec3 = [...m.start];
          tipNow[i] = base + sign * pending.length;
          if (sign > 0) tipNow[i] = m.start[i] + pending.length;
          else tipNow[i] = m.start[i] + m.length - pending.length;
          useStore.getState().setSnapGuide(pending.guide ? [tipNow, pending.guide] : null);
          useStore.getState().setAddHint(`Largo ${Math.round(pending.length * 10) / 10} mm${pending.label ? ` · imán: ${pending.label}` : ''} · ${free ? 'libre, de a 1 mm' : FREE_HINT}${original ? ` · original ${Math.round(original)} mm` : ''}${detaches ? ' · el perfil se suelta y queda como pieza independiente' : ''}`);
        });
    };
    const up = () => {
      cadBlock.active = false;
      dragGuard.until = performance.now() + 150;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      useStore.getState().setSnapGuide(null);
      setTimeout(() => useStore.getState().setAddHint(null), 1500);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const pr = catalog.profiles.find((x) => x.id === m.profileId)!;
  const rr = Math.max(pr.width, pr.height) * 0.32;
  const c: Vec3 = [tip[0] + dirV[0] * (rr + 2), tip[1] + dirV[1] * (rr + 2), tip[2] + dirV[2] * (rr + 2)];
  return (
    <mesh position={c} onPointerDown={onDown} onPointerOver={(e) => (e.stopPropagation(), setHot(true), (gl.domElement.style.cursor = 'grab'))} onPointerOut={() => (setHot(false), (gl.domElement.style.cursor = ''))} renderOrder={5}>
      <sphereGeometry args={[rr, 20, 14]} />
      <meshBasicMaterial color={hot ? '#ffd166' : '#ffb02e'} transparent opacity={0.9} depthTest={false} />
    </mesh>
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

const FLOOR_KEY = '@suelo';

function CameraRig({ center, size, radius }: { center: Vec3; size: number; radius: number }) {
  const preset = useStore((s) => s.cameraPreset);
  const pid = useStore((s) => s.currentId);
  const lastPid = useRef(pid);
  const { camera, scene, controls, size: view } = useThree() as unknown as { camera: THREE.Camera; scene: THREE.Scene; controls: { target: THREE.Vector3; update: () => void } | null; size: { width: number; height: number } };
  const place = (name: string) => {
    // centro en coordenadas three (Y arriba)
    const c = new THREE.Vector3(center[0], center[2], -center[1]);
    // pantalla vertical (celular): alejarse para que el mueble entre a lo ancho
    // distancia para que entre todo el mueble (esfera que lo contiene) con margen, sea cual sea la forma de la pantalla
    const aspect = view.width / Math.max(1, view.height);
    const vfov = (((camera as THREE.PerspectiveCamera).fov ?? 35) * Math.PI) / 180;
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
    const d = Math.max((radius * 1.18) / Math.sin(Math.min(vfov, hfov) / 2), size * 0.8);
    const dirs: Record<string, [number, number, number]> = {
      iso: [0.85, 0.65, 1],
      frente: [0, 0, 1],
      lateral: [1, 0, 0],
      superior: [0, 1, 0.0001],
      posterior: [0, 0, -1],
    };
    const dir = new THREE.Vector3(...(dirs[name] ?? dirs.iso)).normalize();
    camera.position.copy(c.clone().add(dir.multiplyScalar(d)));
    camera.up.set(0, 1, 0);
    camera.lookAt(c);
    if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
      (camera as THREE.OrthographicCamera).zoom = Math.min(view.width, view.height) / (2 * radius * 1.2);
      (camera as THREE.OrthographicCamera).updateProjectionMatrix();
    }
    if (controls) {
      controls.target.copy(c);
      controls.update();
    }
  };
  // lo que se ve ahora (se guarda en cada cuadro): al pasar de perspectiva a ortográfica (o al revés) la
  // vista sigue donde estaba, con el mismo encuadre, en vez de alejarse a ver todo
  // (sólo se guarda la cámara; la escala se mide al cambiar, a la profundidad de lo que está en el centro)
  type Snap = { pos: THREE.Vector3; target: THREE.Vector3; quat: THREE.Quaternion; ortho: boolean; zoom: number; fov: number };
  const rig = useRef<{ n: number | undefined; cam: THREE.Camera | null; snap: Snap | null }>({ n: preset?.n, cam: null, snap: null });
  useFrame(() => {
    if (!controls || rig.current.cam !== camera) return;
    const oc = camera as THREE.OrthographicCamera;
    const ortho = !!oc.isOrthographicCamera;
    const zoom = ortho ? oc.zoom : 1;
    const fov = (camera as THREE.PerspectiveCamera).fov ?? 35;
    const sn = rig.current.snap;
    if (sn) {
      sn.pos.copy(camera.position);
      sn.target.copy(controls.target);
      sn.quat.copy(camera.quaternion);
      sn.ortho = ortho;
      sn.zoom = zoom;
      sn.fov = fov;
    } else rig.current.snap = { pos: camera.position.clone(), target: controls.target.clone(), quat: camera.quaternion.clone(), ortho, zoom, fov };
  });
  /** Punto que se ve en el centro de la pantalla (la pieza que se está mirando), o el foco de la cámara. */
  const centerPoint = (pos: THREE.Vector3, fwd: THREE.Vector3, target: THREE.Vector3) => {
    const root = scene.getObjectByName('mueble');
    if (root) {
      const rc = new THREE.Raycaster(pos.clone().addScaledVector(fwd, -1e5), fwd.clone());
      const ok = (o: THREE.Object3D) => {
        for (let x: THREE.Object3D | null = o; x; x = x.parent) if (!x.visible || x.userData?.noPick) return false;
        return true;
      };
      // una cámara ortográfica también ve lo que está "detrás" de su posición: se mide sobre toda la recta
      const hit = rc.intersectObject(root, true).find((h) => (h.object as THREE.Mesh).isMesh && ok(h.object) && h.point.clone().sub(pos).dot(fwd) > -1e4);
      if (hit) return hit.point.clone();
    }
    return pos.clone().addScaledVector(fwd, Math.max(1, target.clone().sub(pos).dot(fwd)));
  };
  useEffect(() => {
    if (!controls) return;
    // al cambiar de cámara los controles se vuelven a armar: esperar a los que ya manejan la cámara nueva
    const obj = (controls as unknown as { object?: THREE.Camera }).object;
    if (obj && obj !== camera) return;
    const r = rig.current;
    // al abrir otro diseño (o una tipología base) la cámara vuelve a la vista isométrica
    if (lastPid.current !== pid) {
      lastPid.current = pid;
      r.n = preset?.n;
      place('iso');
      r.cam = camera;
      return;
    }
    // Reiniciar / vistas: encuadre pedido
    if (r.n !== preset?.n) {
      r.n = preset?.n;
      place(preset?.name ?? 'iso');
      r.cam = camera;
      return;
    }
    if (r.cam === camera) return;
    const sn = r.snap;
    if (!r.cam || !sn) place(preset?.name ?? 'iso');
    else {
      // cambió la cámara (Orto): misma dirección, mismo punto en el centro y lo que se mira del mismo tamaño
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(sn.quat);
      const piv = centerPoint(sn.pos, fwd, sn.target);
      const tanH = (f: number) => Math.tan((f * Math.PI) / 360);
      // alto visible (mm) a la profundidad del punto mirado, con la cámara de antes
      const visH = sn.ortho ? view.height / Math.max(1e-6, sn.zoom) : 2 * Math.max(1, piv.clone().sub(sn.pos).dot(fwd)) * tanH(sn.fov);
      const oc = camera as THREE.OrthographicCamera;
      if (oc.isOrthographicCamera) {
        camera.position.copy(piv).addScaledVector(fwd, -Math.max(500, piv.distanceTo(sn.pos)));
        oc.zoom = view.height / Math.max(1e-3, visH);
        oc.updateProjectionMatrix();
      } else {
        camera.position.copy(piv).addScaledVector(fwd, -Math.max(5, visH / (2 * tanH((camera as THREE.PerspectiveCamera).fov ?? 35))));
      }
      sn.target.copy(piv);
      camera.quaternion.copy(sn.quat);
      camera.up.set(0, 1, 0);
      controls.target.copy(sn.target);
      controls.update();
      camera.quaternion.copy(sn.quat);
      camera.updateMatrixWorld();
    }
    r.cam = camera;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset?.n, pid, controls, camera]);
  // vista previa de otro diseño (lista de diseños): siempre la misma vista isométrica, con todo el diseño
  // a la vista; al salir, la cámara vuelve a donde estaba
  const previewFit = useStore((s) => s.previewFit);
  const saved = useRef<{ pos: THREE.Vector3; target: THREE.Vector3; zoom: number; pid: string } | null>(null);
  useEffect(() => {
    if (previewFit) {
      if (!saved.current) saved.current = { pos: camera.position.clone(), target: controls ? controls.target.clone() : new THREE.Vector3(), zoom: (camera as THREE.OrthographicCamera).zoom ?? 1, pid };
      place('iso');
    } else if (saved.current) {
      const s = saved.current;
      saved.current = null;
      // si mientras tanto se abrió otro diseño, la cámara ya quedó encuadrada para ese
      if (s.pid !== pid) return;
      camera.position.copy(s.pos);
      camera.up.set(0, 1, 0);
      if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
        (camera as THREE.OrthographicCamera).zoom = s.zoom;
        (camera as THREE.OrthographicCamera).updateProjectionMatrix();
      }
      if (controls) {
        controls.target.copy(s.target);
        controls.update();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewFit, center[0], center[1], center[2], size, radius]);
  // enfocar una pieza: misma dirección de vista, acercándose al punto
  const focus = useStore((s) => s.focus);
  useEffect(() => {
    if (!focus || !controls) return;
    const c = new THREE.Vector3(focus.center[0], focus.center[2], -focus.center[1]);
    const dir = camera.position.clone().sub(controls.target).normalize();
    camera.position.copy(c.clone().add(dir.multiplyScalar(Math.max(60, focus.radius * 4))));
    if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
      (camera as THREE.OrthographicCamera).zoom = (0.25 * Math.min(window.innerWidth, window.innerHeight)) / Math.max(30, focus.radius);
      (camera as THREE.OrthographicCamera).updateProjectionMatrix();
    }
    controls.target.copy(c);
    controls.update();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.n]);
  return null;
}

/** Centro aproximado de un herraje (para enfocar la cámara). */
export function primCenter(p: AccPrim): Vec3 {
  switch (p.kind) {
    case 'screw':
    case 'bracket':
    case 'cap':
      return p.origin;
    case 'leveler':
      return p.floor;
    case 'box':
    case 'ring':
    case 'corner':
      return p.center;
    default:
      return p.a;
  }
}
const focusPrim = (p: AccPrim) => useStore.getState().focusOn(primCenter(p), 25);

function Accessories({ prims, groups, selectedId, onClick }: { prims: AccPrim[]; groups: Set<string>; selectedId: string | null; onClick: (p: AccPrim) => void }) {
  return (
    <group name="herrajes">
      {prims
        .filter((p) => groups.has(p.group))
        .map((p) => (
          <group key={p.id} userData={{ accId: p.info || p.kind === 'bracket' ? p.id : undefined }} onDoubleClick={(e) => (e.stopPropagation(), focusPrim(p))}>
            <HardwareMesh p={p} selected={p.id === selectedId} onClick={p.info || p.kind === 'bracket' ? (e) => {
              // con otras herramientas (tabla, perfil, tornillo...) el clic sigue hasta el perfil de atrás
              const t = useStore.getState().tool;
              if (t !== 'seleccionar' && !(t === 'escuadras' && p.kind === 'bracket')) return;
              e.stopPropagation();
              if (clickAllowed()) onClick(p);
            } : undefined} />
          </group>
        ))}
    </group>
  );
}

/** Marca de advertencia: anillo que late, visible a través de las piezas. */
function WarnMarker({ p, color }: { p: Vec3; color: string }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (ref.current) ref.current.scale.setScalar(1 + 0.25 * Math.sin(clock.elapsedTime * 5));
  });
  return (
    <group ref={ref} position={p} userData={{ noPick: true }}>
      <mesh raycast={() => null} renderOrder={9}>
        <sphereGeometry args={[9, 16, 12]} />
        <meshBasicMaterial color={color} depthTest={false} transparent opacity={0.95} />
      </mesh>
      <mesh raycast={() => null} renderOrder={9}>
        <sphereGeometry args={[18, 20, 14]} />
        <meshBasicMaterial color={color} depthTest={false} transparent opacity={0.25} />
      </mesh>
    </group>
  );
}

/** Vista previa (verde, translúcida) de una tabla por agregar. */
function GhostPanel({ pn }: { pn: Panel }) {
  const geo = useMemo(() => {
    const T = pn.size[2];
    if (pn.outline && pn.outline.length >= 3) {
      const g = new THREE.ExtrudeGeometry(new THREE.Shape(pn.outline.map((p) => new THREE.Vector2(p[0], p[1]))), { depth: T, bevelEnabled: false });
      g.translate(0, 0, pn.min[2]);
      return g;
    }
    const g = new THREE.BoxGeometry(pn.size[0], pn.size[1], T);
    g.translate(pn.min[0] + pn.size[0] / 2, pn.min[1] + pn.size[1] / 2, pn.min[2] + T / 2);
    return g;
  }, [pn]);
  return (
    <mesh geometry={geo} raycast={() => null} userData={{ noPick: true }} renderOrder={3}>
      <meshStandardMaterial color="#2ecc71" transparent opacity={0.45} depthWrite={false} />
    </mesh>
  );
}

export default function Viewer({ model }: { model: Model }) {
  const catalog = useStore((s) => s.catalog);
  const flags = useStore((s) => s.flags);
  const selection = useStore((s) => s.selection);
  const select = useStore((s) => s.select);
  const realProject = useStore((s) => s.projects.find((p) => p.id === s.currentId)!);
  const previewFn = useStore((s) => s.preview);
  // con vista previa (pasar el mouse por un color, un material...) se dibuja el proyecto previsto
  const project = useMemo(() => {
    if (!previewFn) return realProject;
    try {
      return previewFn(realProject);
    } catch {
      return realProject;
    }
  }, [realProject, previewFn]);
  const [hover, setHover] = useState<string | null>(null);
  const tool = useStore((s) => s.tool);
  const addExtra = useStore((s) => s.addExtraMember);
  const [cand, setCand] = useState<(BridgeCandidate & { fromKey: string; lie?: { axis: 'x' | 'y' | 'z'; sign: 1 | -1; snaps: string[] } }) | { error: string; fromKey: string } | null>(null);
  const [dcand, setDcand] = useState<Omit<DrawerDef, 'id'> | { error: string } | null>(null);
  const [tcand, setTcand] = useState<{ def: Omit<ExtraPanel, 'id'>; panel: Panel; fromKey: string } | { error: string; fromKey: string } | null>(null);
  const [tpick, setTpick] = useState<{ keys: string[]; mount: 'apoyada' | 'calada'; hint: [number, number] } | null>(null);
  const tablaMode = useStore((s) => s.tablaMode);
  const boardT = Number(project.params.topThickness ?? 18) || 18;
  /** Tabla tal como quedaría (mismo cálculo que el modelo), o el motivo por el que no se puede. */
  const previewPanel = (def: Omit<ExtraPanel, 'id'>): Panel | { error: string } => {
    const w: Warning[] = [];
    const look = model.assembly.panels[0]?.look ?? { core: 'mdf', coreSpecies: null, coreColor: '#c9b79c', plyThickness: 1.5, face: { type: 'natural', species: null, color: '#c9b79c' }, edge: { type: 'visible', species: null, color: '#c9b79c' } };
    const r = resolveExtraPanels([{ ...def, id: 'vista' }], model.assembly.members, catalog, look as Panel['look'], '', w, 0, undefined, model.assembly.panels, Number(useStore.getState().current().params.topEdgeRadius ?? 2));
    return r[0] ?? { error: (w[0]?.message ?? 'no se puede').replace(/^Tabla agregada 1: /, '').replace(/\. No se incluye\.$/, '') };
  };
  /** Definición automática según la cara del perfil que se apunta. */
  const autoPanelDef = (key: string, hit: Vec3, nrm: Vec3): Omit<ExtraPanel, 'id'> | { error: string } => {
    const m = model.assembly.members.find((x) => x.key === key);
    if (!m || m.axis === 'z' || nrm[2] < -0.3) return { error: 'apuntá a la cara de arriba (apoyada) o a una cara lateral (calada) de un perfil horizontal' };
    const pi = m.axis === 'x' ? 1 : 0;
    const at = hit[m.axis === 'x' ? 0 : 1];
    if (nrm[2] > 0.7) {
      const s0: 1 | -1 = hit[pi] >= m.start[pi] ? 1 : -1;
      const ab = autoBounds(key, s0, at, model.assembly.members, catalog) ?? autoBounds(key, -s0 as 1 | -1, at, model.assembly.members, catalog);
      return ab ? { a: key, thickness: boardT, overhang: 0, mount: 'apoyada', bounds: ab.bounds, hint: ab.hint } : { a: key, thickness: boardT, overhang: 0, mount: 'apoyada' };
    }
    const side: 1 | -1 = nrm[pi] >= 0 ? 1 : -1;
    const ab = autoBounds(key, side, at, model.assembly.members, catalog);
    if (!ab) return { error: 'de ese lado no hay perfiles que formen un vano' };
    return { a: key, thickness: boardT, overhang: 0, mount: 'calada', bounds: ab.bounds, hint: ab.hint };
  };
  /** Tabla apoyada sobre otra tabla: sobre su cara de arriba o sobre una de sus lengüetas (galce). */
  const restDef = (pn: Panel, hit: Vec3): Omit<ExtraPanel, 'id'> => {
    const r5 = (v: number) => Math.round(v / 5) * 5;
    const r1 = (v: number) => Math.round(v * 10) / 10;
    const top = pn.min[2] + pn.size[2];
    const base = pn.key.split('~')[0];
    const st = (pn.inset?.strips ?? []).find((x) => Math.abs(x.min[2] + x.size[2] - hit[2]) < 0.8 && hit[0] > x.min[0] - 0.5 && hit[0] < x.min[0] + x.size[0] + 0.5 && hit[1] > x.min[1] - 0.5 && hit[1] < x.min[1] + x.size[1] + 0.5);
    if (st && Math.abs(top - hit[2]) > 0.8) {
      // lengüeta: la tabla nueva arranca en el canto de la tabla y sale 100 mm, a lo largo de toda la lengüeta
      const e = st.size[0] < st.size[1] ? 0 : 1;
      const a = 1 - e;
      const out = st.min[e] + st.size[e] / 2 < pn.min[e] + pn.size[e] / 2 ? -1 : 1;
      const c = out < 0 ? pn.min[e] : pn.min[e] + pn.size[e];
      const r: [number, number] = out < 0 ? [c - 100, c] : [c, c + 100];
      const al: [number, number] = [st.min[a], st.min[a] + st.size[a]];
      const rect = (x: [number, number], y: [number, number]): [number, number][] => [[r1(x[0]), r1(y[0])], [r1(x[1]), r1(y[0])], [r1(x[1]), r1(y[1])], [r1(x[0]), r1(y[1])]];
      const edge = st.edge ?? (e === 0 ? (out < 0 ? 'u0' : 'u1') : out < 0 ? 'v0' : 'v1');
      const T = Math.max(3, Math.round((top - (st.min[2] + st.size[2])) * 2) / 2);
      return { a: '', thickness: T, overhang: 0, mount: 'apoyada', outline: e === 0 ? rect(r, al) : rect(al, r), z: st.min[2] + st.size[2], restOn: { panel: base, edge } };
    }
    const x0 = r5(hit[0] - 150), y0 = r5(hit[1] - 50);
    return { a: '', thickness: boardT, overhang: 0, mount: 'apoyada', outline: [[x0, y0], [x0 + 300, y0], [x0 + 300, y0 + 100], [x0, y0 + 100]], z: top, restOn: { panel: base } };
  };
  const pickPanel = useMemo(() => {
    if (!tpick || !tpick.keys.length) return null;
    return previewPanel({ a: tpick.keys[0], thickness: boardT, overhang: 0, mount: tpick.mount, bounds: tpick.keys, hint: tpick.hint });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tpick, model]);
  useEffect(() => {
    if (tool !== 'tabla' || tablaMode !== 'auto') setTpick(null);
  }, [tool, tablaMode]);
  const commitPick = () => {
    if (!tpick || !pickPanel || 'error' in pickPanel) return;
    const id = addPanel({ a: tpick.keys[0], thickness: boardT, overhang: 0, mount: tpick.mount, bounds: tpick.keys, hint: tpick.hint });
    setTpick(null);
    select({ kind: 'panel', key: `tabla-extra-${id}` });
  };
  useEffect(() => {
    if (!tpick) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        commitPick();
      } else if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        setTpick(null);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });
  const freeLength = useStore((s) => s.freeLength);
  const addPanel = useStore((s) => s.addExtraPanel);
  // ---- tabla entre 2 perfiles (también parada): primer perfil elegido y vista previa
  const entreMount = useStore((s) => s.entreMount);
  const [epick, setEpick] = useState<{ a: string; nrm: Vec3 } | null>(null);
  const [ecand, setEcand] = useState<{ def: Omit<ExtraPanel, 'id'>; panel: Panel; fromKey: string } | { error: string; fromKey: string } | null>(null);
  useEffect(() => {
    if (tool !== 'tabla' || tablaMode !== 'entre') {
      setEpick(null);
      setEcand(null);
    }
  }, [tool, tablaMode]);
  useEffect(() => setEcand(null), [entreMount]);
  useEffect(() => {
    if (!epick) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        setEpick(null);
        setEcand(null);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [epick]);
  /** Tabla entre el primer perfil y éste. El lado (cara o ranura) sale de la cara apuntada, o del lado que mira a la cámara. */
  const entreDef = (bKey: string, nrm: Vec3, camera: THREE.Camera): Omit<ExtraPanel, 'id'> | { error: string } => {
    if (!epick) return { error: 'elegí primero un perfil' };
    const look = model.assembly.panels[0]?.look;
    const glass = look?.core === 'vidrio' || look?.core === 'acrilico';
    const first = betweenPanelDef(epick.a, bKey, entreMount, 1, boardT, model.assembly.members, catalog, glass);
    if ('error' in first) return first;
    const n = ['x', 'y', 'z'].indexOf(first.plane!.normal);
    const A = model.assembly.members.find((m) => m.key === epick.a)!;
    const cam: Vec3 = [camera.position.x, -camera.position.z, camera.position.y];
    const side: 1 | -1 = Math.abs(nrm[n]) > 0.7 ? (nrm[n] > 0 ? 1 : -1) : Math.abs(epick.nrm[n]) > 0.7 ? (epick.nrm[n] > 0 ? 1 : -1) : cam[n] >= A.start[n] ? 1 : -1;
    return side === 1 ? first : betweenPanelDef(epick.a, bKey, entreMount, side, boardT, model.assembly.members, catalog, glass);
  };
  useEffect(() => {
    if (tool !== 'tabla') setTcand(null);
  }, [tool]);
  const setAddHint = useStore((s) => s.setAddHint);
  const extraSpec: JointSpec = ((project.params.joints as Record<string, JointSpec> | undefined)?.lowerLeg) ?? { method: 'tornillo-axial', bracketType: 'interna', bracketCount: 1 };
  useEffect(() => {
    if (tool !== 'agregar') setCand(null);
  }, [tool]);
  const [scand, setScand] = useState<((ScrewCandidate | BoardScrewCandidate) & { fromKey: string }) | { error: string; fromKey: string } | null>(null);
  const moving = useStore((s) => s.moving);
  useEffect(() => {
    if (tool !== 'tornillo') return setScand(null);
  }, [tool]);
  useEffect(() => {
    if (tool !== 'tornillo') return;
    const what = moving ? 'Mover tornillo' : 'Nuevo tornillo';
    if (!scand) return setAddHint(`${what}: pasá el mouse sobre la cara de un perfil (se imanta a los orificios de la pieza de atrás), o sobre la cara de arriba de una tabla para atornillarla desde arriba a los perfiles de abajo.`);
    if ('error' in scand) return setAddHint(`No se puede: ${scand.error}.`);
    if ('note' in scand) return setAddHint(`${what} desde arriba, a través de la tabla · ${scand.snapped === 'orificio' ? `enrosca en ${scand.label}` : `${scand.label}`} · ${scand.note} · clic para colocar`);
    const mm = Math.round(scand.def.pos);
    setAddHint(`${what} en ${model.assembly.members.find((m) => m.key === scand.def.a)?.id} a ${mm} mm · ${scand.snapped === 'orificio' ? `enrosca en ${scand.label}` : scand.snapped === 'ranura' ? 'sobre el eje de la ranura (cabeza escondida)' : 'posición libre'} · clic para colocar`);
  }, [tool, scand, moving, model.assembly.members, setAddHint]);
  const placeScrew = (key: string) => {
    if (!scand || 'error' in scand || scand.fromKey !== key) return;
    const st = useStore.getState();
    if (moving && 'freeId' in moving) st.updateFreeScrew(moving.freeId, { through: undefined, x: undefined, y: undefined, rel: undefined, ...scand.def });
    else {
      if (moving && 'jointKey' in moving) {
        const cur = model.assembly.screws.filter((s) => s.jointKey === moving.jointKey).map((s) => s.uv);
        const next = cur.filter((p) => Math.abs(p[0] - moving.uv[0]) > 0.5 || Math.abs(p[1] - moving.uv[1]) > 0.5);
        st.setJointOverride(moving.jointKey, next.length ? { screwPoints: next } : { method: 'solo-escuadras', screwPoints: undefined });
      }
      st.addFreeScrew(scand.def);
    }
    if (moving) {
      st.setMoving(null);
      st.setTool('seleccionar');
    }
    setScand(null);
  };
  useEffect(() => {
    if (tool === 'tornillo') return;
    if (tool === 'tabla') {
      if (tablaMode === 'puntos') return;
      if (tablaMode === 'entre') {
        const mountTxt = entreMount === 'calada' ? 'calada en las ranuras enfrentadas' : 'apoyada contra la cara de los dos perfiles';
        if (!epick) return setAddHint(`Clic en el primer perfil (vertical u horizontal); después en otro paralelo, enfrentado. La tabla queda ${mountTxt}, en el plano que forman (parada o acostada).`);
        const aId = model.assembly.members.find((m) => m.key === epick.a)?.id ?? '?';
        if (!ecand) return setAddHint(`Primer perfil: ${aId} · ahora pasá el mouse por el segundo perfil, paralelo y enfrentado · Esc cancela`);
        if ('error' in ecand) return setAddHint(`${aId} → no se puede: ${ecand.error}. · Esc cancela`);
        const f = ecand.panel.normal ? (ecand.panel.normal === 'y' ? [ecand.panel.size[0], ecand.panel.size[2]] : [ecand.panel.size[1], ecand.panel.size[2]]) : [ecand.panel.size[0], ecand.panel.size[1]];
        return setAddHint(`Tabla ${ecand.panel.normal ? 'parada' : 'acostada'} ${ecand.def.mount} de ${Math.round(f[0])} × ${Math.round(f[1])} mm entre ${aId} y ${model.assembly.members.find((m) => m.key === ecand.fromKey)?.id} · clic para agregar${ecand.def.mount === 'apoyada' ? ' · apuntá a la cara de adelante o de atrás para elegir el lado' : ''} · Esc cancela`);
      }
      if (tpick) {
        const names = tpick.keys.map((k) => model.assembly.members.find((m) => m.key === k)?.id ?? '?').join(', ');
        if (!pickPanel) return setAddHint('Shift+clic en los perfiles que limitan la tabla.');
        if ('error' in pickPanel) return setAddHint(`Límites: ${names} · todavía no: ${pickPanel.error}. Shift+clic para sumar o sacar perfiles · Esc cancela`);
        return setAddHint(`Límites: ${names} · tabla ${tpick.mount} de ${Math.round(pickPanel.size[0])} × ${Math.round(pickPanel.size[1])} mm · Enter para crearla · Shift+clic suma o saca perfiles · Esc cancela`);
      }
      if (!tcand) return setAddHint('Clic en la cara de arriba de un perfil → tabla apoyada en ese vano; en una cara lateral → calada en las ranuras (puede quedar un lado abierto). Shift+clic: elegir vos los perfiles límite y Enter.');
      if ('error' in tcand) return setAddHint(`No se puede: ${tcand.error}.`);
      if (tcand.def.restOn) return setAddHint(`Tabla apoyada sobre ${model.assembly.panels.find((p) => p.key.split('~')[0] === tcand.def.restOn!.panel)?.id ?? 'la tabla'}${tcand.def.restOn.edge ? ' (sobre su lengüeta: espesor para quedar al ras)' : ''}, ${Math.round(tcand.panel.size[0])} × ${Math.round(tcand.panel.size[1])} × ${tcand.def.thickness} mm · clic para agregar · después la estirás con las manijas`);
      return setAddHint(`Nueva tabla ${tcand.def.mount} de ${Math.round(tcand.panel.size[0])} × ${Math.round(tcand.panel.size[1])} mm · clic para agregar · Shift+clic: elegir los perfiles límite`);
    }
    if (tool === 'cajon') {
      if (!dcand) return setAddHint('Cajón: pasá el mouse por el piso del hueco donde va (la tabla o el perfil de abajo). Se arma solo: frente, caja, fondo y rieles. Esc sale.');
      if ('error' in dcand) return setAddHint(`Cajón: ${dcand.error}.`);
      const fa = dcand.front[0] === 'x' ? 0 : 1;
      const la = 1 - fa;
      return setAddHint(`Cajón en un hueco de ${Math.round(dcand.max[la] - dcand.min[la])} × ${Math.round(dcand.max[2] - dcand.min[2])} mm, ${Math.round(dcand.max[fa] - dcand.min[fa])} de profundidad · se abre hacia ${({ 'y-': 'adelante', 'y+': 'atrás', 'x-': 'la izquierda', 'x+': 'la derecha' } as const)[dcand.front]} · clic para agregarlo`);
    }
    if (tool !== 'agregar') return;
    if (!cand && !model.assembly.members.length) return setAddHint('Escena vacía: pasá el mouse por el piso y hacé clic donde va el primer perfil (crudo, sin pie). Parado por defecto; para acostarlo elegí Izq–Der o Adel–Atrás en el panel derecho (G cambia, V invierte). Después escribís el largo.');
    if (cand && !('error' in cand) && cand.fromKey === FLOOR_KEY) {
      const s = cand.geometry.member.start;
      const gm = cand.geometry.member;
      return setAddHint(`Perfil ${gm.axis === 'z' ? 'parado' : gm.axis === 'x' ? 'acostado izq–der' : 'acostado adel–atrás'} de ${Math.round(gm.length)} mm apoyado en el piso, en X ${Math.round(s[0])} · Y ${Math.round(s[1])}${cand.targetKey ? ` (alineado con ${cand.targetKey})` : ''} · clic para ponerlo · G parado/acostado · V invierte`);
    }
    if (cand && !('error' in cand) && cand.lie) {
      const g = cand.geometry.member;
      const from = model.assembly.members.find((m) => m.key === cand.fromKey)?.id;
      const dirTxt = ({ x: ['hacia la izquierda', 'hacia la derecha'], y: ['hacia adelante', 'hacia atrás'], z: ['hacia abajo', 'hacia arriba'] } as const)[cand.lie.axis][cand.lie.sign > 0 ? 1 : 0];
      return setAddHint(`Perfil de ${Math.round(g.length)} mm sobre ${from}, ${dirTxt}${cand.lie.snaps.length ? ` · ${cand.lie.snaps.join(', ')}` : ''} · clic para ponerlo · V invierte el sentido · G cambia la dirección`);
    }
    if (!cand) return setAddHint('Pasá el mouse sobre cualquier cara de un perfil (o sobre la tabla), o sobre el piso para apoyar un perfil (parado o acostado: G). Si hay un perfil paralelo enfrente, el nuevo va hasta él; si no, sale libre. Shift: forzar libre. Sobre la cara cortada (extremo): el nuevo sale perpendicular hacia el lado que apuntes.');
    if ('error' in cand) return setAddHint(`No se puede: ${cand.error}.`);
    const g = cand.geometry.member;
    const from = model.assembly.members.find((m) => m.key === cand.def.a)?.id ?? model.assembly.panels.find((pn) => pn.key === cand.def.a)?.id;
    if (cand.def.kind === 'extremo') setAddHint(`Nuevo perfil de ${Math.round(g.length)} mm cerrando el extremo de ${from}, hacia ${({ x: ['la izquierda', 'la derecha'], y: ['adelante', 'atrás'], z: ['abajo', 'arriba'] } as const)[g.axis][(cand.def.sign ?? 1) > 0 ? 1 : 0]} · apuntá a otra parte de la cara cortada para cambiar la dirección · clic para agregar`);
    else if (cand.def.kind === 'libre') setAddHint(`Nuevo perfil libre de ${Math.round(g.length)} mm desde ${from} · posición ${Math.round(cand.def.pos)} mm · clic para agregar (el largo se cambia después en el panel derecho)`);
    else setAddHint(`Nuevo perfil de ${Math.round(g.length * 10) / 10} mm entre ${from} y ${model.assembly.members.find((m) => m.key === cand.targetKey)?.id} · posición ${Math.round(cand.def.pos)} mm · clic para agregar (Shift: perfil libre)`);
  }, [tool, cand, tcand, dcand, tpick, pickPanel, tablaMode, epick, ecand, entreMount, model.assembly.members, model.assembly.panels, setAddHint]);
  // al cambiar de herramienta se limpia el cartel (los arrastres ponen el suyo)
  useEffect(() => {
    if (tool === 'seleccionar') setAddHint(null);
  }, [tool, setAddHint]);
  /** herramienta Cajón: el hueco que hay arriba de la cara (de arriba) que se apunta */
  const drawerAt = (e: ThreeEvent<PointerEvent | MouseEvent>) => {
    if (!e.face) return null;
    const nW = e.face.normal.clone().transformDirection(e.object.matrixWorld);
    if (nW.y < 0.7) return { error: 'apuntá al piso del hueco (una cara de arriba: tabla o perfil)' };
    const P = e.point;
    return findDrawerOpening([P.x, -P.z, P.y], model.assembly.members, model.assembly.panels, catalog);
  };
  const createDrawer = (e: ThreeEvent<MouseEvent>) => {
    const d = drawerAt(e);
    if (!d) return;
    if ('error' in d) return toast(`Cajón: ${d.error}`);
    const id = useStore.getState().addDrawer(d);
    setDcand(null);
    useStore.getState().setTool('seleccionar');
    select({ kind: 'panel', key: `cajon-${id}-frente` });
    toast('Cajón agregado: elegí riel, espesores y materiales a la derecha · Ctrl+Z para deshacer');
  };
  const onMemberMove = (key: string) => (e: ThreeEvent<PointerEvent>) => {
    if (rotationOf(project, key)?.angle) return;
    if (tool === 'cajon' && flags.explode === 0) {
      e.stopPropagation();
      return setDcand(drawerAt(e));
    }
    if ((tool !== 'agregar' && tool !== 'tornillo' && tool !== 'tabla') || flags.explode > 0 || !e.face) return;
    e.stopPropagation();
    const P = e.point;
    const nW = e.face.normal.clone().transformDirection(e.object.matrixWorld);
    const hit: Vec3 = [P.x, -P.z, P.y];
    const nrm: Vec3 = [nW.x, -nW.z, nW.y];
    if (tool === 'tornillo') {
      const c = findScrewCandidate(key, hit, nrm, model.assembly.members, catalog);
      setScand({ ...c, fromKey: key } as typeof scand);
      return;
    }
    if (tool === 'tabla') {
      if (tablaMode === 'entre') {
        if (!epick || epick.a === key) return setEcand(null);
        const def = entreDef(key, nrm, e.camera);
        if ('error' in def) return setEcand({ error: def.error, fromKey: key });
        const pn = previewPanel(def);
        return setEcand('error' in pn ? { error: pn.error, fromKey: key } : { def, panel: pn, fromKey: key });
      }
      if (tablaMode === 'puntos' || tpick) return;
      const def = autoPanelDef(key, hit, nrm);
      if ('error' in def) return setTcand({ error: def.error, fromKey: key });
      const pn = previewPanel(def);
      return setTcand('error' in pn ? { error: pn.error, fromKey: key } : { def, panel: pn, fromKey: key });
    }
    lastHover.current = { key, hit, nrm, shift: e.nativeEvent.shiftKey };
    memberCand(key, hit, nrm, e.nativeEvent.shiftKey);
  };
  /** perfil nuevo desde una cara: automático (sale de la cara / al de enfrente) o en la dirección elegida */
  const addDir = useStore((s) => s.addDir);
  const snapGuide = useStore((s) => s.snapGuide);
  const addFlip = useStore((s) => s.addFlip);
  const addProfileId = useStore((s) => s.addProfileId);
  const newPid = newProfileOf(project, addProfileId);
  const lastHover = useRef<{ key: string; hit: Vec3; nrm: Vec3; shift: boolean } | null>(null);
  /** largo del perfil nuevo: el elegido o, en automático, chiquito como un cubo (la medida del perfil) */
  const lenFor = (pid: string | undefined | null) => freeLength ?? Math.max(10, catalog.profiles.find((p) => p.id === pid)?.width ?? 40);
  const memberCand = (key: string, hit: Vec3, nrm: Vec3, shift: boolean) => {
    const M = model.assembly.members.find((m) => m.key === key);
    const len = lenFor(newPid ?? M?.profileId);
    if (addDir !== 'auto' && M) {
      const c = lieOnCandidate(M, hit, nrm, catalog, len, addDir, addFlip, newPid, model.assembly.floorZ ?? 0);
      if ('error' in c) return setCand({ error: c.error, fromKey: key });
      return setCand({ def: c.def, geometry: { member: c.member, joints: [], posMin: 0, posMax: 0, length: c.member.length }, targetKey: '', fromKey: key, lie: { axis: c.axis, sign: c.sign, snaps: c.snaps } } as typeof cand);
    }
    const c = findBridgeCandidate(key, hit, nrm, model.assembly.members, catalog, extraSpec, shift, len, newPid);
    setCand({ ...c, fromKey: key } as typeof cand);
  };
  // al cambiar la dirección (botones o teclas) la vista previa se actualiza sin mover el mouse
  useEffect(() => {
    const h = lastHover.current;
    if (tool === 'agregar' && h && cand && cand.fromKey === h.key) memberCand(h.key, h.hit, h.nrm, h.shift);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addDir, addFlip, freeLength, newPid]);
  /** piso (herramienta Agregar): perfil nuevo apoyado donde se apunta */
  const lastFloor = useRef<{ x: number; y: number } | null>(null);
  const onFloorMove = (e: ThreeEvent<PointerEvent>) => {
    if (tool !== 'agregar' || flags.explode > 0) return;
    e.stopPropagation();
    lastFloor.current = { x: e.point.x, y: -e.point.z };
    floorCand(e.point.x, -e.point.z);
  };
  /** perfil nuevo apoyado en el piso: crudo (sin pie; el nivelador o tapón se elige después).
   *  Parado (automático / vertical) o acostado si se eligió Izq–Der o Adel–Atrás (G cambia, V invierte). */
  const floorCand = (px: number, py: number) => {
    const legP = catalog.profiles.find((p) => p.id === newPid) ?? catalog.profiles.find((p) => p.id === model.assembly.members[0]?.profileId) ?? catalog.profiles.find((p) => p.id === (project.params.profiles as { legs?: string } | undefined)?.legs) ?? catalog.profiles[0];
    const hw = legP.width / 2;
    let x = Math.round(px / 5) * 5;
    let y = Math.round(py / 5) * 5;
    // se imanta a la línea de otras piezas paradas y bajo los extremos de los perfiles horizontales
    const xs: [number, string][] = [];
    const ys: [number, string][] = [];
    for (const m of model.assembly.members) {
      if (m.axis === 'z') (xs.push([m.start[0], m.id]), ys.push([m.start[1], m.id]));
      else if (m.axis === 'x') (ys.push([m.start[1], m.id]), xs.push([m.start[0] + hw, m.id], [m.start[0] + m.length - hw, m.id]));
      else (xs.push([m.start[0], m.id]), ys.push([m.start[1] + hw, m.id], [m.start[1] + m.length - hw, m.id]));
    }
    const tol = 25;
    const near = (v: number, list: [number, string][]) => list.reduce<[number, string] | null>((b, c) => (Math.abs(c[0] - v) < tol && (!b || Math.abs(c[0] - v) < Math.abs(b[0] - v)) ? c : b), null);
    const nx = near(x, xs);
    const ny = near(y, ys);
    if (nx) x = nx[0];
    if (ny) y = ny[0];
    const L = lenFor(legP.id);
    const lay = addDir === 'x' || addDir === 'y' ? addDir : null;
    const axis = lay ?? 'z';
    const widthAxis = lay === 'x' ? 'y' : 'x';
    const ext = sectionExtents({ axis, widthAxis }, legP);
    const start: Vec3 = [x, y, lay ? ext.z / 2 : 0];
    if (lay && addFlip) start[lay === 'x' ? 0 : 1] -= L;
    const def: Omit<ExtraMember, 'id'> = { kind: 'fijo', a: '', b: '', dir: axis, pos: 0, offset: 0, profileId: legP.id, orientation: 'canto', start: [...start], length: L, widthAxis, role: lay ? 'refuerzo' : 'pata', label: lay ? 'Perfil' : 'Pata', ...(lay ? {} : { to: '@piso' }) };
    const free = { kind: 'libre' as const, cap: false, covered: false };
    const member = { key: 'nuevo', role: 'refuerzo' as const, label: 'Perfil', profileId: legP.id, axis, start, length: L, widthAxis, optional: true, group: 'Agregados', ends: [free, free] as [typeof free, typeof free] };
    const al = [...new Set([nx?.[1], ny?.[1]].filter(Boolean))].join(', ');
    setCand({ def, geometry: { member, joints: [], posMin: 0, posMax: 0, length: L }, targetKey: al, fromKey: FLOOR_KEY } as typeof cand);
  };
  useEffect(() => {
    const f = lastFloor.current;
    if (tool === 'agregar' && f && cand && cand.fromKey === FLOOR_KEY) floorCand(f.x, f.y);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addDir, addFlip, freeLength, newPid]);
  const onFloorClick = (e: ThreeEvent<MouseEvent>) => {
    if (tool !== 'agregar' || !cand || 'error' in cand || cand.fromKey !== FLOOR_KEY || !clickAllowed()) return;
    e.stopPropagation();
    const id = addExtra(cand.def);
    setCand(null);
    select({ kind: 'member', key: `extra-${id}` });
    placedLength(cand.def, id, cand.def.dir !== 'z' && addFlip ? -1 : undefined);
  };
  const onPanelMove = (pn: Panel) => (e: ThreeEvent<PointerEvent>) => {
    if (rotationOf(project, pn.key)?.angle) return;
    if (tool === 'cajon' && flags.explode === 0) {
      e.stopPropagation();
      return setDcand(drawerAt(e));
    }
    if (tool === 'tornillo' && flags.explode === 0 && e.face && !pn.normal) {
      const nW = e.face.normal.clone().transformDirection(e.object.matrixWorld);
      // sólo la cara de arriba: en los cantos el mouse sigue hasta el perfil de atrás
      if (nW.y < 0.7) return;
      e.stopPropagation();
      const c = findBoardScrewCandidate(pn, [e.point.x, -e.point.z, e.point.y], [nW.x, -nW.z, nW.y], model.assembly.members, catalog);
      return setScand({ ...c, fromKey: pn.key } as typeof scand);
    }
    if (tool === 'tabla' && tablaMode === 'auto' && !tpick && flags.explode === 0 && e.face && !pn.normal) {
      // cara de arriba de una tabla o de su lengüeta: tabla nueva apoyada encima (el resto sigue al perfil de atrás)
      const nW = e.face.normal.clone().transformDirection(e.object.matrixWorld);
      if (nW.y < 0.9) return;
      e.stopPropagation();
      const def = restDef(pn, [e.point.x, -e.point.z, e.point.y]);
      const p = previewPanel(def);
      return setTcand('error' in p ? { error: p.error, fromKey: pn.key } : { def, panel: p, fromKey: pn.key });
    }
    if (tool !== 'agregar' || flags.explode > 0 || !e.face) return;
    e.stopPropagation();
    const P = e.point;
    const nW = e.face.normal.clone().transformDirection(e.object.matrixWorld);
    const c = findPanelPostCandidate(pn, [P.x, -P.z, P.y], [nW.x, -nW.z, nW.y], model.assembly.members, catalog, newPid ?? model.assembly.members[0]?.profileId ?? catalog.profiles[0].id, lenFor(newPid ?? model.assembly.members[0]?.profileId ?? catalog.profiles[0].id));
    setCand({ ...c, fromKey: pn.key } as typeof cand);
  };
  const asm = model.assembly;
  // tiras LED por pieza; las luces de área se reparten entre lámparas (lightBudget); el resto sólo brilla
  const ledEdit = useStore((s) => s.ledEdit);
  // perfil dueño de la tira que se está editando: no se pinta ni muestra sus manijas
  const ledOwner = ledEdit ? (project.leds ?? []).find((l) => l.id === ledEdit)?.member ?? null : null;
  const lenOf = new Map(asm.members.map((x) => [x.key, x.length]));
  // sólo las tiras de piezas que existen, con su largo real (las de punta a punta siguen a la pieza)
  const ledsAll = (project.leds ?? []).filter((l) => lenOf.has(l.member)).map((l) => effLed(l, lenOf.get(l.member)!));
  const ledsBy = new Map<string, typeof ledsAll>();
  for (const l of ledsAll) ledsBy.set(l.member, [...(ledsBy.get(l.member) ?? []), l]);
  // luces reales repartidas entre las lámparas (cada una recibe su parte; no las primeras N de la lista)
  const lampsAll = useMemo(() => lampGroups(asm.members, (id) => catalog.profiles.find((p) => p.id === id), project.leds ?? [], project.groups ?? []), [asm.members, catalog, project.leds, project.groups]);
  const lightK = lightBudget(ledsAll.filter((l) => l.on !== false && !flags.hidden.includes(l.member)), lampsAll, 24);
  const amb = Math.max(0, Math.min(1, flags.ambient ?? 1));
  // fondo: el mismo degradé, oscureciéndose con la luz del entorno
  const shade = (hex: string) => {
    const c = new THREE.Color(hex).multiplyScalar(0.12 + 0.88 * amb);
    return `#${c.getHexString()}`;
  };
  const ambBg = amb < 0.999 ? `radial-gradient(ellipse at 50% 30%, ${shade('#202124')} 0%, ${shade('#101112')} 78%)` : undefined;
  // cajones abiertos (sólo vista): las piezas salen ~3/4 del largo del riel hacia el frente
  const drawersOpen = useStore((s) => s.drawersOpen);
  const drawerDefs = useStore((s) => s.current().drawers);
  const drawerShift = (key: string): [number, number, number] => {
    if (!key.startsWith('cajon-')) return [0, 0, 0];
    const id = key.split('-')[1];
    const d = drawersOpen[id] ? drawerDefs?.find((x) => x.id === id) : undefined;
    if (!d) return [0, 0, 0];
    const len = asm.slides?.find((s) => s.id === `${id}-izq`)?.length ?? 300;
    const v: [number, number, number] = [0, 0, 0];
    v[d.front[0] === 'x' ? 0 : 1] = (d.front[1] === '-' ? -1 : 1) * len * 0.75;
    return v;
  };
  if (import.meta.env.DEV) (window as unknown as { __model: unknown }).__model = model;
  const warnMark = useStore((s) => s.warnMark);
  const measures = useStore((s) => s.measures);
  const multiRaw = useStore((s) => s.multi);
  const multiSel = selection && multiRaw.includes(selection.key) ? multiRaw : [];
  useStore((s) => s.moveMode);
  const markAll = useStore((s) => s.markAll);
  const spot = useMemo(() => {
    const ws = markAll ? model.warnings.filter((w) => w.severity !== 'info') : warnMark ? model.warnings.filter((w) => `${w.code}|${w.message}` === warnMark.id) : [];
    return locateWarnings(model, ws);
  }, [model, warnMark, markAll]);
  const alertKeys = useMemo(() => new Set(spot.members), [spot]);
  const capColor = String(project.params.capColor ?? '#1c1d20');
  const cornerCapColor = String(project.params.cornerCapColor ?? capColor);
  const accPrimsRaw = useMemo(() => buildAccessories(model.assembly, catalog, capColor, cornerCapColor, project.params.cornerCaps !== false), [model.assembly, catalog, capColor, cornerCapColor, project.params.cornerCaps]);
  // los topes de una tabla oculta (y los rieles de un cajón oculto) se ocultan con ella
  const visibleAcc = useMemo(() => {
    const hidM = new Set(flags.hidden.filter((k) => model.assembly.members.some((m) => m.key === k)));
    const shown = hidM.size ? hideMemberPrims(accPrimsRaw, hidM, model.assembly, catalog) : accPrimsRaw;
    const accPrims = project.rotations?.length ? rotatePrims(shown, project.rotations, model.assembly, catalog) : shown;
    if (!flags.showTop) return accPrims.filter((p) => !p.owner);
    const hid = new Set(flags.hidden);
    if (!hid.size) return accPrims;
    const gone = (owner: string) => {
      const ps = model.assembly.panels.filter((pn) => pn.key === owner || pn.key.startsWith(`${owner}~`) || (owner.endsWith('-') && pn.key.startsWith(owner)));
      return ps.length > 0 && ps.every((pn) => hid.has(pn.key) || hid.has(pn.key.split('~')[0]));
    };
    return accPrims.filter((p) => !p.owner || !gone(p.owner));
  }, [accPrimsRaw, flags.hidden, flags.showTop, model.assembly, project.rotations, catalog]);
  const accGroups = new Set<string>(['estructura', ...(flags.showScrews ? ['tornillos'] : []), ...(flags.showHoles ? ['agujeros'] : []), ...(flags.showHardware || tool === 'escuadras' ? ['herrajes'] : []), ...(tool === 'escuadras' ? ['escuadras-libres'] : [])]);
  const onAccClick = (p: AccPrim) => {
    if (tool === 'escuadras' && p.kind === 'bracket') return toggleBracketSide(model, p.pick.jointKey, p.pick.side, p.pick.used);
    if (p.info) select({ kind: 'accessory', key: p.id });
  };
  /** Herramienta Escuadras: las internas van dentro de la ranura y el perfil tapa el clic →
   *  se toma la escuadra (puesta o libre) más cercana al punto cliqueado. */
  const bracketNear = (P: THREE.Vector3): Extract<AccPrim, { kind: 'bracket' }> | null => {
    const q: Vec3 = [P.x, -P.z, P.y];
    const segDist = (a: Vec3, d: Vec3, L: number) => {
      const t = Math.max(0, Math.min(L, (q[0] - a[0]) * d[0] + (q[1] - a[1]) * d[1] + (q[2] - a[2]) * d[2]));
      return Math.hypot(q[0] - a[0] - d[0] * t, q[1] - a[1] - d[1] * t, q[2] - a[2] - d[2] * t);
    };
    let best: Extract<AccPrim, { kind: 'bracket' }> | null = null;
    let bd = Infinity;
    for (const p of visibleAcc) {
      if (p.kind !== 'bracket' || !accGroups.has(p.group)) continue;
      const d = Math.min(segDist(p.origin, p.X, p.L), segDist(p.origin, p.Y, p.L));
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    return best && bd < Math.max(25, best.module * 0.6) ? best : null;
  };
  const pickBracket = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (!clickAllowed()) return;
    const b = bracketNear(e.point);
    if (b) onAccClick(b);
  };

  const finishId = String(project.params.finish ?? 'natural');
  const bareEnds = finishId !== 'natural' && !project.params.cutEndsFinished;
  const finishBase = FINISH[finishId] ?? FINISH.natural;
  const finish = finishId === 'pintado' ? { ...finishBase, color: String(project.params.profileColor ?? '#1e1f22') } : finishBase;
  const alumMap = useMemo(() => (flags.textures && !flags.colorByMark ? brushedMap(finish.brushed) : null), [flags.textures, flags.colorByMark, finish.brushed]);

  const { min, max } = asm.bbox;
  // escena vacía (estructura en blanco): se encuadra un mueble típico
  const empty = !asm.members.length && !asm.panels.length;
  const center: Vec3 = empty ? [600, 300, 350] : [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  const size = empty ? 1400 : Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2], 300);
  const radius = empty ? 900 : Math.max(150, Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2);

  const clipPlanes = useMemo(() => (flags.clip ? [new THREE.Plane(new THREE.Vector3(-1, 0, 0), min[0] + flags.clipPos * (max[0] - min[0]))] : NO_CLIP), [flags.clip, flags.clipPos, flags.clip ? min[0] : 0, flags.clip ? max[0] : 0]); // eslint-disable-line react-hooks/exhaustive-deps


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
  for (const ms of measures) {
    const d = [0, 1, 2].map((i) => Math.abs(ms.b[i] - ms.a[i]));
    const parts = (['X', 'Y', 'Z'] as const).map((n, i) => (d[i] > 0.5 && d.filter((v) => v > 0.5).length > 1 ? `${n} ${fmtMm(d[i])}` : '')).filter(Boolean);
    labels.push({ pos: mid(ms.a, ms.b), text: `${fmtMm(Math.hypot(d[0], d[1], d[2]))} mm${parts.length ? ` (${parts.join(' · ')})` : ''}`, color: '#ffb02e' });
  }

  return (
    <div style={{ position: 'absolute', inset: 0 }}>
    <Canvas shadows="percentage" dpr={[1, 2]} gl={{ antialias: true, preserveDrawingBuffer: true }} onPointerMissed={(ev) => ev.button !== 2 && ev.type !== 'contextmenu' && clickAllowed() && !(tool === 'seleccionar' && (ev.shiftKey || ev.ctrlKey || ev.metaKey)) && (tool === 'agregar' ? setCand(null) : tool === 'tabla' ? setTcand(null) : tool === 'tornillo' ? setScand(null) : select(null))} style={{ background: flags.technical ? '#fbfbfc' : ambBg }}>
      {flags.ortho ? <OrthographicCamera makeDefault near={-50000} far={50000} position={[2000, 1500, 2500]} zoom={0.35} /> : <PerspectiveCamera makeDefault fov={35} near={5} far={60000} position={[2200, 1600, 2600]} />}
      <OrbitControls makeDefault enableDamping={false} enableRotate={false} enableZoom={false} enablePan={false} />
      <CadControls />
      <AltPicker />
      {tool === 'seleccionar' && <BoxSelect model={model} />}
      <CameraRig center={center} size={size} radius={radius} />
      <ClipSetup on={flags.clip} />
      {!flags.technical && <EnvLight amb={amb} />}
      <ambientLight intensity={flags.technical ? 1 : 0.35 * amb} />
      <directionalLight position={[1500, 3000, 2000]} intensity={1.4 * amb} castShadow shadow-bias={-0.0004} shadow-normalBias={1.5} shadow-mapSize={[2048, 2048]} shadow-camera-left={-2500} shadow-camera-right={2500} shadow-camera-top={2500} shadow-camera-bottom={-2500} shadow-camera-far={10000} />
      <directionalLight position={[-2000, 1200, -1500]} intensity={0.4 * amb} />
      {!flags.technical && (
        <Grid position={[center[0], -0.5, -center[1]]} args={[40000, 40000, 40, 40]} cellSize={100} sectionSize={500} cellColor="#2a2f38" sectionColor="#3a4250" fadeDistance={9000} followCamera />
      )}
      {!flags.technical && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[center[0], -0.6, -center[1]]} receiveShadow>
          <planeGeometry args={[12000, 12000]} />
          <shadowMaterial opacity={0.25} />
        </mesh>
      )}
      {!flags.technical && amb < 0.8 && (
        // Con poca luz de ambiente: piso mate que recibe la luz de las tiras LED (el de sombras no la muestra).
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[center[0], -0.7, -center[1]]} receiveShadow userData={{ noPick: true }} raycast={() => null}>
          <planeGeometry args={[12000, 12000]} />
          <meshStandardMaterial color="#8a8d92" roughness={0.85} metalness={0} />
        </mesh>
      )}

      {/* Mueble en sistema Z-arriba → Y-arriba de three */}
      <group rotation={[-Math.PI / 2, 0, 0]} name="mueble">
        <LedLightPool size={lightPoolSize((project.leds ?? []).length)} specs={flags.ledsOn && !flags.technical ? asm.members.flatMap((m) => (ledsBy.get(m.key) ?? []).filter((l) => lightK.has(l.id)).map((l) => ledLightSpec(l, m, profOf(m.profileId), explodeOffset(memberCenter(m), center, flags.explode), lightK.get(l.id)!, rotationOf(project, m.key))).filter((x) => !!x)) : []} />
        <LengthPrompt model={model} />
        <group ref={(g) => setExportRoot(g)} name="geometria">
        {asm.members
          .filter((m) => !hidden.has(m.key))
          .map((m) => (
            <RotWrap key={m.key} r={rotationOf(project, m.key)}>
            <MemberMesh
              key={m.key}
              m={m}
              p={profOf(m.profileId)}
              color={alertKeys.has(m.key) ? '#ff4d4d' : flags.colorByMark ? MARK_COLORS[markIdx(m.id) % MARK_COLORS.length] : project.memberColors?.[m.key] ?? finish.color}
              metal={flags.colorByMark ? { metalness: 0.2, roughness: 0.6 } : project.memberColors?.[m.key] ? { metalness: 0.1, roughness: 0.55 } : finish}
              map={project.memberColors?.[m.key] ? null : alumMap}
              endColor={(bareEnds || !!project.memberColors?.[m.key]) && !project.params.cutEndsFinished && !flags.colorByMark ? '#c9cdd2' : undefined}
              xray={flags.xray}
              selected={((selection?.kind === 'member' && selection.key === m.key) || multiSel.includes(m.key)) && ledOwner !== m.key}
              hovered={hover === m.key || (tool === 'agregar' && !!cand && !('error' in cand) && cand.targetKey === m.key) || (tool === 'tabla' && (!!tpick?.keys.includes(m.key) || epick?.a === m.key))}
              technical={flags.technical}
              explode={flags.explode}
              center={center}
              clip={clipPlanes}
              onSelect={(e) => {
                if (tool === 'escuadras') return pickBracket(e);
                e.stopPropagation();
                if (!clickAllowed()) return;
                if (useStore.getState().copyPick) return applyCopy(model, m.key);
                if (tool === 'cajon') return createDrawer(e);
                if (tool === 'medir') return;
                if (tool === 'tornillo') return placeScrew(m.key);
                if (tool === 'tabla') {
                  if (tablaMode === 'entre') {
                    if (!epick || epick.a === m.key) {
                      const nW = e.face ? e.face.normal.clone().transformDirection(e.object.matrixWorld) : new THREE.Vector3();
                      setEpick(epick?.a === m.key ? null : { a: m.key, nrm: [nW.x, -nW.z, nW.y] });
                      setEcand(null);
                      return;
                    }
                    // si no hubo vista previa (p. ej. en pantalla táctil) se calcula en el clic
                    let def: Omit<ExtraPanel, 'id'> | { error: string } | null = ecand && ecand.fromKey === m.key ? ('error' in ecand ? { error: ecand.error } : ecand.def) : null;
                    if (!def) {
                      const nW = e.face ? e.face.normal.clone().transformDirection(e.object.matrixWorld) : new THREE.Vector3();
                      def = entreDef(m.key, [nW.x, -nW.z, nW.y], e.camera);
                    }
                    if ('error' in def) {
                      toast(`No se puede poner la tabla entre esos dos perfiles: ${def.error}.`);
                      return;
                    }
                    const id = addPanel(def);
                    setEpick(null);
                    setEcand(null);
                    select({ kind: 'panel', key: `tabla-extra-${id}` });
                    return;
                  }
                  if (tablaMode === 'puntos') return;
                  if (e.nativeEvent.shiftKey) {
                    // elegir a mano los perfiles límite
                    if (m.axis === 'z' || !e.face) return;
                    const nW = e.face.normal.clone().transformDirection(e.object.matrixWorld);
                    const P = e.point;
                    const hit: Vec3 = [P.x, -P.z, P.y];
                    const nrm: Vec3 = [nW.x, -nW.z, nW.y];
                    const pi = m.axis === 'x' ? 1 : 0;
                    const mount = nrm[2] > 0.7 ? 'apoyada' : 'calada';
                    const sgn = nrm[2] > 0.7 ? (hit[pi] >= m.start[pi] ? 1 : -1) : nrm[pi] >= 0 ? 1 : -1;
                    const h: [number, number] = [hit[0], hit[1]];
                    h[pi] = m.start[pi] + sgn * 60;
                    setTcand(null);
                    setTpick((t) => {
                      if (!t) return { keys: [m.key], mount, hint: h };
                      const keys = t.keys.includes(m.key) ? t.keys.filter((k) => k !== m.key) : [...t.keys, m.key];
                      return keys.length ? { ...t, keys } : null;
                    });
                    return;
                  }
                  if (tcand && !('error' in tcand) && tcand.fromKey === m.key) {
                    const id = addPanel(tcand.def);
                    setTcand(null);
                    select({ kind: 'panel', key: `tabla-extra-${id}` });
                  }
                  return;
                }
                if (tool === 'agregar') {
                  if (cand && !('error' in cand) && cand.fromKey === m.key) {
                    const id = addExtra(cand.def);
                    setCand(null);
                    select({ kind: 'member', key: `extra-${id}` });
                    placedLength(cand.def, id, cand.lie?.sign);
                  }
                  return;
                }
                // Shift: suma o saca (con su grupo; Ctrl+Shift: sólo la pieza) · Ctrl: sólo esa pieza, aunque esté agrupada
                if (e.nativeEvent.shiftKey) return useStore.getState().toggleMulti(m.key, e.nativeEvent.ctrlKey || e.nativeEvent.metaKey);
                if (e.nativeEvent.ctrlKey || e.nativeEvent.metaKey) return select({ kind: 'member', key: m.key });
                // clic sobre una tira LED (se ve por la boca de la canaleta): se elige sólo la tira
                // la tira (adentro de la canaleta) sólo si el perfil ya estaba elegido:
                // el primer clic elige el perfil, el segundo sobre la tira elige la tira
                const st0 = useStore.getState();
                const already = st0.selection?.kind === 'member' && st0.selection.key === m.key;
                const ledHit = already ? e.intersections.find((h) => h.object.userData?.led && h.distance - e.distance < 25) : undefined;
                if (ledHit) {
                  select({ kind: 'member', key: m.key });
                  useStore.getState().setLedEdit(ledHit.object.userData.led as string);
                  return;
                }
                useStore.getState().pickPiece(m.key);
              }}
              onMove={onMemberMove(m.key)}
              onHover={(on) => {
                setHover(on ? m.key : null);
                if (!on && tool === 'agregar') setCand((c) => (c && c.fromKey === m.key ? null : c));
                if (!on && tool === 'tabla') setTcand((c) => (c && c.fromKey === m.key ? null : c));
                if (!on && tool === 'tabla') setEcand((c) => (c && c.fromKey === m.key ? null : c));
              }}
            />
            {ledsBy.get(m.key)?.map((l) => (
              <LedStripMesh
                key={l.id}
                l={l}
                m={m}
                p={profOf(m.profileId)}
                off={explodeOffset(memberCenter(m), center, flags.explode)}
                on={flags.ledsOn && l.on !== false}
                selected={ledEdit === l.id}
                onSelect={(e) => {
                  if (tool !== 'seleccionar') return;
                  // Shift / Ctrl: lo resuelve el clic del perfil (sumar a la selección, elegir del grupo)
                  if (e.shiftKey || e.ctrlKey || e.metaKey) return;
                  e.stopPropagation();
                  if (!clickAllowed()) return;
                  const st0 = useStore.getState();
                  // primer clic: el perfil (con su grupo); con el perfil ya elegido, el clic en la tira la elige
                  if (st0.selection?.kind === 'member' && st0.selection.key === m.key) {
                    select({ kind: 'member', key: m.key });
                    st0.setLedEdit(l.id);
                  } else st0.pickPiece(m.key);
                }}
              />
            ))}
            {tool === 'seleccionar' && ledEdit && ledsBy.get(m.key)?.some((l) => l.id === ledEdit) && (
              <LedHandles l={ledsBy.get(m.key)!.find((l) => l.id === ledEdit)!} m={m} p={profOf(m.profileId)} off={explodeOffset(memberCenter(m), center, flags.explode)} others={ledsBy.get(m.key)!} />
            )}
            </RotWrap>
          ))}
        {tool === 'tornillo' && scand && !('error' in scand) && (
          <HardwareMesh
            selected={false}
            p={{ id: 'ghost-screw', kind: 'screw', group: 'escuadras-libres', origin: scand.from, u: [(scand.from[0] - scand.to[0]) / Math.hypot(...([0, 1, 2].map((i) => scand.from[i] - scand.to[i]) as [number, number, number])), (scand.from[1] - scand.to[1]) / Math.hypot(...([0, 1, 2].map((i) => scand.from[i] - scand.to[i]) as [number, number, number])), (scand.from[2] - scand.to[2]) / Math.hypot(...([0, 1, 2].map((i) => scand.from[i] - scand.to[i]) as [number, number, number]))], length: Math.hypot(...([0, 1, 2].map((i) => scand.from[i] - scand.to[i]) as [number, number, number])), d: 8, dk: 13, k: 8, head: 'allen' }}
          />
        )}
        {tool === 'seleccionar' && flags.explode === 0 && selection?.kind === 'member' && ledOwner !== selection.key && (() => {
          const sm = asm.members.find((x) => x.key === selection.key);
          return sm ? <RotWrap r={rotationOf(project, sm.key)}>{useStore.getState().moveMode ? <MoveGizmo key={sm.key} m={sm} model={model} /> : <StretchHandle key={sm.key} m={sm} model={model} />}</RotWrap> : null;
        })()}
        {tool === 'seleccionar' && flags.explode === 0 && selection?.kind === 'panel' && selection.key.startsWith('tabla-extra-') && <RotWrap r={rotationOf(project, selection.key)}>{useStore.getState().moveMode ? <PanelMoveGizmo key={selection.key} pkey={selection.key} model={model} /> : <PanelHandles key={selection.key} pkey={selection.key} model={model} />}</RotWrap>}
        {spot.points.map((pt, i) => (
          <WarnMarker key={i} p={pt.p} color={pt.severity === 'error' ? '#ff3b3b' : pt.severity === 'advertencia' ? '#ffa62b' : '#4aa3ff'} />
        ))}
        {tool === 'tabla' && tablaMode === 'auto' && !tpick && tcand && !('error' in tcand) && <GhostPanel pn={tcand.panel} />}
        {tool === 'cajon' && dcand && !('error' in dcand) && <GhostPanel pn={{ id: '', key: 'cajon-vista', label: '', materialId: '', min: dcand.min, size: [dcand.max[0] - dcand.min[0], dcand.max[1] - dcand.min[1], dcand.max[2] - dcand.min[2]], color: '', look: model.assembly.panels[0]?.look as Panel['look'], inset: null }} />}
        {tool === 'tabla' && tablaMode === 'auto' && pickPanel && !('error' in pickPanel) && <GhostPanel pn={pickPanel} />}
        {tool === 'tabla' && tablaMode === 'entre' && ecand && !('error' in ecand) && <GhostPanel pn={ecand.panel} />}
        {tool === 'tabla' && tablaMode === 'puntos' && flags.explode === 0 && <PolyPicker model={model} thickness={boardT} />}
        {tool === 'medir' && flags.explode === 0 ? <MeasureTool model={model} /> : measures.map((ms, i) => <MeasureLine key={i} a={ms.a} b={ms.b} />)}
        {snapGuide && <Line points={snapGuide} color="#ff4fd8" lineWidth={2} dashed dashSize={12} gapSize={8} depthTest={false} renderOrder={12} />}
        {tool === 'agregar' && cand && !('error' in cand) && cand.lie && (() => {
          // flecha: hacia dónde crece el perfil nuevo
          const g = cand.geometry.member;
          const i = ['x', 'y', 'z'].indexOf(g.axis);
          const a: Vec3 = [...g.start];
          const b: Vec3 = [...g.start];
          if (cand.lie.sign > 0) b[i] += g.length;
          else (a[i] += g.length);
          const tip: Vec3 = [...b];
          tip[i] += (cand.lie.sign > 0 ? 1 : -1) * 40;
          const back = (k: number): Vec3 => {
            const q: Vec3 = [...b];
            const j = (i + k) % 3;
            q[j] += 18;
            return q;
          };
          const back2 = (k: number): Vec3 => {
            const q: Vec3 = [...b];
            const j = (i + k) % 3;
            q[j] -= 18;
            return q;
          };
          return (
            <group renderOrder={10}>
              <Line points={[a, tip]} color="#ffb02e" lineWidth={3} depthTest={false} />
              <Line points={[back(1), tip, back2(1)]} color="#ffb02e" lineWidth={3} depthTest={false} />
              <Line points={[back(2), tip, back2(2)]} color="#ffb02e" lineWidth={3} depthTest={false} />
            </group>
          );
        })()}
        {tool === 'agregar' && flags.explode === 0 && (
          <mesh userData={{ noPick: true }} position={[center[0], center[1], -0.2]} onPointerMove={onFloorMove} onPointerOut={() => setCand((c) => (c && c.fromKey === FLOOR_KEY ? null : c))} onClick={onFloorClick}>
            <planeGeometry args={[40000, 40000]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          </mesh>
        )}
        {tool === 'agregar' && cand && !('error' in cand) && (
          <MemberMesh
            key={`ghost-${cand.geometry.member.start.join(',')}-${cand.geometry.member.length}`}
            m={{ ...cand.geometry.member, id: 'nuevo', machining: [] }}
            p={profOf(cand.geometry.member.profileId)}
            color="#2ecc71"
            metal={{ metalness: 0, roughness: 0.5 }}
            map={null}
            ghost
            selected={false}
            hovered={false}
            technical={false}
            explode={0}
            center={center}
            clip={[]}
            onSelect={() => {}}
            onHover={() => {}}
          />
        )}
        {flags.showTop &&
          asm.panels
            .filter((pn) => !hidden.has(pn.key))
            .map((pn) => (
              <RotWrap key={pn.key} r={rotationOf(project, pn.key)}>
              <group position={drawerShift(pn.key)} userData={{ pieceKey: pn.key }}>
              <PanelMesh
                textured={flags.textures}
                key={pn.key}
                pn={pn}
                xray={flags.xray}
                explode={flags.explode}
                technical={flags.technical}
                clip={clipPlanes}
                selected={(selection?.kind === 'panel' && (selection.key === pn.key || (selection.key.startsWith('cajon-') && pn.key.startsWith(selection.key.split('-').slice(0, 2).join('-') + '-')))) || multiSel.includes(pn.key)}
                onSelect={(e) => {
                  // herramienta Tabla: clic en la cara de arriba de una tabla o lengüeta → tabla apoyada encima
                  if (tool === 'tabla' && tcand && !('error' in tcand) && tcand.fromKey === pn.key && tcand.def.restOn) {
                    e.stopPropagation();
                    if (!clickAllowed()) return;
                    const id = addPanel(tcand.def);
                    setTcand(null);
                    select({ kind: 'panel', key: `tabla-extra-${id}` });
                    return;
                  }
                  if (tool === 'escuadras') return pickBracket(e);
                  if (tool === 'tornillo' && scand && !('error' in scand) && scand.fromKey === pn.key) {
                    e.stopPropagation();
                    if (!clickAllowed()) return;
                    return placeScrew(pn.key);
                  }
                  // herramienta Tabla / Medir: el clic sigue hasta el perfil que está detrás de la tabla
                  if (tool === 'tabla' || tool === 'medir') return;
                  e.stopPropagation();
                  if (!clickAllowed()) return;
                  if (tool === 'cajon') return createDrawer(e);
                  if (tool === 'agregar') {
                    if (cand && !('error' in cand) && cand.fromKey === pn.key) {
                      const id = addExtra(cand.def);
                      setCand(null);
                      select({ kind: 'member', key: `extra-${id}` });
                      placedLength(cand.def, id, cand.lie?.sign);
                    }
                    return;
                  }
                  if (useStore.getState().copyPick?.what === 'tabla') return void import('../ui/RightPanel').then(({ applyPanelCopy }) => applyPanelCopy(pn.key));
                  // Shift: suma o saca (con su grupo; Ctrl+Shift: sólo la pieza) · Ctrl: sólo esa pieza, aunque esté agrupada
                  if (e.nativeEvent.shiftKey) return useStore.getState().toggleMulti(pn.key, e.nativeEvent.ctrlKey || e.nativeEvent.metaKey);
                  if (e.nativeEvent.ctrlKey || e.nativeEvent.metaKey) return select({ kind: 'panel', key: pn.key });
                  useStore.getState().pickPiece(pn.key);
                }}
                onMove={onPanelMove(pn)}
                onOut={() => (tool === 'agregar' ? setCand((c) => (c && c.fromKey === pn.key ? null : c)) : tool === 'tabla' && setTcand((c) => (c && c.fromKey === pn.key ? null : c)))}
              />
              </group>
              </RotWrap>
            ))}
        {flags.explode === 0 && <Accessories prims={visibleAcc} groups={accGroups} selectedId={selection?.kind === 'accessory' ? selection.key : null} onClick={onAccClick} />}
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
                  if (!clickAllowed()) return;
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
