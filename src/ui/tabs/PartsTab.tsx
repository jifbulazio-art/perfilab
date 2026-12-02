import type { Model } from '../../engine/model';
import { useStore } from '../../state/store';
import { useProject } from '../../state/useModel';
import { download } from '../../export/exportRoot';
import { copyText, fmtN } from '../widgets';

export function cutListCsv(model: Model): string {
  const rows = [['Marca', 'Perfil', 'Modelo', 'Longitud (mm)', 'Cantidad', 'Piezas', 'Perforaciones c/u', 'Roscas c/u', 'Subtotal (m)']];
  for (const it of model.cutList.items) rows.push([it.mark, it.nominal, it.profileName, String(it.length).replace('.', ','), String(it.qty), it.memberIds.join(' '), String(it.holes), String(it.threads), ((it.length * it.qty) / 1000).toFixed(3).replace('.', ',')]);
  return rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(';')).join('\n');
}

export default function PartsTab({ model }: { model: Model }) {
  const select = useStore((s) => s.select);
  const sel = useStore((s) => s.selection);
  const project = useProject();
  const selId = sel?.kind === 'member' ? model.assembly.members.find((m) => m.key === sel.key)?.id : undefined;
  const cl = model.cutList;
  return (
    <div className="cols c21">
      <div>
        <div className="row" style={{ marginBottom: 6 }}>
          <strong>Lista de cortes</strong>
          <span className="muted small">piezas idénticas (perfil + longitud + mecanizados) agrupadas por marca</span>
          <span className="grow" />
          <button className="btn sm" onClick={() => copyText(cl.items.map((i) => `${i.qty} × ${i.nominal} ${i.length} mm (marca ${i.mark})`).join('\n'), 'Lista de cortes copiada')}>
            Copiar
          </button>
          <button className="btn sm" onClick={() => download(`${project.name} - cortes.csv`, '﻿' + cutListCsv(model), 'text/csv')}>
            CSV
          </button>
        </div>
        <table className="t">
          <thead>
            <tr>
              <th>Marca</th>
              <th>Perfil</th>
              <th className="n">Longitud</th>
              <th className="n">Cant.</th>
              <th>Piezas</th>
              <th className="n">Perf.</th>
              <th className="n">Roscas</th>
              <th className="n">Subtotal</th>
            </tr>
          </thead>
          <tbody>
            {cl.items.map((it) => (
              <tr key={it.mark} className={selId && it.memberIds.includes(selId) ? 'sel' : ''}>
                <td className="pid">{it.mark}</td>
                <td>
                  {it.nominal} <span className="muted small">{it.profileName.split('·').slice(1).join('·')}</span>
                </td>
                <td className="n" style={{ color: '#ffb02e' }}>
                  {fmtN(it.length)} mm
                </td>
                <td className="n">{it.qty}</td>
                <td>
                  {it.memberIds.map((id) => {
                    const m = model.assembly.members.find((x) => x.id === id)!;
                    return (
                      <a key={id} href="#" className="pid" style={{ marginRight: 6 }} title={m.label} onClick={(e) => (e.preventDefault(), select({ kind: 'member', key: m.key }))}>
                        {id}
                      </a>
                    );
                  })}
                </td>
                <td className="n">{it.holes}</td>
                <td className="n">{it.threads}</td>
                <td className="n">{fmtN((it.length * it.qty) / 1000, 3)} m</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={3}>Total</td>
              <td className="n">{cl.pieces}</td>
              <td />
              <td className="n">{cl.holes}</td>
              <td className="n">{cl.threads}</td>
              <td className="n">{fmtN(cl.totalMeters, 3)} m</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <div>
        <div className="card">
          <h4>Por perfil</h4>
          {cl.byProfile.map((b) => (
            <div key={b.profileId} className="row" style={{ justifyContent: 'space-between' }}>
              <span className="small">{b.name}</span>
              <span className="mono">
                {b.pieces} u · {b.meters.toFixed(2)} m
              </span>
            </div>
          ))}
          <div className="big" style={{ marginTop: 8 }}>
            {cl.totalMeters.toFixed(2)} m
          </div>
        </div>
        <div className="card" style={{ marginTop: 10 }}>
          <h4>Piezas individuales</h4>
          <div style={{ maxHeight: 170, overflow: 'auto' }}>
            {model.assembly.members.map((m) => (
              <div key={m.key} className="row small" style={{ justifyContent: 'space-between' }}>
                <a href="#" style={{ color: 'inherit' }} onClick={(e) => (e.preventDefault(), select({ kind: 'member', key: m.key }))}>
                  <span className="pid">{m.id}</span> {m.label}
                </a>
                <span className="mono muted">{fmtN(m.length)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
