// Two SKUs that turn out to be the same physical product (the clave printed on the box and the clave the stock was
// loaded under) are joined by hand. The duplicate is never deleted: it stays as a pointer (skus.merged_into_id), so its
// code, GTIN, barcodes and SAE key keep resolving to the surviving SKU and the SAE sync cannot bring it back as a
// separate product. Only a duplicate with no stock and no physical history can be joined; nothing in the ledger moves.
import type { Tx } from '../../db.js';
import { ForbiddenError, NotFoundError, RuleError } from '../../errors.js';
import { audit } from '../../lib/audit.js';
import type { ActorContext } from '../../lib/context.js';

const OPEN_COUNT = ['PENDING', 'IN_PROGRESS', 'RECOUNT', 'PENDING_APPROVAL'];
const sum = (a: bigint | null, b: bigint | null): bigint | null => (a === null && b === null ? null : (a ?? 0n) + (b ?? 0n));

/**
 * Counts still open (not decided yet) that list the duplicate: its figures are added to the survivor's line of the same
 * pallet, so the office sees one product with what was really counted. A request that no longer shows a difference closes.
 */
async function foldCountLines(tx: Tx, dup: { id: string; code: string }, keep: { id: string; code: string }): Promise<{ lines: number; closed: number }> {
  const ids = await tx.$queryRaw<{ id: string }[]>`SELECT DISTINCT t.id FROM count_tasks t JOIN count_lines l ON l.count_task_id = t.id
     WHERE l.sku_id = ${dup.id}::uuid AND t.status = ANY(${OPEN_COUNT}::text[])`;
  let lines = 0;
  let closed = 0;
  for (const { id } of ids) {
    const task = (await tx.$queryRaw<{ id: string; status: string; notes: string | null }[]>`SELECT id, status, notes FROM count_tasks WHERE id = ${id}::uuid FOR UPDATE`)[0]!;
    const mine = await tx.count_lines.findMany({ where: { count_task_id: id, sku_id: dup.id, status: { in: ['PENDING', 'COUNTED', 'RECOUNT', 'VARIANCE', 'MATCHED'] } } });
    for (const d of mine) {
      const twin = await tx.count_lines.findFirst({ where: { count_task_id: id, sku_id: keep.id, location_id: d.location_id, lpn_id: d.lpn_id, status: { in: ['PENDING', 'COUNTED', 'RECOUNT', 'VARIANCE', 'MATCHED'] } } });
      if (!twin) {
        await tx.count_lines.update({ where: { id: d.id }, data: { sku_id: keep.id } });
        lines++;
        continue;
      }
      const eff = (l: { final_qty: bigint | null; recount_qty: bigint | null; counted_qty: bigint | null }) => l.final_qty ?? l.recount_qty ?? l.counted_qty;
      const counted = sum(twin.counted_qty, d.counted_qty);
      const recount = twin.recount_qty !== null || d.recount_qty !== null ? (twin.recount_qty ?? twin.counted_qty ?? 0n) + (d.recount_qty ?? d.counted_qty ?? 0n) : null;
      let final = twin.final_qty !== null || d.final_qty !== null ? (eff(twin) ?? 0n) + (eff(d) ?? 0n) : null;
      const system = twin.system_qty + d.system_qty;
      const best = final ?? recount ?? counted;
      const variance = best === null ? null : best - system;
      let status = twin.status;
      if (best !== null) {
        if (variance === 0n) {
          status = 'MATCHED';
          final = best;
        } else if (task.status === 'PENDING_APPROVAL') {
          status = 'VARIANCE';
          final = best;
        } else status = task.status === 'RECOUNT' ? 'RECOUNT' : 'COUNTED';
      }
      await tx.count_lines.update({
        where: { id: twin.id },
        data: { system_qty: system, counted_qty: counted, recount_qty: recount, final_qty: final, variance, status, counted_by: twin.counted_by ?? d.counted_by, counted_at: twin.counted_at ?? d.counted_at, recounted_by: twin.recounted_by ?? d.recounted_by, recounted_at: twin.recounted_at ?? d.recounted_at },
      });
      await tx.count_lines.delete({ where: { id: d.id } });
      lines++;
    }
    if (['RECOUNT', 'PENDING_APPROVAL'].includes(task.status)) {
      const waiting = await tx.count_lines.count({ where: { count_task_id: id, status: { in: ['RECOUNT', 'VARIANCE'] } } });
      if (waiting === 0) {
        await tx.count_tasks.update({ where: { id }, data: { status: 'CLOSED', completed_at: new Date(), notes: `${task.notes ?? ''}\n[CERRADA] ${dup.code} y ${keep.code} son el mismo producto: lo contado coincide con el sistema`.trim() } });
        closed++;
      }
    }
  }
  return { lines, closed };
}

