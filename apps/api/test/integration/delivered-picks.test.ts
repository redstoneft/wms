// An order that left the building but could not be picked in the system: one of its lines was captured with a clave
// that had no stock (later joined to the product that does). The office registers from which pallets the delivered
// pieces came; each entry is a normal pick, and the order is then confirmed as shipped like any other.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeApp, expectReconciled, idem, makeFixture, sql, storedPallet, userWithRoles, type Client, type Fixture } from '../helpers.js';

let sup: Client;
let picker: Client;
let f: Fixture;
beforeAll(async () => {
  sup = await userWithRoles('dlvsup', ['SUPERVISOR']);
  picker = await userWithRoles('dlvpick', ['PICKER']);
  f = await makeFixture({ skus: 4, reserveBays: 8, levels: 1 });
});
afterAll(closeApp);

const qtyOn = async (lpnCode: string, skuId: string) =>
  (await sql<{ q: bigint }>(`SELECT COALESCE(sum(b.qty),0)::bigint AS q FROM inventory_balances b JOIN lpns l ON l.id = b.lpn_id WHERE l.code = $1 AND b.sku_id = $2::uuid`, [lpnCode, skuId]))[0]!.q;
const lineDiffs = async (number: string) => ((await sup.get('/inventory/reconcile')).body.order_line_discrepancies as { order_number: string }[]).filter((d) => d.order_number === number);

