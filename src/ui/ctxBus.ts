/** Clic derecho (sin arrastrar) sobre el 3D: abre el menú de atajos. */
export interface CtxRequest {
  x: number;
  y: number;
  /** pieza bajo el mouse (perfil o tabla), o null si fue en el vacío */
  key: string | null;
}
type Fn = (r: CtxRequest) => void;
const subs = new Set<Fn>();
export const onContextMenu = (fn: Fn) => {
  subs.add(fn);
  return () => void subs.delete(fn);
};
export const openContextMenu = (r: CtxRequest) => subs.forEach((f) => f(r));
