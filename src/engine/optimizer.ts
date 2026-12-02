import type { RemnantPiece } from '../domain/types';

// ============================================================================
// Optimización de cortes 1D (cutting stock). Heurística First-Fit Decreasing
// con barras de varias longitudes y reutilización de sobrantes de inventario,
// seguida de reducción de cada barra a la menor longitud comercial que
// contenga sus piezas. Se evalúan también todas las variantes de una sola
// longitud comercial y se elige la de menor costo (o menor desperdicio si no
// hay precios). No garantiza el óptimo matemático.
// ============================================================================

export interface OptPiece {
  mark: string;
  length: number;
  memberId: string;
}

export interface OptBar {
  stockLength: number;
  source: 'nueva' | 'sobrante';
  remnantId?: string;
  pieces: OptPiece[];
  used: number; // incluye kerf y despunte
  waste: number;
  reusable: boolean;
  cost: number | null;
}

export interface OptPlan {
  strategy: string;
  bars: OptBar[];
  unplaced: OptPiece[];
  boughtLength: number;
  pieceLength: number;
  waste: number;
  reusableWaste: number;
  cost: number | null;
}

export interface OptSettings {
  stockLengths: number[];
  kerf: number;
  endTrim: number;
  minReusable: number;
  minPieceLength?: number | null;
}

type PriceFn = (stockLength: number) => number | null;

function consumed(pieces: OptPiece[], s: OptSettings): number {
  return s.endTrim + pieces.reduce((acc, p) => acc + p.length + s.kerf, 0);
}

function finalize(bars: OptBar[], unplaced: OptPiece[], s: OptSettings, price: PriceFn, strategy: string): OptPlan {
  let cost: number | null = 0;
  for (const b of bars) {
    b.used = consumed(b.pieces, s);
    b.waste = Math.max(0, b.stockLength - b.used);
    b.reusable = b.waste >= s.minReusable;
    b.cost = b.source === 'sobrante' ? 0 : price(b.stockLength);
    if (b.cost === null) cost = null;
    else if (cost !== null) cost += b.cost;
  }
  const newBars = bars.filter((b) => b.source === 'nueva');
  return {
    strategy,
    bars,
    unplaced,
    boughtLength: newBars.reduce((a, b) => a + b.stockLength, 0),
    pieceLength: bars.reduce((a, b) => a + b.pieces.reduce((x, p) => x + p.length, 0), 0),
    waste: bars.reduce((a, b) => a + b.waste, 0),
    reusableWaste: bars.filter((b) => b.reusable).reduce((a, b) => a + b.waste, 0),
    cost,
  };
}

function ffd(pieces: OptPiece[], stock: number[], s: OptSettings, remnants: RemnantPiece[]): { bars: OptBar[]; unplaced: OptPiece[] } {
  const sorted = [...pieces].sort((a, b) => b.length - a.length);
  const bars: OptBar[] = remnants
    .slice()
    .sort((a, b) => a.length - b.length)
    .map((r) => ({ stockLength: r.length, source: 'sobrante' as const, remnantId: r.id, pieces: [], used: 0, waste: 0, reusable: false, cost: 0 }));
  const unplaced: OptPiece[] = [];
  const maxStock = Math.max(...stock);
  for (const pc of sorted) {
    // best-fit en barras existentes (sobrantes primero por estar al inicio)
    let best: OptBar | null = null;
    let bestRest = Infinity;
    for (const b of bars) {
      const rest = b.stockLength - consumed([...b.pieces, pc], s);
      if (rest >= -1e-6 && rest < bestRest) {
        best = b;
        bestRest = rest;
      }
    }
    if (best) {
      best.pieces.push(pc);
      continue;
    }
    if (consumed([pc], s) > maxStock + 1e-6) {
      unplaced.push(pc);
      continue;
    }
    bars.push({ stockLength: maxStock, source: 'nueva', pieces: [pc], used: 0, waste: 0, reusable: false, cost: null });
  }
  // reducir cada barra nueva a la menor longitud comercial suficiente
  const asc = [...stock].sort((a, b) => a - b);
  for (const b of bars) {
    if (b.source !== 'nueva') continue;
    const need = consumed(b.pieces, s);
    const fit = asc.find((L) => L >= need - 1e-6);
    if (fit) b.stockLength = fit;
  }
  return { bars: bars.filter((b) => b.pieces.length > 0), unplaced };
}

