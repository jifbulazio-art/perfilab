import { useEffect } from 'react';

const GROUPS: [string, [string, string][]][] = [
  [
    'Seleccionar',
    [
      ['Clic', 'Elegir una pieza (si está agrupada, el grupo entero)'],
      ['Shift + clic', 'Sumar o sacar piezas (con su grupo)'],
      ['Ctrl + clic', 'Elegir sólo esa pieza aunque esté agrupada'],
      ['Ctrl + Shift + clic', 'Sumar o sacar sólo esa pieza'],
      ['Shift + arrastrar', 'Recuadro: suma todo lo que toque (perfiles y tablas)'],
      ['Alt (mantener)', 'Resalta los herrajes de adentro; Alt + clic los elige'],
      ['Esc', 'Limpiar la selección / salir de la herramienta'],
    ],
  ],
  [
    'Herramientas',
    [
      ['P', '＋ Perfil'],
      ['T', '＋ Tabla'],
      ['R', 'Medir'],
      ['M', 'Mover lo seleccionado (varias piezas juntas también)'],
      ['G / V', 'Con ＋ Perfil: cambiar dirección / invertir'],
    ],
  ],
  [
    'Editar',
    [
      ['Ctrl + Z / Ctrl + Shift + Z', 'Deshacer / rehacer (también Ctrl + Y)'],
      ['Ctrl + C / Ctrl + V', 'Copiar / pegar piezas (con tornillos y grupos)'],
      ['Ctrl + D', 'Duplicar'],
      ['Ctrl + G / Ctrl + Shift + G', 'Agrupar / desagrupar'],
      ['Supr', 'Eliminar lo seleccionado'],
      ['O / Shift + O', 'Ocultar lo seleccionado / mostrar todo'],
      ['I', 'Aislar lo seleccionado (sólo queda eso a la vista y con luz) / volver a ver todo'],
      ['Ctrl + S', 'Guardar'],
      ['Flechas de mover + número', 'Escribir los mm; Enter lo deja, Esc cancela'],
    ],
  ],
  [
    'Ver',
    [
      ['0 o Inicio', 'Reiniciar vista: ver todo el mueble de nuevo'],
      ['1 · 2 · 3 · 4 · 5', 'Iso · Frente · Lateral · Superior · Posterior'],
      ['F o doble clic', 'Acercarse a lo seleccionado'],
      ['X', 'Transparente (ver herrajes por dentro)'],
      ['Alt/Shift + arrastrar clic der.', 'Girar la vista 90° y alinearla (sobre lo que estás mirando)'],
      ['Clic derecho (sin arrastrar)', 'Menú de atajos: luces de la lámpara, aislar, ocultar, agrupar, mover, duplicar…'],
      ['?', 'Esta ayuda'],
    ],
  ],
];

export default function Shortcuts({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === '?') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', h, true);
    return () => window.removeEventListener('keydown', h, true);
  }, [onClose]);
  return (
    <div className="shortcuts-bg" onClick={onClose}>
      <div className="shortcuts" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
          <h3 style={{ margin: 0 }}>Atajos de teclado</h3>
          <button className="btn sm" onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="shortcuts-grid">
          {GROUPS.map(([g, rows]) => (
            <div key={g}>
              <h4>{g}</h4>
              <table>
                <tbody>
                  {rows.map(([k, d]) => (
                    <tr key={k}>
                      <td>
                        <kbd>{k}</kbd>
                      </td>
                      <td>{d}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
