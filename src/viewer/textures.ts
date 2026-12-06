import * as THREE from 'three';
import type { PanelLook } from '../domain/types';

// ============================================================================
// Texturas procedurales (canvas): aluminio cepillado, vetas de madera, capas
// de multilaminado, MDF, aglomerado y melamina. No se descargan imágenes.
// Escala: la textura representa TILE mm; las caras ajustan su repeat según
// sus medidas reales para que la veta tenga tamaño realista.
// ============================================================================

const cache = new Map<string, THREE.CanvasTexture>();

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/** Ruido de valor 1D suave (para variar vetas). */
function noise1(r: () => number, n = 64) {
  const pts = Array.from({ length: n + 1 }, r);
  pts[n] = pts[0];
  return (x: number) => {
    const t = ((x % 1) + 1) % 1 * n;
    const i = Math.floor(t);
    const f = t - i;
    const u = f * f * (3 - 2 * f);
    return pts[i] * (1 - u) + pts[i + 1] * u;
  };
}

const hex = (c: string) => new THREE.Color(c);
const mix = (a: THREE.Color, b: THREE.Color, t: number) => a.clone().lerp(b, t);
const css = (c: THREE.Color) => `#${c.getHexString()}`;

function make(key: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const hit = cache.get(key);
  if (hit) return hit;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d')!;
  draw(ctx);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  cache.set(key, tex);
  return tex;
}

