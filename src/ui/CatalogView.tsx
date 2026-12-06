import { useState } from 'react';
import { useStore } from '../state/store';
import type { Catalog, ComponentItem, PriceEntry, ProfileModel, Supplier, SurfaceMaterial } from '../domain/types';
import { createDefaultCatalog } from '../catalog/defaults';
import { buildSection } from '../catalog/section';
import { getPath, setPath } from '../typologies/types';
import { download } from '../export/exportRoot';
import { Field, NumInput, Switch, ask, pickFile, toast } from './widgets';

type ColType = 'ro' | 'text' | 'num' | 'numNull' | 'bool' | 'select' | 'list' | 'kit' | 'color' | 'date';
interface Col {
  path: string;
  label: string;
  type: ColType;
  options?: { value: string; label: string }[];
  w?: number;
}

function Cell({ obj, col, onChange }: { obj: Record<string, unknown>; col: Col; onChange: (o: Record<string, unknown>) => void }) {
  const v = getPath(obj, col.path);
  const set = (x: unknown) => onChange(setPath(obj, col.path, x));
  switch (col.type) {
    case 'num':
      return <NumInput value={Number(v ?? 0)} onChange={(x) => set(x ?? 0)} width={col.w} />;
    case 'numNull':
      return <NumInput value={v == null ? null : Number(v)} allowNull onChange={(x) => set(x)} width={col.w} />;
    case 'bool':
      return <Switch on={!!v} onChange={set} />;
    case 'select':
      return (
        <select className="inp" value={String(v ?? '')} onChange={(e) => set(e.target.value)} style={{ width: col.w }}>
          {col.options?.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      );
    case 'list':
      return <input className="inp" style={{ width: col.w }} defaultValue={((v as (string | number)[]) ?? []).join(', ')} onBlur={(e) => set(e.target.value.split(',').map((s) => s.trim()).filter(Boolean).map((s) => (/^\d+(\.\d+)?$/.test(s) && col.path !== 'series' ? Number(s) : s)))} />;
    case 'kit':
      return <input className="inp" style={{ width: col.w }} defaultValue={((v as ComponentItem['kit']) ?? []).map((k) => `${k.itemId}:${k.qty}`).join(', ')} onBlur={(e) => set(e.target.value.split(',').map((s) => s.trim()).filter(Boolean).map((s) => ({ itemId: s.split(':')[0].trim(), qty: Number(s.split(':')[1] ?? 1) || 1 })))} title="formato: id:cantidad, id:cantidad" />;
    case 'color':
      return <input type="color" className="inp" style={{ width: 40, padding: 0, height: 22 }} value={String(v ?? '#cccccc')} onChange={(e) => set(e.target.value)} />;
    case 'ro':
      return <span className="mono small muted">{String(v ?? '')}</span>;
    case 'date':
      return <input type="date" className="inp" style={{ width: col.w }} value={String(v ?? '')} onChange={(e) => set(e.target.value)} />;
    default:
      return <input className="inp" style={{ width: col.w }} value={String(v ?? '')} onChange={(e) => set(e.target.value)} />;
  }
}

function EditableTable<T extends { id: string }>({ rows, cols, onChange, onDelete }: { rows: T[]; cols: Col[]; onChange: (r: T) => void; onDelete: (id: string) => void }) {
  return (
    <div style={{ overflow: 'auto' }}>
      <table className="t">
        <thead>
          <tr>
            {cols.map((c) => (
              <th key={c.path}>{c.label}</th>
            ))}
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              {cols.map((c) => (
                <td key={c.path}>
                  <Cell obj={r as unknown as Record<string, unknown>} col={c} onChange={(o) => onChange(o as unknown as T)} />
                </td>
              ))}
              <td>
                <button className="btn sm danger" onClick={() => ask('¿Eliminar este registro?').then((ok) => ok && onDelete(r.id))}>
                  ✕
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const uid = (p: string) => `${p}-${Math.random().toString(36).slice(2, 8)}`;

function ProfileEditor({ p, onChange }: { p: ProfileModel; onChange: (p: ProfileModel) => void }) {
  const o = p as unknown as Record<string, unknown>;
  const F = (path: string, label: string, type: ColType, extra?: Partial<Col>) => {
    const unconf = p.unconfirmed.includes(path);
    return (
      <Field
        label={
          <>
            {label}
            {unconf && (
              <span className="pending" title="Valor típico, no confirmado por el fabricante">
                a confirmar
              </span>
            )}
          </>
        }
      >
        <Cell obj={o} col={{ path, label, type, ...extra }} onChange={(x) => onChange({ ...(x as unknown as ProfileModel), unconfirmed: p.unconfirmed.filter((u) => u !== path) })} />
      </Field>
    );
  };
  const g = buildSection(p);
  const s = 200 / Math.max(p.width, p.height);
  return (
    <div className="cols c3">
      <div>
        <h3>Identificación</h3>
        {F('name', 'Nombre del modelo', 'text')}
        {F('nominal', 'Tamaño nominal', 'text')}
        {F('series', 'Serie / familia', 'select', { options: ['20', '30', '40'].map((x) => ({ value: x, label: x })) })}
        {F('manufacturer', 'Fabricante', 'text')}
        {F('slotSystem', 'Sistema de ranura', 'text')}
        {F('alloy', 'Aleación', 'text')}
        {F('temper', 'Temple', 'text')}
        {F('finishes', 'Acabados', 'list')}
        {F('stockLengths', 'Longitudes disponibles', 'list')}
        <Field label="Notas" wide>
          <textarea className="inp" rows={4} value={p.notes} onChange={(e) => onChange({ ...p, notes: e.target.value })} />
        </Field>
      </div>
      <div>
        <h3>Geometría</h3>
        {F('width', 'Ancho (mm)', 'num')}
        {F('height', 'Alto (mm)', 'num')}
        {F('module', 'Módulo de celda (mm)', 'num')}
        {F('slot.opening', 'Ancho de ranura', 'num')}
        {F('slot.neckDepth', 'Espesor de labio', 'num')}
        {F('slot.innerWidth', 'Ancho interior ranura', 'num')}
        {F('slot.innerDepth', 'Profundidad ranura', 'num')}
        {F('wallThickness', 'Espesor de pared', 'numNull')}
        {F('cornerRadius', 'Radio de esquinas exteriores', 'numNull')}
        {F('axial.centerBore', 'Orificio axial central', 'bool')}
        {F('axial.cornerBores', 'Orificios en esquinas', 'bool')}
        {F('axial.totalFixingPoints', 'Puntos de fijación axial', 'numNull')}
        {F('axial.diameter', 'Ø orificio axial (mm)', 'numNull')}
        {F('axial.threaded', 'Viene roscado', 'select', { options: ['desconocido', 'si', 'no'].map((x) => ({ value: x, label: x })) })}
        {F('axial.thread', 'Rosca (si viene roscado)', 'text')}
        <div style={{ marginTop: 10 }}>
          <svg width={220} height={220} style={{ background: '#0f1115', border: '1px solid #2a303d', borderRadius: 4 }}>
            <path d={'M' + g.outer.map(([x, y]) => `${(x * s + 110).toFixed(2)},${(-y * s + 110).toFixed(2)}`).join(' L') + ' Z'} fill="#9aa3b2" stroke="#e2e6ee" strokeWidth={0.7} />
            {g.bores.map((b, i) => (
              <circle key={i} cx={b.c[0] * s + 110} cy={-b.c[1] * s + 110} r={b.r * s} fill="#0f1115" stroke={b.visualOnly ? '#5e6676' : '#fff'} strokeDasharray={b.visualOnly ? '3 2' : undefined} />
            ))}
          </svg>
          <div className="small muted">Sección generada paramétricamente (misma geometría del visor 3D y planos). Orificios punteados: Ø no informado.</div>
        </div>
      </div>
      <div>
        <h3>Propiedades mecánicas</h3>
        <div className="note">Usar sólo datos del fabricante. Si quedan vacíos, el análisis estructural informa "sin datos" en lugar de estimar.</div>
        {F('weightPerM', 'Peso (kg/m)', 'numNull')}
        {F('area', 'Área de sección (mm²)', 'numNull')}
        {F('Ix', 'Ix — alto vertical (mm⁴)', 'numNull')}
        {F('Iy', 'Iy — ancho vertical (mm⁴)', 'numNull')}
        {F('Wx', 'Wx (mm³)', 'numNull')}
        {F('Wy', 'Wy (mm³)', 'numNull')}
        {F('youngModulus', 'Módulo E (MPa)', 'numNull')}
        {F('yieldStrength', 'Límite elástico Rp0,2 (MPa)', 'numNull')}
        <div className="small muted" style={{ marginTop: 6 }}>
          Datos marcados "a confirmar": {p.unconfirmed.length ? p.unconfirmed.join(', ') : 'ninguno'}.
        </div>
      </div>
    </div>
  );
}

export default function CatalogView() {
  const catalog = useStore((s) => s.catalog);
  const upsert = useStore((s) => s.upsertCatalog);
  const del = useStore((s) => s.deleteCatalog);
  const setCatalog = useStore((s) => s.setCatalog);
  const setUsd = useStore((s) => s.setUsdRate);
  const [tab, setTab] = useState<'perfiles' | 'componentes' | 'superficies' | 'proveedores' | 'precios'>('perfiles');
  const [pid, setPid] = useState(catalog.profiles[0]?.id);
  const [priceFilter, setPriceFilter] = useState('');
  const prof = catalog.profiles.find((p) => p.id === pid) ?? catalog.profiles[0];

  const allItems = [
    ...catalog.profiles.map((p) => ({ value: p.id, label: `Perfil · ${p.name}` })),
    ...catalog.components.map((c) => ({ value: c.id, label: `${c.category} · ${c.name}` })),
    ...catalog.surfaces.map((s) => ({ value: s.id, label: `Superficie · ${s.name}` })),
  ];
  const supOpts = catalog.suppliers.map((s) => ({ value: s.id, label: s.name }));

  return (
    <div className="page">
      <div className="row">
        <h2 style={{ margin: 0 }}>Catálogo de perfiles, componentes y proveedores</h2>
        <span className="grow" />
        <button className="btn" onClick={() => download('perfilab-catalogo.json', JSON.stringify(catalog, null, 2), 'application/json')}>
          Exportar catálogo
        </button>
        <button
          className="btn"
          onClick={async () => {
            const t = await pickFile('.json');
            if (!t) return;
            try {
              const c = JSON.parse(t) as Catalog;
              if (!Array.isArray(c.profiles) || !Array.isArray(c.components)) throw new Error('formato inválido');
              setCatalog({ ...createDefaultCatalog(), ...c });
              toast('Catálogo importado');
            } catch (e) {
              toast('No se pudo importar: ' + (e as Error).message);
            }
          }}
        >
          Importar catálogo
        </button>
        <button className="btn danger" onClick={() => ask('¿Restaurar el catálogo inicial? Se pierden los cambios.').then((ok) => ok && setCatalog(createDefaultCatalog()))}>
          Restaurar inicial
        </button>
      </div>
      <div className="note" style={{ marginTop: 10 }}>
        El catálogo distingue el <b>tamaño nominal</b> (4040) del <b>modelo específico</b> de cada fabricante. Todo se edita aquí sin modificar código; los cambios recalculan inmediatamente geometría, uniones, BOM y presupuesto.
      </div>
      <div className="subtabs">
        {(['perfiles', 'componentes', 'superficies', 'proveedores', 'precios'] as const).map((t) => (
          <button key={t} className={`tab ${tab === t ? 'on' : ''}`} onClick={() => setTab(t)}>
            {t[0].toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      {tab === 'perfiles' && prof && (
        <div className="cols" style={{ gridTemplateColumns: '260px 1fr' }}>
          <div>
            {catalog.profiles.map((p) => (
              <div key={p.id} className={`pcard ${p.id === prof.id ? 'on' : ''}`} style={{ marginBottom: 6 }} onClick={() => setPid(p.id)}>
                <div className="t">{p.nominal}</div>
                <div className="small muted">{p.name}</div>
              </div>
            ))}
            <div className="row">
              <button
                className="btn sm"
                onClick={() => {
                  const n = { ...structuredClone(prof), id: uid('perfil'), name: `${prof.name} (copia)` };
                  upsert('profiles', n);
                  setPid(n.id);
                }}
              >
                Duplicar
              </button>
              <button className="btn sm danger" disabled={catalog.profiles.length < 2} onClick={() => ask('¿Eliminar este perfil? Los proyectos que lo usen mostrarán un error.').then((ok) => { if (ok) { del('profiles', prof.id); setPid(catalog.profiles.find((x) => x.id !== prof.id)?.id ?? ''); } })}>
                Eliminar
              </button>
            </div>
          </div>
          <ProfileEditor p={prof} onChange={(p) => upsert('profiles', p)} />
        </div>
      )}

      {tab === 'componentes' && (
        <>
          <button
            className="btn sm primary"
            style={{ marginBottom: 6 }}
            onClick={() => upsert('components', { id: uid('comp'), name: 'Nuevo componente', category: 'otro', description: '', series: ['40'], slotSystem: null, thread: null, length: null, headDiameter: null, headHeight: null, standard: null, material: '', kit: [], unit: 'unidad', notes: '' } as ComponentItem)}
          >
            + Componente
          </button>
          <EditableTable<ComponentItem>
            rows={catalog.components}
            onChange={(r) => upsert('components', r)}
            onDelete={(id) => del('components', id)}
            cols={[
              { path: 'id', label: 'ID', type: 'ro' },
              { path: 'name', label: 'Nombre', type: 'text', w: 240 },
              { path: 'category', label: 'Categoría', type: 'select', options: ['escuadra', 'tornillo', 'tuerca', 'conector', 'nivelador', 'tapa', 'cubreranura', 'fijacion-tablero', 'apoyo-vidrio', 'burlete', 'riel-cajon', 'otro'].map((x) => ({ value: x, label: x })) },
              { path: 'series', label: 'Series', type: 'list', w: 60 },
              { path: 'slotSystem', label: 'Ranura', type: 'text', w: 80 },
              { path: 'thread', label: 'Rosca', type: 'text', w: 50 },
              { path: 'length', label: 'L', type: 'numNull', w: 55 },
              { path: 'standard', label: 'Norma', type: 'text', w: 75 },
              { path: 'unit', label: 'Unidad', type: 'select', options: [{ value: 'unidad', label: 'unidad' }, { value: 'm', label: 'm' }] },
              { path: 'kit', label: 'Kit (id:cant)', type: 'kit', w: 220 },
              { path: 'notes', label: 'Notas', type: 'text', w: 220 },
            ]}
          />
        </>
      )}

      {tab === 'superficies' && (
        <>
          <button className="btn sm primary" style={{ marginBottom: 6 }} onClick={() => upsert('surfaces', { id: uid('sup'), name: 'Nuevo material', density: null, color: '#cccccc', thicknesses: [18], notes: '' } as SurfaceMaterial)}>
            + Material
          </button>
          <EditableTable<SurfaceMaterial>
            rows={catalog.surfaces}
            onChange={(r) => upsert('surfaces', r)}
            onDelete={(id) => del('surfaces', id)}
            cols={[
              { path: 'id', label: 'ID', type: 'ro' },
              { path: 'name', label: 'Nombre', type: 'text', w: 220 },
              { path: 'density', label: 'Densidad kg/m³', type: 'numNull', w: 90 },
              { path: 'color', label: 'Color', type: 'color' },
              { path: 'thicknesses', label: 'Espesores', type: 'list', w: 120 },
              { path: 'notes', label: 'Notas', type: 'text', w: 300 },
            ]}
          />
        </>
      )}

      {tab === 'proveedores' && (
        <>
          <div className="row" style={{ marginBottom: 6 }}>
            <button className="btn sm primary" onClick={() => upsert('suppliers', { id: uid('prov'), name: 'Nuevo proveedor', url: '', notes: '', cutService: { available: null, minLength: null, tolerance: null, costPerCut: null }, machiningCostPerHole: null, tappingCostPerThread: null, shipping: null, maxShipLength: null } as Supplier)}>
              + Proveedor
            </button>
            <span className="grow" />
            <span className="small muted">Cotización USD (ARS por USD)</span>
            <NumInput value={catalog.usdRate} allowNull onChange={setUsd} width={110} />
          </div>
          <EditableTable<Supplier>
            rows={catalog.suppliers}
            onChange={(r) => upsert('suppliers', r)}
            onDelete={(id) => del('suppliers', id)}
            cols={[
              { path: 'name', label: 'Nombre', type: 'text', w: 180 },
              { path: 'url', label: 'Sitio', type: 'text', w: 200 },
              { path: 'cutService.minLength', label: 'Corte mín. mm', type: 'numNull', w: 70 },
              { path: 'cutService.tolerance', label: 'Tol. ± mm', type: 'numNull', w: 60 },
              { path: 'cutService.costPerCut', label: '$ / corte', type: 'numNull', w: 80 },
              { path: 'machiningCostPerHole', label: '$ / perf.', type: 'numNull', w: 80 },
              { path: 'tappingCostPerThread', label: '$ / rosca', type: 'numNull', w: 80 },
              { path: 'maxShipLength', label: 'Envío máx. mm', type: 'numNull', w: 70 },
              { path: 'notes', label: 'Notas', type: 'text', w: 320 },
            ]}
          />
        </>
      )}

      {tab === 'precios' && (
        <>
          <div className="row" style={{ marginBottom: 6 }}>
            <button
              className="btn sm primary"
              onClick={() =>
                upsert('prices', { id: uid('precio'), itemId: priceFilter || catalog.profiles[0].id, supplierId: catalog.suppliers[0].id, price: 0, currency: 'ARS', unit: 'unidad', barLength: null, packSize: null, finish: null, date: new Date().toISOString().slice(0, 10), paymentMethod: 'transferencia', minQty: 1, status: 'estimado', url: '', notes: '' } as PriceEntry)
              }
            >
              + Precio
            </button>
            <span className="small muted">Filtrar por ítem</span>
            <select className="inp" style={{ width: 320 }} value={priceFilter} onChange={(e) => setPriceFilter(e.target.value)}>
              <option value="">(todos)</option>
              {allItems.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <span className="small muted">Un mismo producto puede tener varios precios por proveedor, fecha, forma de pago y cantidad mínima. Usar "confirmado" sólo para cotizaciones recibidas.</span>
          </div>
          <EditableTable<PriceEntry>
            rows={catalog.prices.filter((p) => !priceFilter || p.itemId === priceFilter)}
            onChange={(r) => upsert('prices', r)}
            onDelete={(id) => del('prices', id)}
            cols={[
              { path: 'itemId', label: 'Ítem', type: 'select', options: allItems, w: 230 },
              { path: 'supplierId', label: 'Proveedor', type: 'select', options: supOpts, w: 150 },
              { path: 'price', label: 'Precio', type: 'num', w: 100 },
              { path: 'currency', label: 'Mon.', type: 'select', options: [{ value: 'ARS', label: 'ARS' }, { value: 'USD', label: 'USD' }] },
              { path: 'unit', label: 'Unidad', type: 'select', options: ['m', 'unidad', 'm2', 'barra'].map((x) => ({ value: x, label: x })) },
              { path: 'barLength', label: 'L barra', type: 'numNull', w: 65 },
              { path: 'paymentMethod', label: 'Pago', type: 'text', w: 100 },
              { path: 'minQty', label: 'Cant. mín.', type: 'num', w: 55 },
              { path: 'packSize', label: 'Pack ×', type: 'numNull', w: 55 },
              { path: 'finish', label: 'Acabado', type: 'select', options: [{ value: '', label: '—' }, { value: 'natural', label: 'natural' }, { value: 'anodizado', label: 'anodizado' }, { value: 'anodizado-negro', label: 'anod. negro' }] },
              { path: 'date', label: 'Fecha', type: 'date', w: 120 },
              { path: 'status', label: 'Estado', type: 'select', options: [{ value: 'publicado', label: 'publicado (web)' }, { value: 'estimado', label: 'estimado' }, { value: 'confirmado', label: 'confirmado' }] },
              { path: 'url', label: 'Enlace', type: 'text', w: 160 },
              { path: 'notes', label: 'Notas', type: 'text', w: 160 },
            ]}
          />
        </>
      )}
    </div>
  );
}
