import type { Assembly, Catalog, Project } from "../domain/types";
import { memberBox } from "../domain/geometry";

// Presupuestos separados dentro de un mismo archivo: varias mesas (u otros muebles) en el
// mismo modelo, cada una con su presupuesto. Cada presupuesto es una lista de piezas; se
// calcula armando un proyecto sólo con esas piezas (mismas reglas, herrajes y precios).

/** clave "de pieza": sin la parte de una tabla dividida y, en cajones, el cajón entero */
export function pieceOf(k: string): string {
  const b = k.split("~")[0];
  const dr = /^(cajon-[^-]+)-/.exec(b);
  return dr ? dr[1] : b;
}

/** proyecto con sólo esas piezas (para calcular su presupuesto) */
export function subProject(p: Project, keys: string[], asm: Assembly): Project {
  const ks = new Set(keys.map(pieceOf));
  const isExtra = (k: string) =>
    k.startsWith("extra-") ||
    k.startsWith("tabla-extra-") ||
    k.startsWith("cajon-");
  const baseMembers = asm.members
    .filter((m) => !isExtra(m.key))
    .map((m) => m.key);
  const basePanels = [
    ...new Set(
      asm.panels.map((pn) => pieceOf(pn.key)).filter((k) => !isExtra(k)),
    ),
  ];
  const anyBase = [...ks].some((k) => !isExtra(k));
  const out: Project = {
    ...p,
    extraMembers: (p.extraMembers ?? []).filter((e) => ks.has(`extra-${e.id}`)),
    extraPanels: (p.extraPanels ?? []).filter((e) =>
      ks.has(`tabla-extra-${e.id}`),
    ),
    drawers: (p.drawers ?? []).filter((d) => ks.has(`cajon-${d.id}`)),
    freeScrews: (p.freeScrews ?? []).filter((f) => ks.has(pieceOf(f.a))),
  };
  if (!p.frozen) {
    if (!anyBase) out.frozen = true;
    else {
      out.removed = [
        ...new Set([...p.removed, ...baseMembers.filter((k) => !ks.has(k))]),
      ];
      if (
        basePanels.length &&
        !basePanels.some((k) => ks.has(k)) &&
        "topEnabled" in p.params
      )
        out.params = { ...p.params, topEnabled: false };
    }
  }
  return out;
}

type Box = { min: number[]; max: number[] };

/** caja de cada pieza (perfiles, tablas, cajones), por clave de pieza */
export function pieceBoxes(asm: Assembly, cat: Catalog): Map<string, Box> {
  const boxes = new Map<string, Box>();
  const grow = (k: string, lo: number[], hi: number[]) => {
    const b = boxes.get(k);
    if (!b) return boxes.set(k, { min: [...lo], max: [...hi] });
    for (let i = 0; i < 3; i++) {
      b.min[i] = Math.min(b.min[i], lo[i]);
      b.max[i] = Math.max(b.max[i], hi[i]);
    }
  };
  for (const m of asm.members) {
    const p = cat.profiles.find((x) => x.id === m.profileId);
    if (!p) continue;
    const b = memberBox(m, p);
    grow(m.key, b.min, b.max);
  }
  for (const pn of asm.panels)
    grow(
      pieceOf(pn.key),
      pn.min,
      [0, 1, 2].map((i) => pn.min[i] + pn.size[i]),
    );
  return boxes;
}

/** centro y radio de un conjunto de piezas (para encuadrar la cámara) */
export function piecesBounds(
  asm: Assembly,
  cat: Catalog,
  keys: string[],
): { center: [number, number, number]; radius: number } | null {
  const boxes = pieceBoxes(asm, cat);
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const k of new Set(keys.map(pieceOf))) {
    const b = boxes.get(k);
    if (!b) continue;
    for (let i = 0; i < 3; i++) {
      lo[i] = Math.min(lo[i], b.min[i]);
      hi[i] = Math.max(hi[i], b.max[i]);
    }
  }
  if (!isFinite(lo[0])) return null;
  const center = [0, 1, 2].map((i) => (lo[i] + hi[i]) / 2) as [
    number,
    number,
    number,
  ];
  return {
    center,
    radius: Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2,
  };
}

/** muebles separados: grupos de piezas que se tocan (uniones, apoyos), ordenados de izquierda a derecha */
export function detectFurniture(asm: Assembly, cat: Catalog): string[][] {
  const boxes = pieceBoxes(asm, cat);
  const keys = [...boxes.keys()];
  const parent = new Map(keys.map((k) => [k, k]));
  const find = (k: string): string => {
    let r = k;
    while (parent.get(r) !== r) r = parent.get(r)!;
    parent.set(k, r);
    return r;
  };
  const join = (a: string, b: string) => {
    if (!parent.has(a) || !parent.has(b)) return;
    parent.set(find(a), find(b));
  };
  for (const j of asm.joints) join(j.a, j.b);
  // se tocan (con 2 mm de tolerancia): tablas sobre perfiles, vidrio sobre tabla, piezas sueltas en contacto
  const tol = 2;
  for (let i = 0; i < keys.length; i++)
    for (let k = i + 1; k < keys.length; k++) {
      const A = boxes.get(keys[i])!;
      const B = boxes.get(keys[k])!;
      if (
        [0, 1, 2].every(
          (d) => A.min[d] <= B.max[d] + tol && B.min[d] <= A.max[d] + tol,
        )
      )
        join(keys[i], keys[k]);
    }
  const comps = new Map<string, string[]>();
  for (const k of keys) comps.set(find(k), [...(comps.get(find(k)) ?? []), k]);
  const cx = (g: string[]) => Math.min(...g.map((k) => boxes.get(k)!.min[0]));
  return [...comps.values()].sort(
    (a, b) =>
      cx(a) - cx(b) ||
      Math.min(...a.map((k) => boxes.get(k)!.min[1])) -
        Math.min(...b.map((k) => boxes.get(k)!.min[1])),
  );
}
