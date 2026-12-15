// A SKU merged into another one is only a pointer: code, barcode and SAE-key lookups land on the survivor.
// Joining two claves by hand (POST /skus/merge) is only possible for a duplicate with no stock and no history; open
// purchase orders, orders nobody started and counts waiting for a decision follow the survivor.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeApp, expectReconciled, makeFixture, sql, storedPallet, userWithRoles, type Client, type Fixture } from '../helpers.js';
import { withTx } from '../../src/db.js';
import { getSkuByCode, resolveSkuBarcode } from '../../src/lib/lookup.js';
import { resolveSaeKey } from '../../src/modules/sae/sync.js';

let sup: Client;
let picker: Client;
let f: Fixture;
beforeAll(async () => {
  sup = await userWithRoles('mrgsup', ['SUPERVISOR']);
  picker = await userWithRoles('mrgpick', ['PICKER']);
  f = await makeFixture({ skus: 8, reserveBays: 6, levels: 1 });
});
afterAll(closeApp);

const merge = (from: number, into: number, reason = 'misma mercancía, dos claves') => sup.post('/skus/merge', { from_code: f.skus[from]!.code, into_code: f.skus[into]!.code, reason });
const qtyOf = async (lpnCode: string, skuIdx: number) =>
  (await sql<{ q: bigint }>(`SELECT COALESCE(sum(b.qty),0)::bigint AS q FROM inventory_balances b JOIN lpns l ON l.id = b.lpn_id WHERE l.code = $1 AND b.sku_id = $2::uuid`, [lpnCode, f.skus[skuIdx]!.id]))[0]!.q;

