import { useEffect, useRef, useState } from 'react';
import { Html } from '@react-three/drei';
import { useStore } from '../state/store';
import type { Model } from '../engine/model';
import type { ExtraMember } from '../domain/types';
import { parseMm } from './typedMove';

/** después de colocar un perfil libre / pata: caja para escribir el largo exacto. Se estira o se achica
 *  desde la punta libre (lo apoyado queda fijo). Enter lo deja; Esc vuelve al largo con que se colocó y
 *  cierra (después se puede estirar a mano con la flecha). */
const axisI = (a: string) => (a === 'x' ? 0 : a === 'y' ? 1 : 2);

export function placedLength(def: Omit<ExtraMember, 'id'>, id: string, growSign?: 1 | -1) {
  const st = useStore.getState();
  if (def.b || typeof def.length !== 'number') return st.setLengthPrompt(null); // de perfil a perfil: el largo es el justo
  // bajó hasta el piso (o va hasta otra pieza): el largo ya es el justo. La pata puesta en el piso sí pregunta.
  if (def.to && !(def.kind === 'fijo' && growSign !== -1 && def.to === '@piso')) return st.setLengthPrompt(null);
  // acostado o parado sobre una cara creciendo hacia atrás: la punta fija es la del final
  const anchorEnd = def.kind === 'fijo' && !!def.start && growSign === -1;
  st.setLengthPrompt({ id, length: def.length, ...(anchorEnd && def.start ? { endAt: def.start[axisI(def.dir)] + def.length } : {}) });
}

export default function LengthPrompt({ model }: { model: Model }) {
  const lp = useStore((s) => s.lengthPrompt);
  const m = lp ? model.assembly.members.find((x) => x.key === `extra-${lp.id}`) : undefined;
  // si se cambia de diseño, la caja se va
  const pid = useStore((s) => s.currentId);
  useEffect(() => () => useStore.getState().setLengthPrompt(null), [pid]);
  if (!lp || !m) return null;
  const c = [...m.start] as [number, number, number];
  c[m.axis === 'x' ? 0 : m.axis === 'y' ? 1 : 2] += m.length / 2;
  return <Box key={lp.id} lp={lp} at={c} />;
}

function Box({ lp, at }: { lp: { id: string; length: number; endAt?: number }; at: [number, number, number] }) {
  const [txt, setTxt] = useState(String(lp.length));
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // el cuadro se monta en el siguiente cuadro (Html): esperar a que exista para enfocarlo
    let n = 0;
    const tick = () => {
      if (ref.current) {
        ref.current.focus();
        ref.current.select();
      } else if (n++ < 30) requestAnimationFrame(tick);
    };
    tick();
  }, []);
  const set = (v: number) => {
    const st = useStore.getState();
    const d = st.current().extraMembers?.find((e) => e.id === lp.id);
    if (!d) return;
    if (lp.endAt != null && d.start) {
      const s0 = [...d.start] as [number, number, number];
      s0[axisI(d.dir)] = lp.endAt - v;
      st.updateExtraMember(lp.id, { length: v, start: s0 });
    } else st.updateExtraMember(lp.id, { length: v });
  };
  const close = () => useStore.getState().setLengthPrompt(null);
  const onType = (v: string) => {
    setTxt(v);
    const n = parseMm(v);
    if (n >= 20) set(n);
  };
  return (
    <Html position={at} zIndexRange={[30, 0]} style={{ transform: 'translate(20px, -50%)' }}>
      <div onPointerDown={(e) => e.stopPropagation()} style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'rgba(16,18,22,0.94)', border: '1px solid #2ecc71', borderRadius: 4, padding: '3px 6px', whiteSpace: 'nowrap', font: '12px system-ui', color: '#d7f5e3' }}>
        <b>Largo</b>
        <input
          ref={ref}
          className="inp len-prompt"
          inputMode="decimal"
          value={txt}
          style={{ width: 64, padding: '1px 4px' }}
          onChange={(e) => onType(e.target.value)}
          onBlur={close}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') {
              const n = parseMm(txt);
              if (n >= 20) set(n);
              close();
            } else if (e.key === 'Escape') {
              set(lp.length);
              close();
            }
          }}
        />
        <span style={{ color: '#9ab' }}>mm · Enter · Esc lo deja como estaba</span>
      </div>
    </Html>
  );
}
