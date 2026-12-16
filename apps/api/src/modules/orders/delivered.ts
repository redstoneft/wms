// An order that physically left but could not be picked in the system (typically: it was captured with a clave that had
// no stock, later joined to the product that does). The office registers, pallet by pallet, where the delivered pieces
// came from — the pallets a count found short. Each entry goes through the normal pick (same ledger path as the
// handheld, outbound pallet included); the order is then confirmed as shipped with the ordinary "Embarcar" step.
// Nothing is adjusted and required quantities never change here.
import type { Tx } from '../../db.js';
import { ForbiddenError, RuleError } from '../../errors.js';
import { audit } from '../../lib/audit.js';
import type { ActorContext } from '../../lib/context.js';
import { getSkuByCode } from '../../lib/lookup.js';
import { getBalance, lockLpnByCode } from '../../inventory/ledger.js';
import { assignStaging, pickScan } from '../picking/service.js';
import { lockOrder } from './service.js';

export interface DeliveredPick {
  sku_code: string;
  lpn_code: string;
  qty: bigint;
}

export async function registerDeliveredPicks(tx: Tx, ctx: ActorContext, input: { order_id: string; reason: string; picks: DeliveredPick[] }) {
  if (!ctx.permissions.has('picking.assign') || !ctx.permissions.has('orders.manage')) throw new ForbiddenError('Registering picks of a delivered order requires picking.assign and orders.manage');
  const o = await lockOrder(tx, input.order_id);
  if (!['ACCEPTED', 'ALLOCATED', 'PARTIALLY_ALLOCATED', 'PICKED'].includes(o.status)) throw new RuleError('ORDER_STATUS', `El pedido ${o.order_number} está ${o.status}: no se le puede registrar surtido`);
  if (o.shipment_id) throw new RuleError('ORDER_IN_SHIPMENT', `El pedido ${o.order_number} está en un embarque`);
  if (await tx.pick_tasks.count({ where: { order_id: o.id, status: { in: ['PENDING', 'IN_PROGRESS'] } } })) throw new RuleError('PICK_OPEN', `El pedido ${o.order_number} tiene una tarea de surtido abierta: termínala o ciérrala primero`);

  // lines captured with a clave that was later joined to another product follow the product (same goods, nothing picked yet)
  const repointed: { from: string; to: string }[] = [];
  const stale = await tx.order_lines.findMany({ where: { order_id: o.id, sku: { merged_into_id: { not: null } } }, include: { sku: { select: { code: true } } } });
  for (const l of stale) {
    if (l.allocated_qty !== 0n || l.picked_qty !== 0n) throw new RuleError('LINE_IN_PROCESS', `La línea ${l.sku.code} del pedido ${o.order_number} ya tiene surtido con la clave anterior`);
    const keep = await getSkuByCode(tx, l.sku.code); // follows the merge pointer
    const twin = await tx.order_lines.findFirst({ where: { order_id: o.id, sku_id: keep.id } });
    if (twin) {
      await tx.order_lines.update({ where: { id: twin.id }, data: { required_qty: { increment: l.required_qty }, uom_qty: { increment: l.uom_qty } } });
      await tx.order_lines.delete({ where: { id: l.id } });
    } else await tx.order_lines.update({ where: { id: l.id }, data: { sku_id: keep.id } });
    repointed.push({ from: l.sku.code, to: keep.code });
  }

  // every entry must fit what the order still needs of that product and what the pallet holds
  const plan: { sku_id: string; sku: string; line_id: string; lpn_code: string; qty: bigint }[] = [];
  const asked = new Map<string, bigint>();
  for (const p of input.picks) {
    if (p.qty <= 0n) throw new RuleError('INVALID_QTY', 'La cantidad debe ser mayor a cero');
    const sku = await getSkuByCode(tx, p.sku_code);
    const line = await tx.order_lines.findFirst({ where: { order_id: o.id, sku_id: sku.id } });
    if (!line) throw new RuleError('SKU_NOT_IN_ORDER', `El pedido ${o.order_number} no lleva ${sku.code}`);
    const total = (asked.get(line.id) ?? 0n) + p.qty;
    const pending = line.required_qty - line.picked_qty - line.allocated_qty;
    if (total > pending) throw new RuleError('QTY_EXCEEDED', `Al pedido ${o.order_number} solo le faltan ${pending} de ${sku.code}; se quieren registrar ${total}`);
    asked.set(line.id, total);
    plan.push({ sku_id: sku.id, sku: sku.code, line_id: line.id, lpn_code: p.lpn_code.trim().toUpperCase(), qty: p.qty });
  }

  const task = await tx.pick_tasks.create({ data: { order_id: o.id, assigned_to: ctx.userId, status: 'IN_PROGRESS', started_at: new Date(), purpose: `Surtido ya entregado: ${input.reason}`.slice(0, 500) } });
  await tx.orders.update({ where: { id: o.id }, data: { status: 'PICKING', version: { increment: 1 } } });
  // every line of the task exists before the first pick (the task closes itself when its last open line is picked)
  const taken = new Map<string, bigint>();
  const lines: { id: string; sku: string; lpn: string; qty: bigint }[] = [];
  let seq = 0;
  for (const p of plan) {
    const lpn = await lockLpnByCode(tx, p.lpn_code);
    if (lpn.status !== 'STORED' || !lpn.current_location_id) throw new RuleError('LPN_STATUS', `La tarima ${lpn.code} está ${lpn.status}: solo se surte de tarimas almacenadas`);
    const available = await getBalance(tx, lpn.id, p.sku_id, 'AVAILABLE');
    const k = `${lpn.id}:${p.sku_id}`;
    const want = (taken.get(k) ?? 0n) + p.qty;
    if (available < want) throw new RuleError('NOT_ENOUGH_ON_PALLET', `En ${lpn.code} solo hay ${available} de ${p.sku}; se quieren registrar ${want}`);
    taken.set(k, want);
    const state = await tx.$queryRaw<{ total: bigint; skus: bigint }[]>`SELECT COALESCE(sum(qty),0)::bigint AS total, count(DISTINCT sku_id)::bigint AS skus FROM inventory_balances WHERE lpn_id = ${lpn.id}::uuid AND qty > 0`;
    const alloc = await tx.allocations.create({ data: { order_line_id: p.line_id, lpn_id: lpn.id, sku_id: p.sku_id, qty: p.qty, strategy: 'MANUAL' } });
    await tx.order_lines.update({ where: { id: p.line_id }, data: { allocated_qty: { increment: p.qty } } });
    const ptl = await tx.pick_task_lines.create({
      data: { pick_task_id: task.id, order_line_id: p.line_id, allocation_id: alloc.id, sequence: ++seq, location_id: lpn.current_location_id, lpn_id: lpn.id, sku_id: p.sku_id, qty: p.qty, full_pallet: state[0]!.skus === 1n && state[0]!.total === p.qty, status: 'IN_PROGRESS', scan_step: 2, picker_id: ctx.userId },
    });
    lines.push({ id: ptl.id, sku: p.sku, lpn: lpn.code, qty: p.qty });
  }
  await assignStaging(tx, ctx, o.id);
  const done: { sku: string; lpn: string; qty: string; outbound: string | null }[] = [];
  for (const l of lines) {
    const r = await pickScan(tx, ctx, { pick_task_id: task.id, line_id: l.id, step: 'QTY', qty: l.qty, uom_code: 'PIECE' });
    done.push({ sku: l.sku, lpn: l.lpn, qty: l.qty.toString(), outbound: r?.outbound_lpn ?? null });
  }
  const after = await tx.orders.findUniqueOrThrow({ where: { id: o.id }, select: { status: true } });
  const pending = await tx.$queryRaw<{ sku: string; pending: bigint }[]>`SELECT s.code AS sku, (ol.required_qty - ol.picked_qty)::bigint AS pending FROM order_lines ol JOIN skus s ON s.id = ol.sku_id WHERE ol.order_id = ${o.id}::uuid AND ol.required_qty > ol.picked_qty ORDER BY ol.line_no`;
  await audit(tx, ctx, { action: 'order.delivered_picks_registered', entity_type: 'order', entity_id: o.id, before: { status: o.status }, after: { status: after.status, task: task.id, repointed, picks: done, pending: pending.map((p) => ({ sku: p.sku, qty: p.pending.toString() })) }, reason: input.reason });
  return { order_id: o.id, order_number: o.order_number, status: after.status, task_id: task.id, repointed, picks: done, pending: pending.map((p) => ({ sku: p.sku, qty: p.pending.toString() })) };
}
