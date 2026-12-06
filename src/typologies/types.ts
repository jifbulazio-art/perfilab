import type { Catalog, Joint, JointSpec, LoadSettings, Member, Panel, Warning } from '../domain/types';

export interface ParamOption {
  value: string | number;
  label: string;
  disabled?: boolean;
}

export interface ParamField {
  path: string;
  label: string;
  type: 'number' | 'bool' | 'select' | 'profile' | 'surface' | 'color';
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  options?: ParamOption[];
  help?: string;
  visible?: (p: Record<string, unknown>) => boolean;
  /** función pendiente de implementación: se muestra deshabilitada */
  pending?: string;
}

export interface ParamGroup {
  id: string;
  title: string;
  fields: ParamField[];
}

/** Lo que devuelve un generador de tipología: geometría cruda, sin IDs ni herrajes. */
export interface GeneratedStructure {
  members: Omit<Member, 'id' | 'machining'>[];
  joints: Omit<Joint, 'id'>[];
  panels: Panel[];
  warnings: Warning[];
  notes: string[];
  /** valores globales de terminación que usa el motor (tapas, cubreranuras, fijaciones) */
  finishing: {
    endCaps: boolean;
    slotCovers: boolean;
    tabletopFixings: boolean;
    levelers: boolean;
    /** color de tapas terminales y tapones-pie */
    capColor: string;
    levelerHeight: number;
    finish: string;
    /** tabla de vidrio/acrílico: apoyos de goma o burlete */
    glass?: { mount: 'apoyada' | 'calada'; support: 'acceso' | 'ranura' | 'adhesivo'; mid: boolean; gap: number; gasket: boolean };
  };
}

export interface Typology {
  id: string;
  name: string;
  category: string;
  status: 'disponible' | 'pendiente';
  description: string;
  defaults: () => Record<string, unknown>;
  defaultLoads?: () => Partial<LoadSettings>;
  schema: ParamGroup[];
  /** interruptores que generan piezas: ruta del parámetro → prefijos de clave de esas piezas */
  toggleMembers?: Record<string, string[]>;
  /** arranca vacía (piezas sueltas desde cero); usa la terminación y el piso de la tipología base */
  blank?: boolean;
  generate?: (params: Record<string, unknown>, catalog: Catalog, ctx?: GenerateContext) => GeneratedStructure;
}

export type { JointSpec };

/** Información del proyecto que afecta la generación (piezas borradas, perfiles agregados). */
export interface GenerateContext {
  removed?: Set<string>;
  /** posiciones X de perfiles agregados que dividen la tabla calada (entre largueros superiores) */
  dividers?: (number | { x: number; w: number })[];
}

export function getPath(obj: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), obj);
}

export function setPath(obj: Record<string, unknown>, path: string, value: unknown): Record<string, unknown> {
  const keys = path.split('.');
  const clone: Record<string, unknown> = { ...obj };
  let cur = clone;
  for (let i = 0; i < keys.length - 1; i++) {
    const k = keys[i];
    const next = cur[k];
    cur[k] = next && typeof next === 'object' ? { ...(next as Record<string, unknown>) } : {};
    cur = cur[k] as Record<string, unknown>;
  }
  cur[keys[keys.length - 1]] = value;
  return clone;
}