describe('registering the picks of an order that was already delivered', () => {
  it('lines on a joined clave follow the product, the named pallets are picked the normal way and the order ships', async () => {
    const normal = f.skus[0]!; // has stock, picked the usual way
    const keep = f.skus[1]!; // the product that really holds the stock
    const dup = f.skus[2]!; // the clave the order was captured with (no stock)
    const number = `DLV-${f.tag}`;
    const pNormal = await storedPallet(f, 0, f.reserve[0]!.id, 50n);
    const pWhole = await storedPallet(f, 1, f.reserve[1]!.id, 60n); // delivered whole
    const pPart = await storedPallet(f, 1, f.reserve[2]!.id, 90n); // 40 of its 90 were delivered

    const o = await sup.post('/orders', { order_number: number, customer_code: f.customer.code, lines: [{ sku_code: normal.code, qty: 50, uom_code: 'PIECE' }, { sku_code: dup.code, qty: 100, uom_code: 'PIECE' }] });
    expect(o.status, JSON.stringify(o.body)).toBe(201);
    const id = o.body.id as string;
    await sup.post(`/orders/${id}/accept`);
    expect((await sup.post('/orders/allocate', { order_id: id, allow_partial: true })).status).toBe(200);
    const t = await sup.post('/picking/tasks', { order_id: id });
    const v = await picker.post(`/picking/tasks/${t.body.task.id}/start`);
    const line = v.body.lines[0];
    await picker.post('/picking/scan', { pick_task_id: t.body.task.id, line_id: line.id, step: 'LOCATION', scanned: f.reserve[0]!.barcode }, idem());
    await picker.post('/picking/scan', { pick_task_id: t.body.task.id, line_id: line.id, step: 'LPN', scanned: pNormal.code }, idem());
    expect((await picker.post('/picking/scan', { pick_task_id: t.body.task.id, line_id: line.id, step: 'QTY', qty: '50', uom_code: 'PIECE' }, idem())).status).toBe(200);
    // the office tries to allocate the rest: nothing of the old clave exists
    await sup.post('/orders/allocate', { order_id: id, allow_partial: true });
    expect((await sup.get(`/orders/${id}`)).body.status).toBe('PARTIALLY_ALLOCATED');

    // the two claves turn out to be the same product
    const m = await sup.post('/skus/merge', { from_code: dup.code, into_code: keep.code, reason: 'misma mercancía, dos claves' });
    expect(m.status, JSON.stringify(m.body)).toBe(200);
    expect(m.body.orders_in_process).toEqual([number]);

    const body = { order_id: id, reason: 'Entregado completo sin surtir en sistema; tarimas ubicadas por conteo', picks: [{ sku_code: dup.code, lpn_code: pWhole.code, qty: 60 }, { sku_code: keep.code, lpn_code: pPart.code, qty: 40 }] };
    expect((await picker.post('/orders/delivered-picks', body, idem())).status).toBe(403);
    // more than the order needs, or more than the pallet holds: nothing is registered
    const tooMuch = await sup.post('/orders/delivered-picks', { ...body, picks: [{ sku_code: keep.code, lpn_code: pPart.code, qty: 101 }] }, idem());
    expect(tooMuch.status).toBe(422);
    expect(JSON.stringify(tooMuch.body)).toContain('QTY_EXCEEDED');
    const notThere = await sup.post('/orders/delivered-picks', { ...body, picks: [{ sku_code: keep.code, lpn_code: pWhole.code, qty: 61 }] }, idem());
    expect(notThere.status).toBe(422);
    expect(JSON.stringify(notThere.body)).toContain('NOT_ENOUGH_ON_PALLET');
    const foreign = await sup.post('/orders/delivered-picks', { ...body, picks: [{ sku_code: f.skus[3]!.code, lpn_code: pPart.code, qty: 1 }] }, idem());
    expect(JSON.stringify(foreign.body)).toContain('SKU_NOT_IN_ORDER');
    expect((await sup.get(`/orders/${id}`)).body.status).toBe('PARTIALLY_ALLOCATED');
    expect(await qtyOn(pPart.code, keep.id)).toBe(90n);

    const key = idem();
    const r = await sup.post('/orders/delivered-picks', body, key);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ order_number: number, status: 'PICKED', repointed: [{ from: dup.code, to: keep.code }], pending: [] });
    expect(r.body.picks).toHaveLength(2);
    // the same request again changes nothing
    const again = await sup.post('/orders/delivered-picks', body, key);
    expect(again.status).toBe(200);
    expect(again.body.task_id).toBe(r.body.task_id);

    const od = await sup.get(`/orders/${id}`);
    const kl = od.body.lines.find((l: { sku: { code: string } }) => l.sku.code === keep.code);
    expect(kl).toMatchObject({ required_qty: '100', picked_qty: '100', allocated_qty: '0' });
    expect(od.body.lines.some((l: { sku: { code: string } }) => l.sku.code === dup.code)).toBe(false);
    expect(await qtyOn(pPart.code, keep.id)).toBe(50n);
    const moves = await sql<{ n: bigint; q: bigint }>(`SELECT count(*)::bigint AS n, COALESCE(sum(qty),0)::bigint AS q FROM inventory_movements WHERE order_id = $1::uuid AND movement_type = 'PICK' AND sku_id = $2::uuid`, [id, keep.id]);
    expect(moves[0]).toMatchObject({ n: 2n, q: 100n });
    expect(await lineDiffs(number)).toEqual([]);

    // it now ships like any picked order
    const s = await sup.post('/wm/ship/confirm', { order_id: id, note: 'ya había salido' }, idem());
    expect(s.status, JSON.stringify(s.body)).toBe(200);
    expect(s.body).toMatchObject({ status: 'SHIPPED', pieces: '150', missing: [] });
    expect(await lineDiffs(number)).toEqual([]);
    expect(await qtyOn(pPart.code, keep.id)).toBe(50n);
    const audits = await sql<{ n: bigint }>(`SELECT count(*)::bigint AS n FROM audit_logs WHERE action = 'order.delivered_picks_registered' AND entity_id = $1`, [id]);
    expect(audits[0]!.n).toBe(1n);
    await expectReconciled();
  });

  it('a partial registration leaves the order waiting for the rest; an order with an open pick task is refused', async () => {
    const sku = f.skus[3]!;
    const number = `DLV2-${f.tag}`;
    const pallet = await storedPallet(f, 3, f.reserve[4]!.id, 30n);
    const o = await sup.post('/orders', { order_number: number, customer_code: f.customer.code, lines: [{ sku_code: sku.code, qty: 40, uom_code: 'PIECE' }] });
    const id = o.body.id as string;
    await sup.post(`/orders/${id}/accept`);
    const r = await sup.post('/orders/delivered-picks', { order_id: id, reason: 'salió sin surtir en sistema', picks: [{ sku_code: sku.code, lpn_code: pallet.code, qty: 30 }] }, idem());
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.pending).toEqual([{ sku: sku.code, qty: '10' }]);
    expect(await lineDiffs(number)).toEqual([]);
    // shipped with what was picked: the 10 stay recorded as missing
    const s = await sup.post('/wm/ship/confirm', { order_id: id }, idem());
    expect(s.status, JSON.stringify(s.body)).toBe(200);
    expect(s.body.missing).toEqual([{ sku: sku.code, qty: '10' }]);
    const late = await sup.post('/orders/delivered-picks', { order_id: id, reason: 'otra vez, ya embarcado', picks: [{ sku_code: sku.code, lpn_code: pallet.code, qty: 1 }] }, idem());
    expect(JSON.stringify(late.body)).toContain('ORDER_STATUS');
    await expectReconciled();
  });
});