export interface MergeSkuResult {
  merged: string;
  into: string;
  already: boolean;
  po_lines: number;
  order_lines: number;
  count_lines: number;
  requests_closed: number;
  uoms_copied: string[];
  /** orders already in process that still carry the duplicate: they are corrected one by one (the merge never rewrites work in progress) */
  orders_in_process: string[];
}

export async function mergeSku(tx: Tx, ctx: ActorContext, input: { from_code: string; into_code: string; reason: string }): Promise<MergeSkuResult> {
  if (!ctx.permissions.has('masterdata.manage')) throw new ForbiddenError('Merging SKUs requires masterdata.manage');
  const fromCode = input.from_code.trim();
  const intoCode = input.into_code.trim();
  const rows = await tx.$queryRaw<{ id: string; code: string; is_active: boolean; merged_into_id: string | null }[]>`
    SELECT id, code, is_active, merged_into_id FROM skus WHERE code IN (${fromCode}, ${intoCode}) ORDER BY id FOR UPDATE`;
  const dup = rows.find((r) => r.code === fromCode);
  const keep = rows.find((r) => r.code === intoCode);
  if (!dup) throw new NotFoundError('SKU', fromCode);
  if (!keep) throw new NotFoundError('SKU', intoCode);
  if (dup.id === keep.id) throw new RuleError('SKU_MERGE_SELF', 'Una clave no se puede unir consigo misma');
  const empty: MergeSkuResult = { merged: dup.code, into: keep.code, already: true, po_lines: 0, order_lines: 0, count_lines: 0, requests_closed: 0, uoms_copied: [], orders_in_process: [] };
  if (dup.merged_into_id === keep.id) return empty;
  if (dup.merged_into_id) throw new RuleError('SKU_ALREADY_MERGED', `La clave ${dup.code} ya está unida a otro producto`);
  if (keep.merged_into_id) throw new RuleError('SKU_MERGE_TARGET_MERGED', `La clave ${keep.code} está unida a otro producto: une contra el producto que queda`);
  if (!keep.is_active) throw new RuleError('SKU_MERGE_TARGET_INACTIVE', `La clave ${keep.code} está inactiva: no puede recibir a otra`);

  // the duplicate must carry no stock and no physical history: the ledger is never rewritten
  const traces = await Promise.all([
    tx.inventory_balances.count({ where: { sku_id: dup.id, qty: { not: 0n } } }),
    tx.inventory_movements.count({ where: { sku_id: dup.id } }),
    tx.allocations.count({ where: { sku_id: dup.id } }),
    tx.pick_task_lines.count({ where: { sku_id: dup.id } }),
    tx.receipt_lines.count({ where: { sku_id: dup.id } }),
    tx.return_lines.count({ where: { sku_id: dup.id } }),
    tx.verification_lines.count({ where: { sku_id: dup.id } }),
    tx.replenishment_rules.count({ where: { sku_id: dup.id } }),
    tx.replenishment_tasks.count({ where: { sku_id: dup.id } }),
    tx.assembly_orders.count({ where: { output_sku_id: dup.id } }),
    tx.assembly_inputs.count({ where: { sku_id: dup.id } }),
    tx.damage_reports.count({ where: { sku_id: dup.id } }),
    tx.sku_kit_components.count({ where: { OR: [{ kit_sku_id: dup.id }, { component_sku_id: dup.id }] } }),
  ]);
  if (traces.some((n) => n > 0)) throw new RuleError('SKU_HAS_HISTORY', `La clave ${dup.code} tiene existencia, movimientos o documentos propios: no se puede unir a ${keep.code}. Primero hay que pasar su existencia a ${keep.code} con un conteo.`);

  // packaging: a barcode of the duplicate that means "case" must mean the same number of pieces on the survivor
  const dupUoms = await tx.sku_uoms.findMany({ where: { sku_id: dup.id } });
  const keepUoms = await tx.sku_uoms.findMany({ where: { sku_id: keep.id } });
  const uomsCopied: string[] = [];
  for (const u of dupUoms) {
    const k = keepUoms.find((x) => x.uom_code === u.uom_code);
    if (k && k.base_qty !== u.base_qty) throw new RuleError('SKU_MERGE_UOM_MISMATCH', `${dup.code} dice ${u.base_qty} piezas por ${u.uom_code} y ${keep.code} dice ${k.base_qty}: corrige el empaque antes de unir`);
    if (!k) {
      await tx.sku_uoms.create({ data: { sku_id: keep.id, uom_code: u.uom_code, base_qty: u.base_qty } });
      uomsCopied.push(u.uom_code);
    }
  }

  // purchase orders with nothing received yet will be received under the survivor
  let poLines = 0;
  const pls = await tx.purchase_order_lines.findMany({ where: { sku_id: dup.id, received_qty: 0n, po: { status: 'OPEN' } } });
  for (const l of pls) {
    const twin = await tx.purchase_order_lines.findFirst({ where: { po_id: l.po_id, sku_id: keep.id } });
    if (twin) {
      await tx.purchase_order_lines.update({ where: { id: twin.id }, data: { ordered_qty: { increment: l.ordered_qty }, uom_qty: { increment: l.uom_qty } } });
      await tx.purchase_order_lines.delete({ where: { id: l.id } });
    } else await tx.purchase_order_lines.update({ where: { id: l.id }, data: { sku_id: keep.id } });
    poLines++;
  }

  // orders nobody has started move to the survivor; orders in process are left exactly as they are and reported
  let orderLines = 0;
  const inProcess = new Set<string>();
  const ols = await tx.order_lines.findMany({ where: { sku_id: dup.id }, include: { order: { select: { status: true, order_number: true } } } });
  for (const l of ols) {
    if (['CANCELLED', 'SHIPPED'].includes(l.order.status)) continue;
    if (l.order.status !== 'IMPORTED') {
      inProcess.add(l.order.order_number);
      continue;
    }
    const twin = await tx.order_lines.findFirst({ where: { order_id: l.order_id, sku_id: keep.id } });
    if (twin) {
      await tx.order_lines.update({ where: { id: twin.id }, data: { required_qty: { increment: l.required_qty }, uom_qty: { increment: l.uom_qty } } });
      await tx.order_lines.delete({ where: { id: l.id } });
    } else await tx.order_lines.update({ where: { id: l.id }, data: { sku_id: keep.id } });
    orderLines++;
  }

  const counts = await foldCountLines(tx, dup, keep);
  // earlier duplicates that pointed at this one now point at the survivor (no chains)
  await tx.skus.updateMany({ where: { merged_into_id: dup.id }, data: { merged_into_id: keep.id } });
  await tx.skus.update({ where: { id: dup.id }, data: { merged_into_id: keep.id, is_active: false } });
  const result: MergeSkuResult = { merged: dup.code, into: keep.code, already: false, po_lines: poLines, order_lines: orderLines, count_lines: counts.lines, requests_closed: counts.closed, uoms_copied: uomsCopied, orders_in_process: [...inProcess].sort() };
  await audit(tx, ctx, {
    action: 'sku.merge',
    entity_type: 'sku',
    entity_id: keep.id,
    before: { merged_sku: dup.code, merged_sku_id: dup.id, order_lines: orderLines, po_lines: poLines, count_lines: counts.lines, orders_in_process: result.orders_in_process },
    after: { code: keep.code, pointer: true },
    reason: input.reason,
  });
  return result;
}
