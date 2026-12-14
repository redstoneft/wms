// Re-receiving a pallet without approval rights counts THAT pallet only (audit findings I01–I04):
// neighbours in the same location are never part of the request, a mixed pallet zeroes the right product, approving
// applies every line in one go, a stale request can be counted again, and the office can send the floor to recount.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb, withTx } from '../../src/db.js';
import { SYSTEM_ACTOR } from '../../src/lib/context.js';
import { createInventory } from '../../src/inventory/ledger.js';
import { closeApp, expectReconciled, idem, makeFixture, sql, storedPallet, userWithRoles, type Client, type Fixture } from '../helpers.js';

let sup: Client;
let picker: Client;
let f: Fixture;
beforeAll(async () => {
  sup = await userWithRoles('lrsup', ['SUPERVISOR']);
  picker = await userWithRoles('lrpick', ['PICKER']);
  f = await makeFixture({ skus: 3, reserveBays: 8, levels: 1 });
});
afterAll(closeApp);

const qtyOf = async (lpnCode: string, skuIdx: number) =>
  (await sql<{ q: bigint }>(`SELECT COALESCE(sum(b.qty),0)::bigint AS q FROM inventory_balances b JOIN lpns l ON l.id = b.lpn_id WHERE l.code = $1 AND b.sku_id = $2::uuid`, [lpnCode, f.skus[skuIdx]!.id]))[0]!.q;
/** adds a second product to a stored pallet */
const addSku = (lpnId: string, skuIdx: number, locationId: string, qty: bigint) =>
  withTx(async (tx) => {
    const lpn = await tx.lpns.findUniqueOrThrow({ where: { id: lpnId } });
    await createInventory(tx, SYSTEM_ACTOR, { movement_type: 'INITIAL_LOAD', to_lpn: lpn as never, sku_id: f.skus[skuIdx]!.id, qty, status: 'AVAILABLE', location_id: locationId, reason: 'test' });
  });
const rereceive = async (lpnCode: string, lines: { skuIdx: number; qty: number }[], purpose = 'la tarima no trae lo que dice') => {
  const r = await picker.post('/wm/lpn-recount', { lpn_code: lpnCode, purpose, lines: lines.map((l) => ({ sku_code: f.skus[l.skuIdx]!.code, qty: l.qty })) });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body as { mode: string; task_id: string; status: string };
};
const linesOfTask = (taskId: string) =>
  sql<{ lpn: string | null; sku_id: string; system_qty: bigint; counted_qty: bigint | null; status: string }>(
    `SELECT p.code AS lpn, cl.sku_id, cl.system_qty, cl.counted_qty, cl.status FROM count_lines cl LEFT JOIN lpns p ON p.id = cl.lpn_id WHERE cl.count_task_id = $1::uuid ORDER BY p.code`,
    [taskId],
  );

