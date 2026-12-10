import { useMemo } from "react";
import type { Model } from "../../engine/model";
import { fmtMoney } from "../../catalog/pricing";
import { supplierComparison } from "../../engine/compare";
import { useStore } from "../../state/store";
import { useProject } from "../../state/useModel";
import type { PurchaseSettings } from "../../domain/types";
import { Field, NumInput, Status } from "../widgets";
import BudgetParts, { usePartModels } from "./BudgetParts";

export default function BudgetTab({ model: whole }: { model: Model }) {
  const project = useProject();
  const parts = usePartModels(whole);
  const view = useStore((s) => s.budgetView);
  const part = view
    ? (project.budgets ?? []).find((b) => b.id === view)
    : undefined;
  const model = (part && parts.get(part.id)) || whole;
  const catalog = useStore((s) => s.catalog);
  const update = useStore((s) => s.updateProject);
  const pur = project.purchase;
  const setPur = (p: Partial<PurchaseSettings>) =>
    update({ purchase: { ...pur, ...p } });
  const b = model.budget;
  const cur = b.currency;
  const sup = useMemo(
    () => supplierComparison(model, catalog, project),
    [model, catalog, project],
  );
  const pp = b.purchase;
  const total = b.total;
  return (
    <>
      <BudgetParts model={whole} parts={parts} />
      <div className="cols c3">
        <div className="card">
          <h4>Condiciones de compra</h4>
          <Field label="Proveedor preferido" wide>
            <select
              className="inp"
              value={pur.preferredSupplierId ?? ""}
              onChange={(e) =>
                setPur({ preferredSupplierId: e.target.value || null })
              }
            >
              <option value="">(el más barato por ítem)</option>
              {catalog.suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Perfiles" wide>
            <select
              className="inp"
              value={pur.profileMode}
              onChange={(e) =>
                setPur({
                  profileMode: e.target
                    .value as PurchaseSettings["profileMode"],
                })
              }
            >
              <option value="cortes">Piezas cortadas a medida</option>
              <option value="barras">Barras completas (optimizadas)</option>
            </select>
          </Field>
          <Field label="Moneda">
            <select
              className="inp"
              value={pur.currency}
              onChange={(e) =>
                setPur({ currency: e.target.value as "ARS" | "USD" })
              }
            >
              <option>ARS</option>
              <option>USD</option>
            </select>
          </Field>
          {pur.currency === "USD" && !catalog.usdRate && (
            <div className="small" style={{ color: "#f5a623" }}>
              Cargar cotización USD en Catálogo → Proveedores.
            </div>
          )}
          <Field label="Costo por corte">
            <NumInput
              value={pur.costPerCutOverride}
              allowNull
              onChange={(v) => setPur({ costPerCutOverride: v })}
              unit="$"
            />
          </Field>
          <Field label="Costo por perforación">
            <NumInput
              value={pur.costPerHoleOverride}
              allowNull
              onChange={(v) => setPur({ costPerHoleOverride: v })}
              unit="$"
            />
          </Field>
          <Field label="Costo por roscado">
            <NumInput
              value={pur.costPerThreadOverride}
              allowNull
              onChange={(v) => setPur({ costPerThreadOverride: v })}
              unit="$"
            />
          </Field>
          <Field label="Envío">
            <NumInput
              value={pur.shipping}
              onChange={(v) => setPur({ shipping: v ?? 0 })}
              unit="$"
              min={0}
            />
          </Field>
          <Field label="Descuento por volumen">
            <NumInput
              value={pur.discountPct}
              onChange={(v) => setPur({ discountPct: v ?? 0 })}
              unit="%"
              min={0}
              max={100}
            />
          </Field>
          <div className="small muted">
            Vacío = usar el valor del proveedor (si está cargado). Los
            descuentos por escala también pueden cargarse como precios con
            cantidad mínima.
          </div>
        </div>

        <div className="card">
          <h4>Presupuesto{part ? ` — ${part.name}` : ""}</h4>
          <table className="t">
            <tbody>
              {b.byCategory.map((c) => (
                <tr key={c.category}>
                  <td>{c.category}</td>
                  <td className="n">{fmtMoney(c.total, cur)}</td>
                  <td className="n">
                    {total > 0
                      ? `${((c.total / total) * 100).toFixed(0)} %`
                      : ""}
                  </td>
                  <td>
                    {c.missing > 0 && (
                      <span className="st sin-precio">
                        {c.missing} sin precio
                      </span>
                    )}
                  </td>
                </tr>
              ))}
              <tr>
                <td>Subtotal</td>
                <td className="n">{fmtMoney(b.subtotal, cur)}</td>
                <td />
                <td />
              </tr>
              {b.discount > 0 && (
                <tr>
                  <td>Descuento ({pur.discountPct} %)</td>
                  <td className="n">−{fmtMoney(b.discount, cur)}</td>
                  <td />
                  <td />
                </tr>
              )}
              <tr>
                <td>Envío</td>
                <td className="n">{fmtMoney(b.shipping, cur)}</td>
                <td />
                <td />
              </tr>
            </tbody>
          </table>
          <div style={{ marginTop: 10 }}>
            <div className="muted small">
              TOTAL {b.missingPrices ? "PARCIAL" : ""}
            </div>
            <div className="big">{fmtMoney(b.total, cur)}</div>
          </div>
          <div className="row small" style={{ marginTop: 8 }}>
            <Status s="publicado" /> {b.publishedLines} precios de web
            <Status s="estimado" /> {b.estimatedLines} estimados
            <Status s="confirmado" /> {b.confirmedLines} confirmados
            {b.missingPrices > 0 && (
              <>
                <Status s="sin-precio" /> {b.missingPrices} sin precio
              </>
            )}
          </div>
          {b.missingPrices > 0 && (
            <div className="note warn" style={{ marginTop: 8 }}>
              El total no incluye los ítems sin precio. Cargalos en Catálogo →
              Precios para completar el presupuesto.
            </div>
          )}
        </div>

        <div className="card">
          <h4>Perfiles: cortado a medida vs barras completas</h4>
          <table className="t">
            <tbody>
              <tr>
                <td>Piezas cortadas a medida</td>
                <td className="n">{fmtMoney(pp.cutCost, cur)}</td>
              </tr>
              <tr>
                <td className="small muted">
                  + servicio de corte ({model.cutList.pieces} cortes)
                </td>
                <td className="n">
                  {pp.cutServiceCost === null
                    ? "sin dato"
                    : fmtMoney(pp.cutServiceCost, cur)}
                </td>
              </tr>
              <tr>
                <td>
                  Barras completas (
                  {pp.plan?.bars.filter((x) => x.source === "nueva").length ??
                    0}{" "}
                  u, {((pp.plan?.boughtLength ?? 0) / 1000).toFixed(2)} m)
                </td>
                <td className="n">{fmtMoney(pp.barCost, cur)}</td>
              </tr>
              <tr>
                <td className="small muted">Desperdicio en barras</td>
                <td className="n">
                  {((pp.plan?.waste ?? 0) / 1000 || 0).toFixed(2)} m
                </td>
              </tr>
            </tbody>
          </table>
          {pp.cutCost !== null && pp.barCost !== null && (
            <div className="small" style={{ marginTop: 6 }}>
              Diferencia:{" "}
              <b className="mono">{fmtMoney(pp.barCost - pp.cutCost, cur)}</b>{" "}
              {pp.barCost > pp.cutCost
                ? "más caro comprar barras"
                : "más barato comprar barras"}{" "}
              (sin incluir costo de corte no informado).
            </div>
          )}
          <h4 style={{ marginTop: 14 }}>Comparación entre proveedores</h4>
          <div className="small muted" style={{ marginBottom: 4 }}>
            Sólo precios propios de cada proveedor (perfiles por metro,
            herrajes, superficie).
          </div>
          <table className="t">
            <tbody>
              {sup.map((s) => (
                <tr key={s.supplierId}>
                  <td>{s.name}</td>
                  <td className="n">{fmtMoney(s.total, cur)}</td>
                  <td className="small" title={s.missingNames.join("\n")}>
                    {s.priced} con precio ·{" "}
                    <span style={{ color: "#ff8a8a" }}>
                      {s.missing} sin precio
                    </span>
                  </td>
                </tr>
              ))}
              {!sup.length && (
                <tr>
                  <td className="muted">No hay precios cargados.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
