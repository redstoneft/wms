// Second stage of picking: the picker confirms on the handheld that a picked order left the warehouse.
// Ships exactly what was picked from the order's own pallets; the office can make a user answer for every picked order.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeApp, expectReconciled, idem, makeFixture, skuTotal, sql, storedPallet, userWithRoles, type Client, type Fixture } from '../helpers.js';

let sup: Client;
let picker: Client;
let other: Client;
let fork: Client;
let f: Fixture;
beforeAll(async () => {
  sup = await userWithRoles('shsup', ['SUPERVISOR']);
  picker = await userWithRoles('shpick', ['PICKER']);
  other = await userWithRoles('shpick2', ['PICKER']);
  fork = await userWithRoles('shfork', ['FORKLIFT']);
  f = await makeFixture({ skus: 2, reserveBays: 8, levels: 1 });
});
afterAll(closeApp);

/** an order for `required` pieces with a pallet of `onHand`: picked completely when there is enough, short otherwise */
async function pickedOrder(locationIdx: number, required: number, onHand: bigint, tag: string) {
  const src = f.reserve[locationIdx]!;
  const pallet = await storedPallet(f, 0, src.id, onHand);
  const o = await sup.post('/orders', { order_number: `SH-${f.tag}-${tag}`, customer_code: f.customer.code, lines: [{ sku_code: f.skus[0]!.code, qty: required, uom_code: 'PIECE' }] });
  expect(o.status, JSON.stringify(o.body)).toBe(201);
  await sup.post(`/orders/${o.body.id}/accept`);
  const al = await sup.post('/orders/allocate', { order_id: o.body.id, allow_partial: true, strategy: 'FINISH_PALLET' });
  expect(al.status, JSON.stringify(al.body)).toBe(200);
  const t = await sup.post('/picking/tasks', { order_id: o.body.id });
  expect(t.body.task?.id, JSON.stringify(t.body)).toBeTruthy();
  const v = await picker.post(`/picking/tasks/${t.body.task.id}/start`);
  const line = v.body.lines[0];
  const take = BigInt(required) < onHand ? BigInt(required) : onHand;
  expect((await picker.post('/picking/scan', { pick_task_id: t.body.task.id, line_id: line.id, step: 'LOCATION', scanned: src.barcode }, idem())).status).toBe(200);
  expect((await picker.post('/picking/scan', { pick_task_id: t.body.task.id, line_id: line.id, step: 'LPN', scanned: pallet.code }, idem())).status).toBe(200);
  const q = await picker.post('/picking/scan', { pick_task_id: t.body.task.id, line_id: line.id, step: 'QTY', qty: take.toString(), uom_code: 'PIECE' }, idem());
  expect(q.status, JSON.stringify(q.body)).toBe(200);
  return { id: o.body.id as string, number: `SH-${f.tag}-${tag}`, pallet, picked: take };
}
const statusOf = async (id: string) => (await sup.get(`/orders/${id}`)).body.status as string;
// the order-line counters (picked / loaded) must stay backed by ledger movements of that order
const lineDiffs = async (id: string) => {
  const number = (await sup.get(`/orders/${id}`)).body.order_number as string;
  const rec = await sup.get('/inventory/reconcile');
  return (rec.body.order_line_discrepancies as { order_number: string }[]).filter((d) => d.order_number === number);
};