describe('pallet re-receipt requests', () => {
  it('I01: only the re-received pallet is in the request; approving never touches its neighbours in the same location', async () => {
    const loc = f.reserve[0]!;
    await getDb().locations.update({ where: { id: loc.id }, data: { pallet_capacity: 3 } });
    const mine = await storedPallet(f, 0, loc.id, 30n);
    const neighbour = await storedPallet(f, 0, loc.id, 50n);
    const other = await storedPallet(f, 1, loc.id, 70n);
    const r = await rereceive(mine.code, [{ skuIdx: 0, qty: 24 }]);
    expect(r.mode).toBe('COUNT');
    const task = await sql<{ count_type: string; scope: { lpn_ids?: string[] } }>(`SELECT count_type, scope FROM count_tasks WHERE id = $1::uuid`, [r.task_id]);
    expect(task[0]!.count_type).toBe('LPN');
    expect(task[0]!.scope.lpn_ids).toEqual([mine.id]);
    const lines = await linesOfTask(r.task_id);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ lpn: mine.code, system_qty: 30n, counted_qty: 24n });
    const req = (await sup.get('/requests')).body.requests.find((x: { id: string }) => x.id === r.task_id);
    expect(req.lines).toHaveLength(1);
    expect(req.applicable).toBe(true);
    const ok = await sup.post(`/requests/${r.task_id}/decide`, { decision: 'APPROVE', reason: 'revisado' });
    expect(ok.body, JSON.stringify(ok.body)).toMatchObject({ status: 'APPROVED', adjusted: 1 });
    expect(await qtyOf(mine.code, 0)).toBe(24n);
    expect(await qtyOf(neighbour.code, 0)).toBe(50n);
    expect(await qtyOf(other.code, 1)).toBe(70n);
    await expectReconciled();
  });

  it('a neighbour moving in the same location does not make the pallet request stale', async () => {
    const loc = f.reserve[1]!;
    await getDb().locations.update({ where: { id: loc.id }, data: { pallet_capacity: 3 } });
    const mine = await storedPallet(f, 0, loc.id, 40n);
    const neighbour = await storedPallet(f, 0, loc.id, 10n);
    const r = await rereceive(mine.code, [{ skuIdx: 0, qty: 38 }]);
    const mv = await sup.post('/transfers/relocate', { lpn_code: neighbour.code, location: f.reserve[7]!.code }, idem());
    expect(mv.status, JSON.stringify(mv.body)).toBe(200);
    const ok = await sup.post(`/requests/${r.task_id}/decide`, { decision: 'APPROVE', reason: 'revisado' });
    expect(ok.body, JSON.stringify(ok.body)).toMatchObject({ status: 'APPROVED', adjusted: 1 });
    expect(await qtyOf(mine.code, 0)).toBe(38n);
    await expectReconciled();
  });

  it('the pallet itself moving after the count still makes its request stale, even when the quantity ends up the same', async () => {
    const p = await storedPallet(f, 0, f.reserve[6]!.id, 25n);
    const r = await rereceive(p.code, [{ skuIdx: 0, qty: 20 }]);
    // +3 and -3 after the count: same quantity, but the pallet was touched (movements without any reference)
    for (const direction of ['IN', 'OUT']) {
      const adj = await sup.post('/inventory/adjust', { lpn_code: p.code, sku_code: f.skus[0]!.code, direction, qty: 3, uom_code: 'PIECE', reason: 'movimiento posterior al conteo' }, idem());
      expect(adj.status, JSON.stringify(adj.body)).toBe(201);
    }
    const req = (await sup.get('/requests')).body.requests.find((x: { id: string }) => x.id === r.task_id);
    expect(req.applicable).toBe(false);
    const tried = await sup.post(`/requests/${r.task_id}/decide`, { decision: 'APPROVE', reason: 'intento' });
    expect(tried.body, JSON.stringify(tried.body)).toMatchObject({ adjusted: 0 });
    expect(tried.body.status).not.toBe('APPROVED');
    expect(await qtyOf(p.code, 0)).toBe(25n);
    await expectReconciled();
  });

  it('I02 + I03: mixed pallet — the product not captured goes to zero (not another one) and every line is applied in one approval', async () => {
    const loc = f.reserve[2]!;
    const p = await storedPallet(f, 0, loc.id, 20n);
    await addSku(p.id, 1, loc.id, 15n);
    await addSku(p.id, 2, loc.id, 9n);
    // the operator finds 18 of the first product, 15 of the second and none of the third
    const r = await rereceive(p.code, [
      { skuIdx: 0, qty: 18 },
      { skuIdx: 1, qty: 15 },
    ]);
    const lines = await linesOfTask(r.task_id);
    const by = (i: number) => lines.find((l) => l.sku_id === f.skus[i]!.id)!;
    expect(by(0)).toMatchObject({ system_qty: 20n, counted_qty: 18n, status: 'RECOUNT' });
    expect(by(1)).toMatchObject({ system_qty: 15n, counted_qty: 15n, status: 'MATCHED' });
    expect(by(2)).toMatchObject({ system_qty: 9n, counted_qty: 0n, status: 'RECOUNT' });
    const ok = await sup.post(`/requests/${r.task_id}/decide`, { decision: 'APPROVE', reason: 'tarima revuelta, revisada' });
    expect(ok.body, JSON.stringify(ok.body)).toMatchObject({ status: 'APPROVED', adjusted: 2, skipped: [] });
    expect(await qtyOf(p.code, 0)).toBe(18n);
    expect(await qtyOf(p.code, 1)).toBe(15n);
    expect(await qtyOf(p.code, 2)).toBe(0n);
    await expectReconciled();
  });

  it('I04: a newer count of the same pallet replaces the request that went stale, and it can be approved', async () => {
    const p = await storedPallet(f, 0, f.reserve[3]!.id, 60n);
    const first = await rereceive(p.code, [{ skuIdx: 0, qty: 55 }]);
    // the pallet changes after the count (an adjustment by the office)
    const adj = await sup.post('/inventory/adjust', { lpn_code: p.code, sku_code: f.skus[0]!.code, direction: 'OUT', qty: 5, uom_code: 'PIECE', reason: 'merma detectada después' }, idem());
    expect(adj.status, JSON.stringify(adj.body)).toBe(201);
    const stale = (await sup.get('/requests')).body.requests.find((x: { id: string }) => x.id === first.task_id);
    expect(stale.applicable).toBe(false);
    const second = await rereceive(p.code, [{ skuIdx: 0, qty: 52 }], 'la conté otra vez');
    expect((await sql<{ status: string; notes: string }>(`SELECT status, notes FROM count_tasks WHERE id = $1::uuid`, [first.task_id]))[0]).toMatchObject({ status: 'REJECTED', notes: expect.stringContaining('SUSTITUIDA') });
    const list = (await sup.get('/requests')).body.requests as { id: string; lpn: string; applicable: boolean }[];
    expect(list.filter((x) => x.lpn === p.code).map((x) => x.id)).toEqual([second.task_id]);
    const ok = await sup.post(`/requests/${second.task_id}/decide`, { decision: 'APPROVE', reason: 'revisado en piso' });
    expect(ok.body, JSON.stringify(ok.body)).toMatchObject({ status: 'APPROVED', adjusted: 1 });
    expect(await qtyOf(p.code, 0)).toBe(52n);
    await expectReconciled();
  });

  it('the office sends the floor to recount: the old request is rejected, the handheld lists the pallet, and re-receiving it closes the order', async () => {
    const p = await storedPallet(f, 0, f.reserve[4]!.id, 80n);
    const first = await rereceive(p.code, [{ skuIdx: 0, qty: 70 }]);
    expect((await picker.post(`/requests/${first.task_id}/recount`, { reason: 'no' })).status).toBe(403);
    const again = await sup.post(`/requests/${first.task_id}/recount`, { reason: 'la cifra es de hace semanas' });
    expect(again.status, JSON.stringify(again.body)).toBe(200);
    expect(again.body).toMatchObject({ status: 'REJECTED', lpn: p.code, why: null });
    expect(again.body.recount_task_id).toBeTruthy();
    expect(await qtyOf(p.code, 0)).toBe(80n);
    // asking twice does not duplicate the order
    const dup = await sup.post('/requests/recount-orders', { lpn_code: p.code, reason: 'otra vez' });
    expect(dup.body).toMatchObject({ created: false, task_id: again.body.recount_task_id });
    const orders = (await picker.get('/wm/recount-orders')).body.orders as { lpn: string; location: string; purpose: string }[];
    expect(orders.find((o) => o.lpn === p.code)).toMatchObject({ location: f.reserve[4]!.code, purpose: 'la cifra es de hace semanas' });
    expect((await picker.get('/wm/pending')).body.recount_orders).toBeGreaterThanOrEqual(1);
    // not a request waiting for the office
    expect(((await sup.get('/requests')).body.requests as { lpn: string }[]).some((x) => x.lpn === p.code)).toBe(false);
    const r = await rereceive(p.code, [{ skuIdx: 0, qty: 77 }], 'contada hoy');
    expect(((await picker.get('/wm/recount-orders')).body.orders as { lpn: string }[]).some((o) => o.lpn === p.code)).toBe(false);
    expect((await sql<{ status: string }>(`SELECT status FROM count_tasks WHERE id = $1::uuid`, [again.body.recount_task_id]))[0]!.status).toBe('CLOSED');
    const ok = await sup.post(`/requests/${r.task_id}/decide`, { decision: 'APPROVE', reason: 'revisado en piso' });
    expect(ok.body, JSON.stringify(ok.body)).toMatchObject({ status: 'APPROVED', adjusted: 1 });
    expect(await qtyOf(p.code, 0)).toBe(77n);
    await expectReconciled();
  });

  it('a request for a pallet that no longer exists is only rejected; an open count can be cancelled', async () => {
    const p = await storedPallet(f, 0, f.reserve[5]!.id, 12n);
    const first = await rereceive(p.code, [{ skuIdx: 0, qty: 10 }]);
    const out = await sup.post('/inventory/adjust', { lpn_code: p.code, sku_code: f.skus[0]!.code, direction: 'OUT', qty: 12, uom_code: 'PIECE', reason: 'tarima inexistente' }, idem());
    expect(out.status, JSON.stringify(out.body)).toBe(201);
    await getDb().lpns.update({ where: { id: p.id }, data: { status: 'CONSUMED' } });
    const again = await sup.post(`/requests/${first.task_id}/recount`, { reason: 'ya no está' });
    expect(again.body, JSON.stringify(again.body)).toMatchObject({ status: 'REJECTED', recount_task_id: null });
    expect(again.body.why).toContain('CONSUMED');
    const t = await sup.post('/counts', { count_type: 'LOCATION', location_barcodes: [f.reserve[5]!.barcode], is_blind: true });
    expect(t.status, JSON.stringify(t.body)).toBe(201);
    expect((await picker.post(`/counts/${t.body.id}/cancel`, { reason: 'no' })).status).toBe(403);
    const c = await sup.post(`/counts/${t.body.id}/cancel`, { reason: 'se creó por error' });
    expect(c.body, JSON.stringify(c.body)).toMatchObject({ status: 'CANCELLED' });
    expect((await sup.post(`/counts/${t.body.id}/cancel`, { reason: 'otra vez' })).body.error).toBe('TASK_STATUS');
  });
});
