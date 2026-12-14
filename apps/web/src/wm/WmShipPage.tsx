// /wm/ship — second stage of picking: the order is picked; here the picker says it LEFT the warehouse ("ya fue embarcado")
// or that it is still here ("aún no"). Confirming ships exactly what was picked, from the order's own pallets.
// When the office asked this user to review the picked orders, the handheld opens only this screen until all are answered.
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import { wmTasksApi, type ShipConfirmResult, type ShipOrder } from '../api/wmTasks';
import { fmtDate, fmtQty, relTime } from '../lib/format';
import { BigButton, BigValue, StepBar, useWm, WmShell } from './WmShell';

export default function WmShipPage() {
  return (
    <WmShell title="Embarcar">
      <Flow />
    </WmShell>
  );
}

function Flow() {
  const wm = useWm();
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const list = useQuery({ queryKey: ['wm-ship', q], queryFn: () => wmTasksApi.shipList(q.trim() || undefined), refetchInterval: 30_000 });
  // one idempotency key per order, kept until the order is answered: a retry after a network failure never ships twice
  const [sel, setSel] = useState<{ order: ShipOrder; key: string } | null>(null);
  const detail = useQuery({ queryKey: ['wm-ship-detail', sel?.order.id], queryFn: () => wmTasksApi.shipDetail(sel!.order.id), enabled: !!sel });
  // two taps to ship; the second button stays locked for a moment so a double tap never confirms by accident
  const [armed, setArmed] = useState(false);
  const [locked, setLocked] = useState(false);
  const arm = () => {
    setArmed(true);
    setLocked(true);
    setTimeout(() => setLocked(false), 900);
  };
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<ShipConfirmResult | null>(null);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['wm-ship'] });
    void qc.invalidateQueries({ queryKey: ['wm-pending'] });
  };
  const back = () => {
    setSel(null);
    setArmed(false);
    setDone(null);
  };
  const confirm = async () => {
    if (!sel) return;
    setBusy(true);
    try {
      const r = await wmTasksApi.shipConfirm(sel.order.id, sel.key);
      setDone(r.data);
      wm.ok(`PEDIDO ${r.data.order_number} EMBARCADO`);
      refresh();
    } catch (e) {
      wm.fail(e);
      setArmed(false);
    } finally {
      setBusy(false);
    }
  };
  const notYet = async () => {
    if (!sel) return;
    setBusy(true);
    try {
      await wmTasksApi.shipNotYet(sel.order.id);
      wm.ok(`${sel.order.order_number}: SIGUE EN ALMACÉN`);
      refresh();
      back();
    } catch (e) {
      wm.fail(e);
    } finally {
      setBusy(false);
    }
  };

  const review = list.data?.review_pending ?? 0;

  if (sel && done)
    return (
      <div>
        <StepBar text="PEDIDO EMBARCADO" />
        <BigValue label="Pedido" value={done.order_number} tone="ok" />
        <div className="mt-3 text-center text-xl">
          {fmtQty(done.pieces)} piezas · {done.pallets} tarima(s) salieron del inventario
        </div>
        {done.missing.length > 0 && (
          <div className="mt-3 rounded-2xl bg-amber-400 p-3 text-amber-950">
            <div className="font-black uppercase">Salió con faltante</div>
            <ul className="mt-1 font-mono text-base">
              {done.missing.map((m) => (
                <li key={m.sku}>
                  {m.sku}: faltaron {fmtQty(m.qty)} pzas
                </li>
              ))}
            </ul>
          </div>
        )}
        <BigButton tone="primary" className="mt-4" onClick={back} testId="ship-next">
          {review > 0 ? `Siguiente pedido (faltan ${review})` : 'Volver a la lista'}
        </BigButton>
      </div>
    );

  if (sel) {
    const o = sel.order;
    const d = detail.data;
    const short = Number(o.picked) < Number(o.required);
    return (
      <div>
        <StepBar text="¿ESTE PEDIDO YA SALIÓ DEL ALMACÉN?" />
        <BigValue label={o.customer} value={o.order_number} tone="accent" />
        <div className="mt-2 grid grid-cols-2 gap-2 text-center">
          <div className="rounded-xl bg-slate-800 p-2">
            <div className="text-xs uppercase text-slate-400">Surtido</div>
            <div className="text-xl font-black">
              {fmtQty(o.picked)} <span className="text-sm font-normal text-slate-300">de {fmtQty(o.required)} pzas</span>
            </div>
          </div>
          <div className="rounded-xl bg-slate-800 p-2">
            <div className="text-xs uppercase text-slate-400">Tarimas · dónde</div>
            <div className="text-xl font-black">
              {o.pallets} <span className="text-sm font-normal text-slate-300">{o.locations ?? ''}</span>
            </div>
          </div>
        </div>
        <div className="mt-1 text-center text-sm text-slate-400">
          {o.picker ? `Surtió ${o.picker}` : ''} {o.picked_at ? `· ${fmtDate(o.picked_at)} (${relTime(o.picked_at)})` : ''} {o.destination ? `· ${o.destination}` : ''}
        </div>
        {short && <div className="mt-2 rounded-xl bg-amber-400 px-3 py-2 text-center font-bold text-amber-950">Va con faltante: solo sale lo surtido, nada se toma de otras tarimas.</div>}
        <details className="mt-2 rounded-2xl bg-slate-900 p-3 text-sm" open={!!d && d.lines.length <= 6}>
          <summary className="cursor-pointer text-xs font-bold uppercase text-slate-400">Productos y tarimas</summary>
          {!d && <div className="py-2 text-slate-400">Cargando…</div>}
          {d?.lines.map((l) => (
            <div key={l.sku} className="flex justify-between gap-2 py-0.5 font-mono">
              <span className="truncate">
                {l.sku} <span className="text-xs text-slate-400">{l.description.slice(0, 22)}</span>
              </span>
              <span className={Number(l.picked) < Number(l.required) ? 'text-amber-300' : ''}>
                {fmtQty(l.picked)}/{fmtQty(l.required)}
              </span>
            </div>
          ))}
          {d && d.pallets.length > 0 && <div className="mt-2 border-t border-slate-700 pt-2 font-mono text-xs text-slate-300">{d.pallets.map((p) => `${p.lpn} (${p.location ?? '—'})`).join(' · ')}</div>}
        </details>
        <div className="mt-4 grid gap-3">
          {!armed ? (
            <BigButton tone="success" disabled={busy} onClick={arm} testId="ship-yes">
              Sí, ya fue embarcado
            </BigButton>
          ) : (
            <BigButton tone="danger" disabled={busy || locked} onClick={confirm} testId="ship-confirm">
              Confirmar: sale del inventario
            </BigButton>
          )}
          <BigButton tone="warning" disabled={busy} onClick={notYet} testId="ship-no">
            Aún no · sigue en el almacén
          </BigButton>
          <BigButton tone="neutral" disabled={busy} onClick={back}>
            Regresar a la lista
          </BigButton>
        </div>
      </div>
    );
  }

  const orders = list.data?.orders;
  return (
    <div>
      {review > 0 ? (
        <div className="mb-3 rounded-2xl border-4 border-amber-400 bg-amber-900/50 p-3 text-amber-50" data-testid="ship-review-banner">
          <div className="text-xl font-black uppercase">Antes de seguir: {review} pedido(s) por revisar</div>
          <div className="mt-1 text-base">Oficina necesita saber cuáles de estos pedidos surtidos YA SE ENTREGARON y cuáles siguen en el almacén. Abre cada uno y contesta. Las demás funciones del handheld se abren cuando termines.</div>
        </div>
      ) : (
        <StepBar text="PEDIDOS SURTIDOS · MARCA LOS QUE YA SALIERON" />
      )}
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Buscar pedido o cliente"
        className="mb-3 w-full rounded-lg border-2 border-slate-600 bg-slate-900 px-3 py-3 text-xl text-white"
        data-testid="ship-search"
      />
      {!orders && <div className="py-10 text-center text-xl text-slate-400">Cargando…</div>}
      {orders && orders.length === 0 && <div className="rounded-2xl border-2 border-dashed border-slate-700 py-12 text-center text-xl text-slate-400">{q ? 'Ningún pedido surtido coincide' : 'No hay pedidos surtidos esperando embarque'}</div>}
      <div className="flex flex-col gap-2" data-testid="ship-list">
        {orders?.map((o) => (
          <button
            key={o.id}
            type="button"
            onClick={() => {
              setSel({ order: o, key: api.newKey() });
              setArmed(false);
              setDone(null);
            }}
            className={`min-h-16 w-full rounded-2xl px-4 py-3 text-left text-white active:bg-slate-700 ${o.review_mine ? 'border-2 border-amber-400 bg-slate-800' : 'bg-slate-800'}`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="break-all text-xl font-black leading-tight">{o.order_number}</div>
              {o.review_mine ? (
                <span className="shrink-0 rounded-full bg-amber-400 px-3 py-1 text-xs font-black text-amber-950">CONTESTAR</span>
              ) : o.answer === 'NOT_YET' ? (
                <span className="shrink-0 rounded-full bg-slate-600 px-3 py-1 text-xs font-bold">AÚN AQUÍ</span>
              ) : Number(o.picked) < Number(o.required) ? (
                <span className="shrink-0 rounded-full bg-amber-700 px-3 py-1 text-xs font-bold">FALTANTE</span>
              ) : null}
            </div>
            <div className="mt-1 truncate text-sm text-slate-200">{o.customer}</div>
            <div className="text-sm text-slate-300">
              {fmtQty(o.picked)} pzas · {o.pallets} tarima(s){o.locations ? ` · ${o.locations}` : ''}
            </div>
            <div className="text-xs text-slate-400">
              {o.picked_at ? `Surtido ${relTime(o.picked_at)}` : ''}
              {o.picker ? ` · ${o.picker}` : ''}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