describe('ship confirmation on the handheld', () => {
  it('a picked order is listed; confirming ships what was picked from its own pallet, once', async () => {
    const o = await pickedOrder(0, 120, 120n, 'A');
    expect(await statusOf(o.id)).toBe('PICKED');
    expect((await fork.get('/wm/ship')).status).toBe(403);
    const before = await skuTotal(f.skus[0]!.id);
    const list = await picker.get(`/wm/ship?q=${f.tag}`);
    expect(list.status, JSON.stringify(list.body)).toBe(200);
    const row = list.body.orders.find((x: { id: string }) => x.id === o.id);
    expect(row).toMatchObject({ order_number: o.number, picked: '120', required: '120', pallets: 1, review_mine: false });
    const d = await picker.get(`/wm/ship/${o.id}`);
    expect(d.body.lines[0]).toMatchObject({ sku: f.skus[0]!.code, required: '120', picked: '120' });
    expect(d.body.pallets[0]).toMatchObject({ lpn: o.pallet.code, pieces: '120' });

    const key = idem();
    const ok = await picker.post('/wm/ship/confirm', { order_id: o.id }, key);
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body).toMatchObject({ status: 'SHIPPED', pieces: '120', pallets: 1, missing: [] });
    // the retry of the same tap is a replay, a second tap is refused: nothing ships twice
    const replay = await picker.post('/wm/ship/confirm', { order_id: o.id }, key);
    expect(replay.headers['idempotent-replayed']).toBe('true');
    expect((await picker.post('/wm/ship/confirm', { order_id: o.id }, idem())).body.error).toBe('ALREADY_SHIPPED');
    expect(await statusOf(o.id)).toBe('SHIPPED');
    expect(await skuTotal(f.skus[0]!.id)).toBe(before - 120n);
    const mv = await sql<{ n: bigint; q: bigint; st: string }>(`SELECT count(*)::bigint AS n, sum(qty)::bigint AS q, min(from_status) AS st FROM inventory_movements WHERE movement_type = 'SHIP' AND order_id = $1::uuid`, [o.id]);
    expect(mv[0]).toMatchObject({ n: 1n, q: 120n, st: 'PICKING' });
    const row2 = await sql<{ shipped_at: Date | null; lpn_status: string }>(`SELECT o.shipped_at, (SELECT status FROM lpns WHERE id = $2::uuid) AS lpn_status FROM orders o WHERE o.id = $1::uuid`, [o.id, o.pallet.id]);
    expect(row2[0]!.shipped_at).toBeTruthy();
    expect(row2[0]!.lpn_status).toBe('SHIPPED');
    expect(await lineDiffs(o.id)).toEqual([]);
    expect((await picker.get(`/wm/ship?q=${f.tag}`)).body.orders.some((x: { id: string }) => x.id === o.id)).toBe(false);
    await expectReconciled();
  });

  it('short order: only the picked pieces leave, nothing is taken from other pallets, the shortage stays on the order', async () => {
    const spare = await storedPallet(f, 0, f.reserve[7]!.id, 500n); // stock the order was never given
    const o = await pickedOrder(1, 100, 60n, 'B');
    // the rest of the plan is closed short so the order is PICKED with 60 of 100
    const open = await sql<{ id: string; task: string }>(`SELECT l.id, l.pick_task_id AS task FROM pick_task_lines l JOIN pick_tasks t ON t.id = l.pick_task_id WHERE t.order_id = $1::uuid AND l.status IN ('PENDING','IN_PROGRESS')`, [o.id]);
    for (const l of open) expect((await picker.post('/picking/short', { pick_task_id: l.task, line_id: l.id, reason: 'no hay más' }, idem())).status).toBeLessThan(500);
    if ((await statusOf(o.id)) !== 'PICKED') {
      // the allocator may have planned the spare pallet: release what was never picked so the order closes with its shortage
      await sql(`UPDATE pick_task_lines SET status = 'CANCELLED' WHERE pick_task_id IN (SELECT id FROM pick_tasks WHERE order_id = $1::uuid) AND status IN ('PENDING','IN_PROGRESS')`, [o.id]);
      await sql(`UPDATE pick_tasks SET status = 'COMPLETED', completed_at = now() WHERE order_id = $1::uuid AND status IN ('PENDING','IN_PROGRESS')`, [o.id]);
      await sql(`UPDATE allocations SET status = 'RELEASED' WHERE status = 'ACTIVE' AND order_line_id IN (SELECT id FROM order_lines WHERE order_id = $1::uuid)`, [o.id]);
      await sql(`UPDATE order_lines SET allocated_qty = 0 WHERE order_id = $1::uuid`, [o.id]);
      await sql(`UPDATE orders SET status = 'PICKED' WHERE id = $1::uuid`, [o.id]);
    }
    // the office had asked to count this outbound pallet: once it ships, that order to count is closed
    const asked = await sup.post('/requests/recount-orders', { lpn_code: o.pallet.code, reason: 'revisar antes de que salga' });
    expect(asked.status, JSON.stringify(asked.body)).toBe(201);
    const listed = async () => ((await picker.get('/wm/recount-orders')).body.orders as { lpn: string }[]).some((x) => x.lpn === o.pallet.code);
    expect(await listed()).toBe(true);
    const ok = await picker.post('/wm/ship/confirm', { order_id: o.id, note: 'salió con lo que había' }, idem());
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body).toMatchObject({ status: 'SHIPPED', pieces: '60', missing: [{ sku: f.skus[0]!.code, qty: '40' }] });
    expect((await sql<{ q: bigint }>(`SELECT COALESCE(sum(qty),0)::bigint AS q FROM inventory_balances WHERE lpn_id = $1::uuid`, [spare.id]))[0]!.q).toBe(500n);
    const line = await sql<{ required_qty: bigint; picked_qty: bigint; allocated_qty: bigint }>(`SELECT required_qty, picked_qty, allocated_qty FROM order_lines WHERE order_id = $1::uuid`, [o.id]);
    expect(line[0]).toMatchObject({ required_qty: 100n, picked_qty: 60n, allocated_qty: 0n });
    const notes = (await sql<{ notes: string }>(`SELECT notes FROM orders WHERE id = $1::uuid`, [o.id]))[0]!.notes;
    expect(notes).toContain('EMBARCADO');
    expect(notes).toContain('faltante');
    expect(await listed()).toBe(false);
    expect((await sql<{ status: string }>(`SELECT status FROM count_tasks WHERE id = $1::uuid`, [asked.body.task_id]))[0]!.status).toBe('CLOSED');
    expect(await lineDiffs(o.id)).toEqual([]);
    await expectReconciled();
  });

  it('an order that is not picked yet, or whose pallets do not match what was picked, is refused', async () => {
    const o = await sup.post('/orders', { order_number: `SH-${f.tag}-C`, customer_code: f.customer.code, lines: [{ sku_code: f.skus[0]!.code, qty: 5, uom_code: 'PIECE' }] });
    await sup.post(`/orders/${o.body.id}/accept`);
    expect((await picker.post('/wm/ship/confirm', { order_id: o.body.id }, idem())).body.error).toBe('ORDER_STATUS');
    const p = await pickedOrder(2, 30, 30n, 'D');
    await sql(`UPDATE order_lines SET picked_qty = 29 WHERE order_id = $1::uuid`, [p.id]);
    const bad = await picker.post('/wm/ship/confirm', { order_id: p.id }, idem());
    expect(bad.status).toBe(422);
    expect(bad.body.error).toBe('PICKED_MISMATCH');
    expect(await statusOf(p.id)).toBe('PICKED');
    await sql(`UPDATE order_lines SET picked_qty = 30 WHERE order_id = $1::uuid`, [p.id]);
    expect((await picker.post('/wm/ship/confirm', { order_id: p.id }, idem())).body.status).toBe('SHIPPED');
    await expectReconciled();
  });

  it('review: the user the office names must answer every picked order; "not yet" and "shipped" both clear it', async () => {
    const a = await pickedOrder(3, 10, 10n, 'E');
    const b = await pickedOrder(4, 20, 20n, 'F');
    expect((await picker.post('/orders/ship-review', { username: picker.username })).status).toBe(403);
    expect((await sup.post('/orders/ship-review', { username: fork.username })).status).toBe(403); // a forklift cannot confirm shipments
    const req = await sup.post('/orders/ship-review', { username: picker.username, order_ids: [a.id, b.id] });
    expect(req.status, JSON.stringify(req.body)).toBe(200);
    expect(req.body).toMatchObject({ username: picker.username, requested: 2 });
    expect((await picker.get('/wm/pending')).body.ship_review).toBe(2);
    expect((await other.get('/wm/pending')).body.ship_review).toBe(0); // only the named user is held
    expect((await fork.get('/wm/pending')).body).toMatchObject({ ship_review: 0, to_ship: 0 });
    const list = (await picker.get(`/wm/ship?q=${f.tag}`)).body;
    expect(list.review_pending).toBe(2);
    expect(list.orders.slice(0, 2).every((x: { review_mine: boolean }) => x.review_mine)).toBe(true);

    const no = await picker.post('/wm/ship/not-yet', { order_id: a.id });
    expect(no.status, JSON.stringify(no.body)).toBe(200);
    expect(no.body.answer).toBe('NOT_YET');
    expect(await statusOf(a.id)).toBe('PICKED');
    expect((await picker.get('/wm/pending')).body.ship_review).toBe(1);
    expect((await picker.post('/wm/ship/confirm', { order_id: b.id }, idem())).body.status).toBe('SHIPPED');
    expect((await picker.get('/wm/pending')).body.ship_review).toBe(0);
    const rows = await sql<{ id: string; ship_review_answer: string }>(`SELECT id, ship_review_answer FROM orders WHERE id = ANY($1::uuid[])`, [[a.id, b.id]]);
    expect(rows.find((r) => r.id === a.id)!.ship_review_answer).toBe('NOT_YET');
    expect(rows.find((r) => r.id === b.id)!.ship_review_answer).toBe('SHIPPED');
    // the order still here can be shipped later, by any picker
    expect((await other.post('/wm/ship/confirm', { order_id: a.id }, idem())).body.status).toBe('SHIPPED');
    await expectReconciled();
  });
});
