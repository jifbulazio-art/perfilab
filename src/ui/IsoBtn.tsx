import { useStore } from '../state/store';

const same = (a: string[] | null, b: string[]) => !!a && a.length === b.length && b.every((k) => a.includes(k));

/**
 * Botón Aislar para cualquier cosa (una pieza, una tabla, un grupo, una lámpara, varias piezas): deja sólo
 * eso a la vista. Queda marcado mientras está aislado; otro clic en el mismo botón vuelve a mostrar todo.
 */
export default function IsoBtn({ keys, label, title }: { keys: string[]; label?: boolean; title?: string }) {
  const isoKeys = useStore((s) => s.isoKeys);
  const on = same(isoKeys, keys);
  if (!keys.length) return null;
  return (
    <button
      className={`btn sm iso-btn ${on ? 'on' : ''}`}
      title={on ? 'Aislado: clic para volver a ver todo (I)' : title ?? 'Aislar: deja sólo esto a la vista (lo demás se oculta y sus luces se apagan). Otro clic vuelve. (I)'}
      onClick={(e) => {
        e.stopPropagation();
        const st = useStore.getState();
        if (on) st.unisolate();
        else st.isolate(keys);
      }}
    >
      ◎{label ? (on ? ' Aislado' : ' Aislar') : ''}
    </button>
  );
}
