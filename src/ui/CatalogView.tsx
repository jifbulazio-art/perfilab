import { useState, type ReactNode } from 'react';
import { useStore } from '../state/store';
import type { Catalog, ComponentItem, PriceEntry, ProfileModel, Supplier, SurfaceMaterial } from '../domain/types';
import { createDefaultCatalog } from '../catalog/defaults';
import { buildSection } from '../catalog/section';
import { getPath, setPath } from '../typologies/types';
import { download } from '../export/exportRoot';
import { buildXlsx, type XCell, type XCol } from '../export/xlsx';
import { Field, NumInput, Switch, ask, pickFile, toast } from './widgets';

type ColType = 'ro' | 'text' | 'num' | 'numNull' | 'bool' | 'select' | 'list' | 'kit' | 'color' | 'date' | 'custom';
interface Col {
  path: string;
  label: string;
  type: ColType;
  options?: { value: string; label: string }[];
  w?: number;
  render?: (obj: Record<string, unknown>) => ReactNode;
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
    case 'custom':
      return <>{col.render?.(obj)}</>;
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

/** Nombre del producto en la web del proveedor; al pasar el mouse muestra la imagen (cargada directo del link). */
function ProductName({ name, img, url }: { name: string; img?: string; url?: string }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  return (
    <span className="prod-name" style={{ width: 260 }}>
      <span
        className="nm"
        onMouseEnter={(e) => img && setAt({ x: e.clientX, y: e.clientY })}
        onMouseMove={(e) => img && setAt({ x: e.clientX, y: e.clientY })}
        onMouseLeave={() => setAt(null)}
        title={img ? undefined : name}
      >
        {name || '—'}
      </span>
      {url && (
        <a href={url} target="_blank" rel="noreferrer" title="Abrir en la web del proveedor">
          ↗
        </a>
      )}
      {at && img && (
        <span className="prod-prev" style={{ left: Math.min(at.x + 16, window.innerWidth - 236), top: Math.max(8, Math.min(at.y - 110, window.innerHeight - 236)) }}>
          <img src={img} alt={name} referrerPolicy="no-referrer" />
        </span>
      )}
    </span>
  );
}

const IN_USE_OPTS = [
  { value: '', label: '—' },
  { value: 'si', label: '● en uso' },
  { value: 'sugerido', label: '○ sugerido' },
];

function InUseBadge({ v }: { v: string | null | undefined }) {
  if (v === 'si') return <span className="inuse si" title="Elegido: lo usás o lo vas a usar">● en uso</span>;
  if (v === 'sugerido') return <span className="inuse sug" title="Equivalente de otra serie de algo elegido: falta confirmar">○ sugerido</span>;
  return null;
}

const soldBy = (p: PriceEntry) => (p.unit === 'barra' ? `tramo de ${p.barLength ?? '?'} mm` : p.packSize ? 'pack' : p.unit === 'm' ? 'metro' : p.unit);
const packPrice = (p: PriceEntry) => (p.unit === 'barra' ? p.price : p.price * (p.packSize ?? 1));
const unitPrice = (p: PriceEntry) => (p.unit === 'barra' && p.barLength ? (p.price * 1000) / p.barLength : p.price);
/** entradas que se generan solas a partir de otra (tramo de 1 m de los perfiles): no se listan ni exportan */
const isDerived = (p: PriceEntry) => p.id.startsWith('cnc-barra1000-');

function exportPricesXlsx(cat: Catalog) {
  const itemName = (id: string) => cat.profiles.find((x) => x.id === id)?.name ?? cat.components.find((x) => x.id === id)?.name ?? cat.surfaces.find((x) => x.id === id)?.name ?? id;
  const supName = (id: string) => cat.suppliers.find((x) => x.id === id)?.name ?? id;
  const money = '"$" #,##0.00';
  const cols: XCol[] = [
    { title: 'En uso', width: 9 },
    { title: 'Proveedor', width: 20 },
    { title: 'Código app', width: 24 },
    { title: 'Descripción (app)', width: 40 },
    { title: 'Nombre en la web del proveedor', width: 50 },
    { title: 'Acabado', width: 15 },
    { title: 'Se vende por', width: 14 },
    { title: 'Unid./pack', width: 10, fmt: '0' },
    { title: 'Precio (pack/unidad/m)', width: 16, fmt: money },
    { title: 'Precio unitario', width: 15, fmt: money },
    { title: 'Por', width: 7 },
    { title: 'Moneda', width: 8 },
    { title: 'Fecha', width: 11 },
    { title: 'Estado', width: 11 },
    { title: 'Stock (web)', width: 10, fmt: '0' },
    { title: 'Link', width: 14 },
    { title: 'Imagen', width: 12 },
    { title: 'Vista', width: 14 },
    { title: 'Notas', width: 60 },
  ];
  const order = (p: PriceEntry) => (p.inUse === 'si' ? 0 : p.inUse === 'sugerido' ? 1 : 2);
  const list = cat.prices.filter((p) => !isDerived(p)).sort((a, b) => order(a) - order(b));
  const rows: XCell[][] = list.map((p) => [
    p.inUse === 'si' ? 'sí' : p.inUse ?? '',
    supName(p.supplierId),
    p.itemId,
    itemName(p.itemId),
    p.supplierName ?? '',
    p.finish ?? '',
    soldBy(p),
    p.packSize ?? 1,
    packPrice(p),
    unitPrice(p),
    p.unit === 'barra' ? 'm' : p.unit,
    p.currency,
    p.date,
    p.status,
    p.stock ?? null,
    p.url ? { link: p.url, text: 'ver producto' } : null,
    p.imageUrl ? { link: p.imageUrl, text: 'ver imagen' } : null,
    p.imageUrl ? { image: p.imageUrl } : null,
    p.notes,
  ]);
  const data = buildXlsx('Precios', cols, rows, 48);
  download(`perfilab-precios-${new Date().toISOString().slice(0, 10)}.xlsx`, data as BlobPart, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  toast(`${rows.length} precios exportados a Excel`);
}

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
  const [useFilter, setUseFilter] = useState<'' | 'si' | 'uso' | 'sugerido'>('');
  const inUseOf = (itemId: string) => {
    const ps = catalog.prices.filter((p) => p.itemId === itemId);
    return ps.some((p) => p.inUse === 'si') ? 'si' : ps.some((p) => p.inUse === 'sugerido') ? 'sugerido' : null;
  };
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
              { path: 'inUse', label: 'En uso', type: 'custom', render: (o) => <InUseBadge v={inUseOf(String(o.id))} /> },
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
          <div className="row" style={{ marginBottom: 6, flexWrap: 'wrap' }}>
            <button
              className="btn sm primary"
              onClick={() =>
                upsert('prices', { id: uid('precio'), itemId: priceFilter || catalog.profiles[0].id, supplierId: catalog.suppliers[0].id, price: 0, currency: 'ARS', unit: 'unidad', barLength: null, packSize: null, finish: null, date: new Date().toISOString().slice(0, 10), paymentMethod: '', minQty: 1, status: 'estimado', url: '', notes: '' } as PriceEntry)
              }
            >
              + Precio
            </button>
            <span className="small muted">Ítem</span>
            <select className="inp" style={{ width: 280 }} value={priceFilter} onChange={(e) => setPriceFilter(e.target.value)}>
              <option value="">(todos)</option>
              {allItems.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <span className="small muted">Mostrar</span>
            <select className="inp" style={{ width: 170 }} value={useFilter} onChange={(e) => setUseFilter(e.target.value as typeof useFilter)}>
              <option value="">todos los productos</option>
              <option value="si">sólo en uso</option>
              <option value="uso">en uso + sugeridos</option>
              <option value="sugerido">sólo sugeridos</option>
            </select>
            <span className="grow" />
            <button className="btn sm" onClick={() => exportPricesXlsx(catalog)} title="Planilla con proveedor, código, descripción, pack, precios, fecha, stock, link, imagen y notas">
              Exportar a Excel
            </button>
          </div>
          <div className="small muted" style={{ marginBottom: 6 }}>
            Un solo precio por producto (en CNC Shop: promedio entre lista y transferencia). Productos en pack: precio por unidad. Pasá el mouse por el nombre para ver la foto. Usar "confirmado" sólo para cotizaciones recibidas.
          </div>
          <EditableTable<PriceEntry>
            rows={catalog.prices
              .filter((p) => !isDerived(p) && (!priceFilter || p.itemId === priceFilter))
              .filter((p) => (useFilter === '' ? true : useFilter === 'uso' ? !!p.inUse : p.inUse === useFilter))
              .sort((a, b) => (a.inUse === 'si' ? 0 : a.inUse ? 1 : 2) - (b.inUse === 'si' ? 0 : b.inUse ? 1 : 2))}
            onChange={(r) => upsert('prices', r)}
            onDelete={(id) => del('prices', id)}
            cols={[
              { path: 'inUse', label: 'En uso', type: 'select', options: IN_USE_OPTS, w: 100 },
              { path: 'supplierName', label: 'Producto (web del proveedor)', type: 'custom', render: (o) => <ProductName name={String(o.supplierName ?? '')} img={o.imageUrl as string | undefined} url={o.url as string | undefined} /> },
              { path: 'itemId', label: 'Ítem en la app', type: 'select', options: allItems, w: 230 },
              { path: 'supplierId', label: 'Proveedor', type: 'select', options: supOpts, w: 140 },
              { path: 'price', label: 'Precio unit.', type: 'num', w: 95 },
              { path: 'currency', label: 'Mon.', type: 'select', options: [{ value: 'ARS', label: 'ARS' }, { value: 'USD', label: 'USD' }], w: 62 },
              { path: 'unit', label: 'Unidad', type: 'select', options: ['m', 'unidad', 'm2', 'barra'].map((x) => ({ value: x, label: x })), w: 78 },
              { path: 'barLength', label: 'L barra', type: 'numNull', w: 60 },
              { path: 'packSize', label: 'Pack ×', type: 'numNull', w: 50 },
              { path: 'packPrice', label: 'Precio pack', type: 'custom', render: (o) => ((o as unknown as PriceEntry).packSize ? <span className="mono small">{packPrice(o as unknown as PriceEntry).toLocaleString('es-AR', { maximumFractionDigits: 2 })}</span> : null) },
              { path: 'finish', label: 'Acabado', type: 'select', options: [{ value: '', label: '—' }, { value: 'natural', label: 'natural' }, { value: 'anodizado', label: 'anodizado' }, { value: 'anodizado-negro', label: 'anod. negro' }], w: 105 },
              { path: 'date', label: 'Fecha', type: 'date', w: 120 },
              { path: 'stock', label: 'Stock web', type: 'numNull', w: 60 },
              { path: 'status', label: 'Estado', type: 'select', options: [{ value: 'publicado', label: 'publicado (web)' }, { value: 'estimado', label: 'estimado' }, { value: 'confirmado', label: 'confirmado' }] },
              { path: 'minQty', label: 'Cant. mín.', type: 'num', w: 50 },
              { path: 'url', label: 'Enlace', type: 'text', w: 140 },
              { path: 'notes', label: 'Notas', type: 'text', w: 220 },
            ]}
          />
        </>
      )}
    </div>
  );
}
