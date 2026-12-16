import type { Typology } from './types';
import { RECT_TYPOLOGIES } from './rectFrame';

const pending = (id: string, name: string, description: string): Typology => ({
  id,
  name,
  category: 'Pendiente',
  status: 'pendiente',
  description,
  defaults: () => ({}),
  schema: [],
});

/** Registro de tipologías. Para agregar una tipología nueva basta con
 *  implementar `generate()` y su esquema de parámetros y registrarla aquí. */
export const TYPOLOGIES: Typology[] = [
  ...RECT_TYPOLOGIES,
  pending('estanteria', 'Estantería / biblioteca', 'Generador de módulos con estantes: pendiente.'),
  pending('lampara', 'Lámpara', 'Estructuras livianas 2020/2040 con canal de iluminación: pendiente.'),
  {
    ...RECT_TYPOLOGIES[0],
    id: 'personalizada',
    name: 'Estructura personalizada (en blanco)',
    category: 'Libre',
    description: 'Arrancás con la escena vacía y armás la estructura pieza por pieza: perfiles apoyados en el piso (parados o acostados) y caños desde cualquier cara, del largo que quieras.',
    blank: true,
  },
];

export function getTypology(id: string): Typology {
  return TYPOLOGIES.find((t) => t.id === id) ?? TYPOLOGIES[0];
}
