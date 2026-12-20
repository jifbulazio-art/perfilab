import type { Model } from '../engine/model';
import { connectedPieces } from '../engine/leds';
import { useStore } from '../state/store';

const same = (a: string[] | null, b: string[]) => !!a && a.length === b.length && b.every((k) => a.includes(k));

/**
 * Botón Aislar para cualquier cosa (una pieza, una tabla, un grupo, una lámpara, varias piezas): deja sólo
 * eso a la vista. Queda marcado mientras está aislado; otro clic en el mismo botón vuelve a mostrar todo.
 */
export default function IsoBtn({ keys, label, title, text }: { keys: string[]; label?: boolean; title?: string; text?: string }) {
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
      ◎{text ? ` ${on ? 'Aislado' : text}` : label ? (on ? ' Aislado' : ' Aislar') : ''}
    </button>
  );
}

/** Aislar sólo esto + Aislar todo lo unido (lo que se toca con esto: la lámpara o el mueble entero). */
export function IsoButtons({ keys, model }: { keys: string[]; model: Model }) {
  const catalog = useStore((s) => s.catalog);
  const groups = useStore((s) => s.projects.find((p) => p.id === s.currentId)?.groups);
  const joined = connectedPieces(model.assembly.members, model.assembly.panels, (id) => catalog.profiles.find((x) => x.id === id), keys, groups ?? []);
  return (
    <>
      <IsoBtn keys={keys} text={keys.length > 1 ? 'Aislar esto' : 'Aislar sólo esto'} />
      {joined.length > keys.length && <IsoBtn keys={joined} text={`Aislar todo lo unido (${joined.length})`} title="Aísla esto y todo lo que se toca con ello (la lámpara o el mueble entero). Otro clic vuelve." />}
    </>
  );
}