/** Abre cada barra nueva eligiendo la longitud comercial con mayor
 *  aprovechamiento al llenarla de forma voraz con las piezas restantes. */
function bestUtilization(pieces: OptPiece[], stock: number[], s: OptSettings, remnants: RemnantPiece[]): { bars: OptBar[]; unplaced: OptPiece[] } {
  let rest = [...pieces].sort((a, b) => b.length - a.length);
  const bars: OptBar[] = [];
  const unplaced: OptPiece[] = [];
  const fill = (L: number, pool: OptPiece[]) => {
    const taken: OptPiece[] = [];
    let used = s.endTrim;
    for (const pc of pool) {
      if (used + pc.length + s.kerf <= L + 1e-6) {
        taken.push(pc);
        used += pc.length + s.kerf;
      }
    }
    return { taken, used };
  };
  // sobrantes primero
  for (const r of [...remnants].sort((a, b) => a.length - b.length)) {
    const { taken } = fill(r.length, rest);
    if (!taken.length) continue;
    bars.push({ stockLength: r.length, source: 'sobrante', remnantId: r.id, pieces: taken, used: 0, waste: 0, reusable: false, cost: 0 });
    rest = rest.filter((p) => !taken.includes(p));
  }
  while (rest.length) {
    let best: { L: number; taken: OptPiece[]; ratio: number } | null = null;
    for (const L of stock) {
      const { taken, used } = fill(L, rest);
      if (!taken.length) continue;
      const ratio = (used - s.endTrim) / L;
      if (!best || ratio > best.ratio + 1e-9 || (Math.abs(ratio - best.ratio) < 1e-9 && L > best.L)) best = { L, taken, ratio };
    }
    if (!best) {
      unplaced.push(...rest);
      break;
    }
    bars.push({ stockLength: best.L, source: 'nueva', pieces: best.taken, used: 0, waste: 0, reusable: false, cost: null });
    const t = best.taken;
    rest = rest.filter((p) => !t.includes(p));
  }
  return { bars, unplaced };
}

export function optimizeCuts(pieces: OptPiece[], s: OptSettings, price: PriceFn, remnants: RemnantPiece[] = []): { best: OptPlan; alternatives: OptPlan[] } {
  const stock = [...new Set(s.stockLengths.filter((x) => x > 0))].sort((a, b) => a - b);
  if (!stock.length) {
    const empty = finalize([], pieces, s, price, 'sin longitudes comerciales');
    return { best: empty, alternatives: [] };
  }
  const plans: OptPlan[] = [];
  const mixed = ffd(pieces, stock, s, remnants);
  plans.push(finalize(mixed.bars, mixed.unplaced, s, price, remnants.length ? 'Mixta FFD + sobrantes' : 'Mixta FFD (longitudes combinadas)'));
  const bu = bestUtilization(pieces, stock, s, remnants);
  plans.push(finalize(bu.bars, bu.unplaced, s, price, 'Mixta, máximo aprovechamiento por barra'));
  for (const L of stock) {
    const r = ffd(pieces, [L], s, remnants);
    plans.push(finalize(r.bars, r.unplaced, s, price, `Sólo barras de ${L} mm${remnants.length ? ' + sobrantes' : ''}`));
  }
  const score = (p: OptPlan) => [p.unplaced.length, p.cost ?? p.boughtLength, p.boughtLength, p.bars.length];
  const valid = plans.slice().sort((a, b) => {
    const sa = score(a);
    const sb = score(b);
    for (let i = 0; i < sa.length; i++) if (sa[i] !== sb[i]) return sa[i] - sb[i];
    return 0;
  });
  return { best: valid[0], alternatives: plans };
}