/** Madera: la veta corre a lo largo de U (horizontal en la textura). Representa 1000 × 250 mm. */
export function woodTexture(color: string, seed = 1): THREE.CanvasTexture {
  return make(`wood|${color}|${seed}`, 1024, 256, (ctx) => {
    const base = hex(color);
    const dark = mix(base, new THREE.Color('#2a1606'), 0.45);
    const light = mix(base, new THREE.Color('#fff'), 0.18);
    const r = rng(seed * 97 + color.length);
    ctx.fillStyle = css(base);
    ctx.fillRect(0, 0, 1024, 256);
    const wobble = noise1(r, 32);
    const wobble2 = noise1(r, 16);
    // anillos/vetas: líneas finas onduladas a lo largo
    // bandas anchas de tono (madera temprana / tardía)
    for (let k = 0; k < 14; k++) {
      ctx.globalAlpha = 0.08 + r() * 0.12;
      ctx.fillStyle = css(r() > 0.5 ? dark : light);
      ctx.fillRect(0, r() * 256, 1024, 6 + r() * 26);
    }
    for (let k = 0; k < 90; k++) {
      const y0 = r() * 256;
      const amp = 4 + r() * 14;
      const a = 0.12 + r() * 0.35;
      ctx.strokeStyle = css(r() > 0.35 ? dark : light);
      ctx.globalAlpha = a;
      ctx.lineWidth = 0.6 + r() * 2.2;
      ctx.beginPath();
      for (let x = 0; x <= 1024; x += 8) {
        const y = y0 + (wobble(x / 1024 + k * 0.13) - 0.5) * amp + (wobble2(x / 512 + k * 0.07) - 0.5) * amp * 0.6;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // poros
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = css(dark);
    for (let k = 0; k < 2600; k++) ctx.fillRect(r() * 1024, r() * 256, 2 + r() * 6, 0.8);
    ctx.globalAlpha = 1;
  });
}

/** Capas de multilaminado: franjas a lo largo de U; `plies` franjas en V (0..1 = espesor). */
export function plyEdgeTexture(plies: number, faceColor: string, coreColor: string): THREE.CanvasTexture {
  return make(`ply|${plies}|${faceColor}|${coreColor}`, 512, 256, (ctx) => {
    const r = rng(plies * 31);
    const a = hex(coreColor);
    const b = mix(a, new THREE.Color('#000'), 0.22);
    const h = 256 / plies;
    for (let i = 0; i < plies; i++) {
      const c = i % 2 ? a : b;
      ctx.fillStyle = css(mix(c, new THREE.Color(r() > 0.5 ? '#fff' : '#000'), r() * 0.08));
      ctx.fillRect(0, i * h, 512, Math.ceil(h));
      ctx.fillStyle = 'rgba(40,20,5,0.55)';
      ctx.fillRect(0, i * h, 512, Math.max(1, h * 0.08)); // línea de cola
    }
    // film de las caras (fenólico) en el borde superior e inferior
    ctx.fillStyle = faceColor;
    ctx.fillRect(0, 0, 512, Math.max(2, h * 0.18));
    ctx.fillRect(0, 256 - Math.max(2, h * 0.18), 512, Math.max(2, h * 0.18));
  });
}

/** Partículas (MDF fino / aglomerado grueso). */
export function particleTexture(color: string, coarse: boolean): THREE.CanvasTexture {
  return make(`part|${color}|${coarse}`, 256, 256, (ctx) => {
    const base = hex(color);
    ctx.fillStyle = css(base);
    ctx.fillRect(0, 0, 256, 256);
    const r = rng(coarse ? 7 : 3);
    for (let k = 0; k < (coarse ? 3500 : 6000); k++) {
      ctx.fillStyle = css(mix(base, new THREE.Color(r() > 0.5 ? '#fff' : '#000'), 0.08 + r() * (coarse ? 0.3 : 0.12)));
      const s = coarse ? 1 + r() * 4 : 1 + r() * 1.5;
      ctx.fillRect(r() * 256, r() * 256, s, s * (coarse ? 0.6 + r() : 1));
    }
  });
}

/** Aluminio: variación de tono muy suave a lo largo (sin rayas marcadas). */
export function brushedTexture(color: string, strength: number): THREE.CanvasTexture {
  return make(`brushed2|${color}|${strength}`, 256, 1024, (ctx) => {
    const base = hex(color);
    ctx.fillStyle = css(base);
    ctx.fillRect(0, 0, 256, 1024);
    const r = rng(11);
    // manchas largas y difusas, contraste ~1-2 %
    for (let k = 0; k < 60; k++) {
      const x = r() * 256;
      const w = 10 + r() * 50;
      const g = ctx.createLinearGradient(x - w, 0, x + w, 0);
      const a = (0.008 + r() * 0.012) * strength;
      const tone = r() > 0.5 ? '255,255,255' : '0,0,0';
      g.addColorStop(0, `rgba(${tone},0)`);
      g.addColorStop(0.5, `rgba(${tone},${a})`);
      g.addColorStop(1, `rgba(${tone},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x - w, 0, 2 * w, 1024);
    }
  });
}

// ---------------------------------------------------------------- fotos reales
// Texturas fotográficas CC0 (Poly Haven / ambientCG) en public/texturas,
// graduadas a madera terminada. size = lado real que representa la foto (mm).
/**
 * env: reflejo del entorno; tint: multiplica el color (la escena aclara mucho;
 * sin esto las maderas muy oscuras se ven grises).
 */
export const WOOD_PHOTOS: Record<string, { file: string; size: number; env?: number; tint?: string; bump?: number }> = {
  roble: { file: 'roble', size: 1830 },
  nogal: { file: 'nogal', size: 1000 },
  'roble-negro': { file: 'roble-negro', size: 1000, env: 0.3, tint: '#c4c4c4', bump: 5 },
  'fresno-negro': { file: 'fresno-negro', size: 1000, env: 0.3, tint: '#c4c4c4', bump: 5 },
  fresno: { file: 'fresno', size: 1000 },
  pino: { file: 'pino', size: 740 },
  paraiso: { file: 'paraiso', size: 1000 },
  cerejeira: { file: 'cerejeira', size: 1000 },
  guatambu: { file: 'guatambu', size: 1000 },
  eucalipto: { file: 'eucalipto', size: 1000 },
  wengue: { file: 'wengue', size: 1000, env: 0.4, tint: '#a8a8a8', bump: 4 },
  multilaminado: { file: 'multilaminado', size: 500 },
};
const PLY_EDGE = { file: 'canto-multilaminado', pliesInImage: 40, widthMm: 60 };

const photoCache = new Map<string, { tex: THREE.Texture; clones: THREE.Texture[]; loaded: boolean }>();
const loader = new THREE.TextureLoader();

function photo(file: string): THREE.Texture {
  let e = photoCache.get(file);
  if (!e) {
    const entry = { tex: null as unknown as THREE.Texture, clones: [] as THREE.Texture[], loaded: false };
    entry.tex = loader.load(`${import.meta.env.BASE_URL}texturas/${file}.jpg`, () => {
      entry.loaded = true;
      for (const c of entry.clones) c.needsUpdate = true;
    });
    entry.tex.wrapS = entry.tex.wrapT = THREE.RepeatWrapping;
    entry.tex.colorSpace = THREE.SRGBColorSpace;
    entry.tex.anisotropy = 8;
    photoCache.set(file, entry);
    e = entry;
  }
  const c = e.tex.clone();
  c.wrapS = c.wrapT = THREE.RepeatWrapping;
  c.colorSpace = THREE.SRGBColorSpace;
  c.anisotropy = 8;
  if (e.loaded) c.needsUpdate = true;
  e.clones.push(c);
  return c;
}

/** Veta fotográfica de una especie, en UV de mm. vScale: para cantos con V normalizada al espesor. */
function woodPhoto(species: string | null | undefined, seed: number, vScaleMm?: number): (THREE.Texture & { env?: number; tint?: string; bump?: number }) | null {
  const p = species ? WOOD_PHOTOS[species] : undefined;
  if (!p) return null;
  const t = photo(p.file) as THREE.Texture & { env?: number; tint?: string; bump?: number };
  t.env = p.env;
  t.bump = p.bump;
  t.tint = p.tint;
  t.repeat.set(1 / p.size, vScaleMm ? vScaleMm / p.size : 1 / p.size);
  t.offset.set((seed * 0.173) % 1, (seed * 0.311) % 1);
  return t;
}

const WOOD_TILE_U = 1000;const WOOD_TILE_V = 250;

/** Las UV de la geometría de la tabla están en mm: U = a lo largo de la veta,
 *  V = a través (en caras) o normalizada 0..1 al espesor (en cantos). */
function tiled(tex: THREE.CanvasTexture, tileU: number, tileV: number, seed: number): THREE.Texture {
  const t = tex.clone();
  t.needsUpdate = true;
  t.repeat.set(1 / tileU, 1 / tileV);
  t.offset.set((seed * 0.137) % 1, (seed * 0.071) % 1);
  return t;
}

/** Material de una cara de la tabla según su apariencia. */
export function panelFaceMaterial(look: PanelLook, kind: 'face' | 'edge', thickness: number, textured: boolean, seed: number): THREE.MeshStandardMaterial {
  if (look.core === 'vidrio' || look.core === 'acrilico') {
    const glass = look.core === 'vidrio';
    // tipo de vidrio (en la especie de la superficie): incoloro por defecto
    const G: Record<string, { face: string; op: number; rough: number; edge: string; edgeOp: number }> = {
      incoloro: { face: '#e4f2ee', op: 0.07, rough: 0.03, edge: '#7fc4b2', edgeOp: 0.8 },
      extraclaro: { face: '#f4f8f8', op: 0.05, rough: 0.03, edge: '#d2ebe6', edgeOp: 0.55 },
      fume: { face: '#2f3438', op: 0.5, rough: 0.03, edge: '#3e4549', edgeOp: 0.85 },
      bronce: { face: '#5e4129', op: 0.45, rough: 0.03, edge: '#6b4d32', edgeOp: 0.85 },
      esmerilado: { face: '#eef4f3', op: 0.6, rough: 0.55, edge: '#a9d6cb', edgeOp: 0.85 },
      pintado: { face: '#0e0f10', op: 1, rough: 0.05, edge: '#2f4a43', edgeOp: 1 },
      // espejo: la cara reflejante la dibuja el Reflector del visor; esta es la pintura gris del dorso
      espejo: { face: '#5b5f62', op: 1, rough: 0.7, edge: '#6fae9f', edgeOp: 1 },
      'espejo-bronce': { face: '#5b5f62', op: 1, rough: 0.7, edge: '#7a8f7f', edgeOp: 1 },
      'espejo-fume': { face: '#5b5f62', op: 1, rough: 0.7, edge: '#5d7a72', edgeOp: 1 },
      acrilico: { face: '#f4fafc', op: 0.08, rough: 0.04, edge: '#e6f2f6', edgeOp: 0.45 },
    };
    const g = G[glass ? look.coreSpecies ?? 'incoloro' : 'acrilico'] ?? G.incoloro;
    const opaque = g.op >= 1;
    // cara: casi invisible con reflejo (o teñida / esmerilada / pintada); canto con el verde típico del vidrio
    if (kind === 'face' && glass && String(look.coreSpecies).startsWith('espejo')) return new THREE.MeshStandardMaterial({ color: g.face, metalness: 0, roughness: g.rough });
    if (kind === 'face') return new THREE.MeshPhysicalMaterial({ color: g.face, roughness: g.rough, metalness: 0, transparent: !opaque, opacity: g.op, depthWrite: opaque, clearcoat: g.rough < 0.2 ? 1 : 0, clearcoatRoughness: 0.03, side: THREE.DoubleSide, envMapIntensity: opaque ? 0.6 : 1 });
    return new THREE.MeshPhysicalMaterial({ color: g.edge, roughness: 0.1, metalness: 0, transparent: g.edgeOp < 1, opacity: g.edgeOp, depthWrite: g.edgeOp >= 1 });
  }
  // laca / barniz: menos rugosa y con una capa transparente (más reflejo cuanto más brillante)
  const woodMat = (o: THREE.MeshStandardMaterialParameters, darkWood = false) => {
    const c = look.coat;
    // maderas muy oscuras: menos brillo especular (si no, la luz las agrisa)
    const dark = darkWood ? { specularIntensity: 0.25 } : null;
    // relieve de la veta: la misma foto como mapa de relieve (los poros, más oscuros, quedan hundidos)
    if (o.map && (o.map as THREE.Texture & { bump?: number }).bump !== 0 && !o.bumpMap) Object.assign(o, { bumpMap: o.map, bumpScale: (o.map as THREE.Texture & { bump?: number }).bump ?? 1 });
    if (!c && !dark) return new THREE.MeshStandardMaterial(o);
    if (!c) return new THREE.MeshPhysicalMaterial({ ...o, ...dark });
    // reflejos moderados: la escena tiene un entorno muy luminoso y con más se "lava" el color
    const k = c === 'mate' ? { roughness: 0.6, clearcoat: 0.08, clearcoatRoughness: 0.7 } : c === 'satinado' ? { roughness: 0.55, clearcoat: 0.18, clearcoatRoughness: 0.45 } : { roughness: 0.4, clearcoat: 0.55, clearcoatRoughness: 0.12 };
    return new THREE.MeshPhysicalMaterial({ ...o, ...k, ...(dark ?? {}) });
  };
  if (!textured) {
    const c = kind === 'face' ? look.face.color : look.edge.type === 'visible' ? (look.face.type === 'fenolico' ? '#8a5a3a' : look.coreColor) : look.edge.color;
    return new THREE.MeshStandardMaterial({ color: c, roughness: 0.75, metalness: 0 });
  }
  if (kind === 'face') {
    const f = look.face;
    if (f.type === 'melamina') return new THREE.MeshStandardMaterial({ color: f.color, roughness: 0.42, metalness: 0 });
    if (f.type === 'fenolico') return new THREE.MeshStandardMaterial({ color: '#4e3120', roughness: 0.38, metalness: 0 });
    if (look.core === 'mdf' && f.type === 'natural') return new THREE.MeshStandardMaterial({ map: tiled(particleTexture(look.coreColor, false), 300, 300, seed), roughness: 0.85 });
    if (look.core === 'aglomerado' && f.type === 'natural') return new THREE.MeshStandardMaterial({ map: tiled(particleTexture(look.coreColor, true), 300, 300, seed), roughness: 0.85 });
    const sp = f.type === 'chapa' ? f.species : look.core === 'multilaminado' ? 'multilaminado' : f.species ?? look.coreSpecies;
    const ph = woodPhoto(sp, seed);
    if (ph) return woodMat({ map: ph, roughness: ph.env ? 0.8 : 0.55, metalness: 0, envMapIntensity: ph.env ?? 1, ...(ph.tint ? { color: ph.tint } : {}) }, !!ph.tint);
    return woodMat({ map: tiled(woodTexture(f.color, (f.species?.length ?? 3) + 1), WOOD_TILE_U, WOOD_TILE_V, seed), roughness: 0.6 });
  }
  const e = look.edge;
  if (e.type === 'tapacanto-melamina') return new THREE.MeshStandardMaterial({ color: e.color, roughness: 0.45 });
  if (e.type === 'tapacanto-madera') {
    const ph = woodPhoto(e.species, seed + 3, thickness);
    if (ph) return woodMat({ map: ph, roughness: ph.env ? 0.8 : 0.55, envMapIntensity: ph.env ?? 1, ...(ph.tint ? { color: ph.tint } : {}) }, !!ph.tint);
    const t = tiled(woodTexture(e.color, (e.species?.length ?? 5) + 7), WOOD_TILE_U, 1, seed);
    t.repeat.set(1 / WOOD_TILE_U, thickness / WOOD_TILE_V);
    return woodMat({ map: t, roughness: 0.6 });
  }
  if (look.core === 'multilaminado') {
    const pt = photo(PLY_EDGE.file);
    const nPlies = thickness / (look.plyThickness || 1.5);
    pt.repeat.set(1 / PLY_EDGE.widthMm, nPlies / PLY_EDGE.pliesInImage);
    pt.offset.set((seed * 0.29) % 1, 0);
    // fenólico: cantos un poco más oscuros (cola fenólica)
    return woodMat({ map: pt, color: look.face.type === 'fenolico' ? '#d9b48f' : '#ffffff', roughness: 0.8 });
  }
  if (look.core === 'macizo') {
    const ph = woodPhoto(look.coreSpecies, seed + 5, thickness);
    if (ph) return woodMat({ map: ph, roughness: ph.env ? 0.8 : 0.65, envMapIntensity: ph.env ?? 1, ...(ph.tint ? { color: ph.tint } : {}) }, !!ph.tint);
    const t = tiled(woodTexture(look.face.color, 9), WOOD_TILE_U, 1, seed);
    t.repeat.set(1 / WOOD_TILE_U, thickness / WOOD_TILE_V);
    return woodMat({ map: t, roughness: 0.7 });
  }
  const t = tiled(particleTexture(look.coreColor, look.core === 'aglomerado'), 200, 1, seed);
  t.repeat.set(1 / 200, thickness / 200);
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 });
}

/**
 * Caja con UV en mm y grupos de material: 0 = caras (arriba/abajo), 1 = cantos.
 * La veta corre a lo largo del lado más largo de la cara superior.
 */
export function boardGeometry(sx: number, sy: number, sz: number, grainX?: boolean): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(sx, sy, sz);
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const uv = g.getAttribute('uv');
  const alongX = grainX ?? sx >= sy;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + sx / 2;
    const y = pos.getY(i) + sy / 2;
    const z = pos.getZ(i) + sz / 2;
    const nz = Math.abs(nor.getZ(i));
    const nx = Math.abs(nor.getX(i));
    if (nz > 0.5) uv.setXY(i, alongX ? x : y, alongX ? y : x);
    else if (nx > 0.5) uv.setXY(i, y, z / sz); // canto izquierdo/derecho: largo = Y
    else uv.setXY(i, x, z / sz); // canto frontal/trasero: largo = X
  }
  uv.needsUpdate = true;
  // grupos de BoxGeometry: +x,-x,+y,-y,+z,-z → material 1,1,1,1,0,0
  g.groups.forEach((gr, k) => (gr.materialIndex = k >= 4 ? 0 : 1));
  return g;
}

/** Tabla con aristas redondeadas (radio r) y las mismas UV / grupos que boardGeometry. */
export function roundedBoardGeometry(sx: number, sy: number, sz: number, r: number, grainX?: boolean): THREE.BufferGeometry {
  r = Math.max(0, Math.min(r, sz / 2 - 0.05, sx / 2 - 0.05, sy / 2 - 0.05));
  if (r < 0.1) return boardGeometry(sx, sy, sz, grainX);
  const sh = new THREE.Shape();
  const x = -sx / 2 + r;
  const y = -sy / 2 + r;
  const w = sx - 2 * r;
  const h = sy - 2 * r;
  const rc = 0.01;
  sh.moveTo(x + rc, y);
  sh.lineTo(x + w - rc, y);
  sh.lineTo(x + w, y + rc);
  sh.lineTo(x + w, y + h - rc);
  sh.lineTo(x + w - rc, y + h);
  sh.lineTo(x + rc, y + h);
  sh.lineTo(x, y + h - rc);
  sh.lineTo(x, y + rc);
  sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: sz - 2 * r, bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelSegments: 4, curveSegments: 4 });
  g.translate(0, 0, -(sz - 2 * r) / 2);
  g.computeVertexNormals();
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const uv = g.getAttribute('uv');
  const alongX = grainX ?? sx >= sy;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i) + sx / 2;
    const py = pos.getY(i) + sy / 2;
    const pz = pos.getZ(i) + sz / 2;
    const nz = Math.abs(nor.getZ(i));
    const nx = Math.abs(nor.getX(i));
    if (nz > 0.7) uv.setXY(i, alongX ? px : py, alongX ? py : px);
    else if (nx > Math.abs(nor.getY(i))) uv.setXY(i, py, pz / sz);
    else uv.setXY(i, px, pz / sz);
  }
  uv.needsUpdate = true;
  // ExtrudeGeometry: grupo 0 = caras superior/inferior, 1 = laterales y redondeos
  return g;
}