describe('merged SKUs', () => {
  it('code, barcode and SAE-key lookups of the merged SKU answer with the survivor; orders use the survivor', async () => {
    const dup = f.skus[1]!;
    const keep = f.skus[0]!;
    await sql(`UPDATE skus SET merged_into_id = '${keep.id}', is_active = false WHERE id = '${dup.id}'`);
    await sql(`INSERT INTO sku_barcodes (sku_id, uom_code, barcode) VALUES ('${dup.id}', 'PIECE', 'KEY-${dup.code}') ON CONFLICT DO NOTHING`);
    await withTx(async (tx) => {
      expect((await getSkuByCode(tx, dup.code)).id).toBe(keep.id);
      expect((await resolveSkuBarcode(tx, dup.case_barcode)).sku.id).toBe(keep.id);
      expect((await resolveSaeKey(tx, `KEY-${dup.code}`))?.id).toBe(keep.id);
    });
    // an order captured with the old code lands on the survivor
    const o = await sup.post('/orders', { order_number: `MRG-${f.tag}`, customer_code: f.customer.code, lines: [{ sku_code: dup.code, qty: 3, uom_code: 'PIECE' }] });
    expect(o.status, JSON.stringify(o.body)).toBe(201);
    const od = await sup.get(`/orders/${o.body.id}`);
    expect(od.body.lines[0].sku.code).toBe(keep.code);
  });

  it('joining by hand: the duplicate becomes a pointer, open purchase lines and not-started orders follow, orders in process are reported and left alone', async () => {
    const keep = f.skus[2]!;
    const dup = f.skus[3]!;
    // the duplicate knows a packaging level the survivor does not
    await sql(`INSERT INTO sku_uoms (sku_id, uom_code, base_qty) VALUES ($1::uuid, 'INNER', 3)`, [dup.id]);
    const po = await sql<{ id: string }>(`INSERT INTO purchase_orders (po_number, supplier_id) VALUES ($1, $2::uuid) RETURNING id`, [`PO-MRG-${f.tag}`, f.supplier.id]);
    await sql(`INSERT INTO purchase_order_lines (po_id, line_no, sku_id, ordered_qty, uom_code, uom_qty) VALUES ($1::uuid, 1, $2::uuid, 120, 'PIECE', 120), ($1::uuid, 2, $3::uuid, 60, 'PIECE', 60)`, [po[0]!.id, dup.id, keep.id]);
    const fresh = await sup.post('/orders', { order_number: `MRG-N-${f.tag}`, customer_code: f.customer.code, lines: [{ sku_code: dup.code, qty: 4, uom_code: 'PIECE' }] });
    const busy = await sup.post('/orders', { order_number: `MRG-B-${f.tag}`, customer_code: f.customer.code, lines: [{ sku_code: dup.code, qty: 5, uom_code: 'PIECE' }] });
    expect(fresh.status, JSON.stringify(fresh.body)).toBe(201);
    expect((await sup.post(`/orders/${busy.body.id}/accept`, {})).status).toBe(200);

    const denied = await picker.post('/skus/merge', { from_code: dup.code, into_code: keep.code, reason: 'no me toca' });
    expect(denied.status).toBe(403);
    const r = await merge(3, 2);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ merged: dup.code, into: keep.code, already: false, po_lines: 1, order_lines: 1, uoms_copied: ['INNER'], orders_in_process: [`MRG-B-${f.tag}`] });

    const row = (await sql<{ merged_into_id: string | null; is_active: boolean }>(`SELECT merged_into_id, is_active FROM skus WHERE id = $1::uuid`, [dup.id]))[0]!;
    expect(row).toMatchObject({ merged_into_id: keep.id, is_active: false });
    // the purchase order will be received under the survivor: 60 + 120 in one line
    const pls = await sql<{ sku_id: string; ordered_qty: bigint }>(`SELECT sku_id, ordered_qty FROM purchase_order_lines WHERE po_id = $1::uuid`, [po[0]!.id]);
    expect(pls).toEqual([{ sku_id: keep.id, ordered_qty: 180n }]);
    expect((await sup.get(`/orders/${fresh.body.id}`)).body.lines[0].sku.code).toBe(keep.code);
    expect((await sup.get(`/orders/${busy.body.id}`)).body.lines[0].sku.code).toBe(dup.code); // work in progress is never rewritten
    // scanning the duplicate's box or typing its clave lands on the survivor, with the survivor's packaging
    expect((await sup.get(`/skus/by-barcode/${dup.case_barcode}`)).body).toMatchObject({ sku: { code: keep.code }, uom_code: 'CASE' });
    expect((await sql<{ n: bigint }>(`SELECT count(*) AS n FROM sku_uoms WHERE sku_id = $1::uuid AND uom_code = 'INNER' AND base_qty = 3`, [keep.id]))[0]!.n).toBe(1n);
    const log = await sql<{ reason: string; before: { merged_sku: string } }>(`SELECT reason, before FROM audit_logs WHERE action = 'sku.merge' AND entity_id = $1 ORDER BY occurred_at DESC LIMIT 1`, [keep.id]);
    expect(log[0]).toMatchObject({ reason: 'misma mercancía, dos claves', before: { merged_sku: dup.code } });
    // idempotent
    expect((await merge(3, 2)).body).toMatchObject({ already: true });
  });

  it('refuses a duplicate that holds stock or history, different packaging, and nonsense targets', async () => {
    const keep = f.skus[2]!;
    await storedPallet(f, 4, f.reserve[0]!.id, 10n);
    const stock = await merge(4, 2);
    expect(stock.status).toBe(422);
    expect(JSON.stringify(stock.body)).toContain('SKU_HAS_HISTORY');
    await sql(`UPDATE sku_uoms SET base_qty = 12 WHERE sku_id = $1::uuid AND uom_code = 'CASE'`, [f.skus[5]!.id]);
    const uom = await merge(5, 2);
    expect(uom.status).toBe(422);
    expect(JSON.stringify(uom.body)).toContain('SKU_MERGE_UOM_MISMATCH');
    expect(JSON.stringify((await merge(2, 2)).body)).toContain('SKU_MERGE_SELF');
    expect(JSON.stringify((await merge(5, 3)).body)).toContain('SKU_MERGE_TARGET_MERGED'); // 3 was merged into 2 above
    expect((await sup.post('/skus/merge', { from_code: 'NO-EXISTE', into_code: keep.code, reason: 'prueba de clave' })).status).toBe(404);
    expect((await sql<{ n: bigint }>(`SELECT count(*) AS n FROM skus WHERE merged_into_id IS NOT NULL AND id IN ($1::uuid, $2::uuid)`, [f.skus[4]!.id, f.skus[5]!.id]))[0]!.n).toBe(0n);
  });

  it('a pallet counted with the clave on the box: after joining, the request shows ONE product with what was counted and approving it adjusts the survivor', async () => {
    const keep = 6;
    const dup = 7;
    const loc = f.reserve[1]!;
    const pallet = await storedPallet(f, keep, loc.id, 312n);
    // the operator scans the box: the system knows that clave as another product, so it reads "312 → 0" and "0 → 24"
    const r = await picker.post('/wm/lpn-recount', { lpn_code: pallet.code, purpose: 'Surtido', lines: [{ sku_code: f.skus[dup]!.code, qty: 24 }] });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const before = (await sup.get('/requests')).body.requests.find((x: { id: string }) => x.id === r.body.task_id);
    expect(before.lines).toHaveLength(2);
    const m = await merge(dup, keep);
    expect(m.body, JSON.stringify(m.body)).toMatchObject({ already: false, count_lines: 1, requests_closed: 0 });
    const after = (await sup.get('/requests')).body.requests.find((x: { id: string }) => x.id === r.body.task_id);
    expect(after.lines).toHaveLength(1);
    expect(after.lines[0]).toMatchObject({ sku: f.skus[keep]!.code, system_qty: '312', proposed_qty: '24', delta: '-288', applicable: true });
    const ok = await sup.post(`/requests/${r.body.task_id}/decide`, { decision: 'APPROVE', reason: 'contado por Melissa' });
    expect(ok.body, JSON.stringify(ok.body)).toMatchObject({ status: 'APPROVED', adjusted: 1 });
    expect(await qtyOf(pallet.code, keep)).toBe(24n);
    expect(await qtyOf(pallet.code, dup)).toBe(0n);
    await expectReconciled();
  });

  it('when what was counted under the box clave equals the system, joining the claves closes the request by itself', async () => {
    const g = await makeFixture({ skus: 2, reserveBays: 2, levels: 1 });
    const pallet = await storedPallet(g, 0, g.reserve[0]!.id, 238n);
    const r = await picker.post('/wm/lpn-recount', { lpn_code: pallet.code, purpose: 'Surtido', lines: [{ sku_code: g.skus[1]!.code, qty: 238 }] });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const m = await sup.post('/skus/merge', { from_code: g.skus[1]!.code, into_code: g.skus[0]!.code, reason: 'misma mercancía, dos claves' });
    expect(m.body, JSON.stringify(m.body)).toMatchObject({ count_lines: 1, requests_closed: 1 });
    const t = await sql<{ status: string; notes: string }>(`SELECT status, notes FROM count_tasks WHERE id = $1::uuid`, [r.body.task_id]);
    expect(t[0]!.status).toBe('CLOSED');
    expect(t[0]!.notes).toContain('son el mismo producto');
    expect((await sup.get('/requests')).body.requests.some((x: { id: string }) => x.id === r.body.task_id)).toBe(false);
    expect((await sql<{ q: bigint }>(`SELECT COALESCE(sum(qty),0)::bigint AS q FROM inventory_balances WHERE sku_id = $1::uuid`, [g.skus[0]!.id]))[0]!.q).toBe(238n);
    await expectReconciled();
  });
});
