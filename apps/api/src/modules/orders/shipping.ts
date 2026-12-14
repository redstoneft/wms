// Second stage of picking: the order is picked and sits on its outbound pallets until somebody confirms on the handheld
// that it LEFT the warehouse. Confirming ships exactly what was picked, from the order's own pallets (never from other
// stock); what was required and never picked stays recorded as a shortage on the order lines.
// The office can also make a user answer, order by order, which picked orders already left: until they do, the handheld
// shows them nothing else (see /wm/pending and the gate in the web app).
import { permissionsForRoles, type Role } from '@wms/shared';
import type { Tx } from '../../db.js';
import { ForbiddenError, NotFoundError, RuleError } from '../../errors.js';
import { audit } from '../../lib/audit.js';
import type { ActorContext } from '../../lib/context.js';
import { lockBalances, lockLpn, removeInventory } from '../../inventory/ledger.js';
import { closeRecountOrders } from '../requests/service.js';
import { lockOrder } from './service.js';

/** Picked and still in the building. */
export const AWAITING_SHIPMENT = ['PICKED', 'STAGED', 'VERIFIED'];

export async function ordersAwaitingShipment(tx: Tx, ctx: ActorContext, opts: { q?: string } = {}) {
  const like = opts.q?.trim() ? `%${opts.q.trim().replace(/[%_\\]/g, (c) => `\\${c}`)}%` : null;
  const rows = await tx.$queryRaw<
    { id: string; order_number: string; status: string; customer: string; destination: string | null; picked: bigint; required: bigint; pallets: bigint; locations: string | null; picked_at: Date | null; picker: string | null; review_mine: boolean; answer: string | null; answered_at: Date | null }[]
  >`
    SELECT o.id, o.order_number, o.status, c.name AS customer, o.destination,
           (SELECT COALESCE(sum(l.picked_qty), 0) FROM order_lines l WHERE l.order_id = o.id)::bigint AS picked,
           (SELECT COALESCE(sum(l.required_qty), 0) FROM order_lines l WHERE l.order_id = o.id)::bigint AS required,
           (SELECT count(*) FROM lpns p WHERE p.order_id = o.id AND p.status IN ('PICKING','STAGED','LOADED'))::bigint AS pallets,
           (SELECT string_agg(DISTINCT loc.code, ', ' ORDER BY loc.code) FROM lpns p JOIN locations loc ON loc.id = p.current_location_id WHERE p.order_id = o.id AND p.status IN ('PICKING','STAGED','LOADED')) AS locations,
           (SELECT max(t.completed_at) FROM pick_tasks t WHERE t.order_id = o.id) AS picked_at,
           u.full_name AS picker,
           (o.ship_review_user_id IS NOT DISTINCT FROM ${ctx.userId}::uuid AND o.ship_review_answer IS NULL) AS review_mine,
           o.ship_review_answer AS answer, o.ship_review_answered_at AS answered_at
      FROM orders o JOIN customers c ON c.id = o.customer_id LEFT JOIN users u ON u.id = o.picker_id
     WHERE o.status = ANY(${AWAITING_SHIPMENT}) AND o.shipment_id IS NULL
       AND (${like}::text IS NULL OR o.order_number ILIKE ${like} OR c.name ILIKE ${like})
     ORDER BY (o.ship_review_user_id IS NOT DISTINCT FROM ${ctx.userId}::uuid AND o.ship_review_answer IS NULL) DESC, (SELECT max(t.completed_at) FROM pick_tasks t WHERE t.order_id = o.id) ASC NULLS FIRST, o.order_number
     LIMIT 500`;
  const orders = rows.map((r) => ({
    id: r.id,
    order_number: r.order_number,
    status: r.status,
    customer: r.customer,
    destination: r.destination,
    picked: r.picked.toString(),
    required: r.required.toString(),
    pallets: Number(r.pallets),
    locations: r.locations,
    picked_at: r.picked_at,
    picker: r.picker,
    review_mine: r.review_mine,
    answer: r.answer,
    answered_at: r.answered_at,
  }));
  const totals = await shipCounters(tx, ctx.userId);
  return { orders, total: totals.to_ship, review_pending: totals.ship_review };
}

/** Lines and outbound pallets of one order, for the confirmation screen. */
export async function shipDetail(tx: Tx, orderId: string) {
  const o = await tx.orders.findUnique({ where: { id: orderId }, select: { id: true, order_number: true, status: true, destination: true, customer: { select: { name: true } } } });
  if (!o) throw new NotFoundError('order', orderId);
  const lines = await tx.$queryRaw<{ sku: string; description: string; required: bigint; picked: bigint }[]>`
    SELECT s.code AS sku, s.description, l.required_qty AS required, l.picked_qty AS picked FROM order_lines l JOIN skus s ON s.id = l.sku_id WHERE l.order_id = ${orderId}::uuid ORDER BY l.line_no`;
  const pallets = await tx.$queryRaw<{ lpn: string; location: string | null; pieces: bigint }[]>`
    SELECT p.code AS lpn, loc.code AS location, (SELECT COALESCE(sum(b.qty), 0) FROM inventory_balances b WHERE b.lpn_id = p.id AND b.status IN ('PICKING','STAGING','LOADED'))::bigint AS pieces
      FROM lpns p LEFT JOIN locations loc ON loc.id = p.current_location_id WHERE p.order_id = ${orderId}::uuid AND p.status IN ('PICKING','STAGED','LOADED') ORDER BY p.code`;
  return {
    id: o.id,
    order_number: o.order_number,
    status: o.status,
    customer: o.customer.name,
    destination: o.destination,
    lines: lines.map((l) => ({ sku: l.sku, description: l.description, required: l.required.toString(), picked: l.picked.toString() })),
    pallets: pallets.map((p) => ({ lpn: p.lpn, location: p.location, pieces: p.pieces.toString() })),
  };
}

/**
 * "Ya fue embarcado": everything the order holds on its outbound pallets leaves as SHIP and the order closes as SHIPPED.
 * Nothing is taken from any other pallet. If the pallets do not hold exactly what the lines say was picked the
 * confirmation is refused (the office must look at it): the system never ships a figure nobody counted.
 */
export async function confirmShipped(tx: Tx, ctx: ActorContext, input: { order_id: string; note?: string }) {
  const o = await lockOrder(tx, input.order_id);
  if (o.status === 'SHIPPED') throw new RuleError('ALREADY_SHIPPED', `El pedido ${o.order_number} ya estaba marcado como embarcado`);
  if (!AWAITING_SHIPMENT.includes(o.status)) throw new RuleError('ORDER_STATUS', `El pedido ${o.order_number} está ${o.status}: solo se marca como embarcado cuando ya está surtido`);
  if (o.shipment_id) throw new RuleError('ORDER_IN_SHIPMENT', `El pedido ${o.order_number} está en un embarque: sale cuando se libera el embarque`);
  const openTasks = await tx.pick_tasks.count({ where: { order_id: o.id, status: { in: ['PENDING', 'IN_PROGRESS'] } } });
  if (openTasks) throw new RuleError('PICK_OPEN', `El pedido ${o.order_number} todavía tiene una tarea de surtido abierta: termínala primero`);
  const lines = await tx.order_lines.findMany({ where: { order_id: o.id }, include: { sku: { select: { code: true } } }, orderBy: { line_no: 'asc' } });
  const own = await tx.lpns.findMany({ where: { order_id: o.id, status: { in: ['PICKING', 'STAGED', 'LOADED'] } }, orderBy: { code: 'asc' } });
  // what the pallets really hold, per product, against what the lines say was picked
  const onPallets = new Map<string, bigint>();
  const toShip: { lpnId: string; skuId: string; qty: bigint; status: 'PICKING' | 'STAGING' | 'LOADED' }[] = [];
  for (const l of own) {
    for (const b of (await lockBalances(tx, l.id)).filter((x) => x.qty > 0n && ['PICKING', 'STAGING', 'LOADED'].includes(x.status))) {
      onPallets.set(b.sku_id, (onPallets.get(b.sku_id) ?? 0n) + b.qty);
      toShip.push({ lpnId: l.id, skuId: b.sku_id, qty: b.qty, status: b.status as 'PICKING' | 'STAGING' | 'LOADED' });
    }
  }
  const picked = new Map<string, bigint>();
  for (const l of lines) picked.set(l.sku_id, (picked.get(l.sku_id) ?? 0n) + l.picked_qty);
  const codeOf = (skuId: string) => lines.find((l) => l.sku_id === skuId)?.sku.code ?? skuId;
  const off = [...new Set([...onPallets.keys(), ...picked.keys()])].filter((id) => (onPallets.get(id) ?? 0n) !== (picked.get(id) ?? 0n));
  if (off.length) {
    throw new RuleError('PICKED_MISMATCH', `Lo surtido del pedido ${o.order_number} no coincide con sus tarimas de salida; avisa a oficina antes de embarcarlo`, {
      reasons: off.map((id) => `${codeOf(id)}: surtido ${picked.get(id) ?? 0n} · en tarimas ${onPallets.get(id) ?? 0n}`),
    });
  }
  if (!toShip.length) throw new RuleError('NOTHING_PICKED', `El pedido ${o.order_number} no tiene nada surtido que embarcar`);
  const note = input.note?.trim() || null;
  const shipped: { lpn: string; sku: string; qty: string }[] = [];
  let pieces = 0n;
  for (const s of toShip) {
    const lpn = await lockLpn(tx, s.lpnId);
    await removeInventory(tx, ctx, { movement_type: 'SHIP', from_lpn: lpn, sku_id: s.skuId, qty: s.qty, status: s.status, order_id: o.id, reference_type: 'order_ship_confirm', reference_id: o.id, reason: 'Embarque confirmado en handheld', note: note ?? undefined });
    const left = await tx.inventory_balances.count({ where: { lpn_id: lpn.id, qty: { gt: 0n } } });
    if (left === 0) {
      await tx.lpns.update({ where: { id: lpn.id }, data: { status: 'SHIPPED', version: { increment: 1 } } });
      // nothing left to count on a pallet that has gone
      await closeRecountOrders(tx, ctx, { id: lpn.id, code: lpn.code }, `la tarima salió con el pedido ${o.order_number}`);
    }
    shipped.push({ lpn: lpn.code, sku: codeOf(s.skuId), qty: s.qty.toString() });
    pieces += s.qty;
  }
  const missing: { sku: string; qty: string }[] = [];
  for (const l of lines) {
    await tx.order_lines.update({ where: { id: l.id }, data: { verified_qty: l.picked_qty, loaded_qty: l.picked_qty, allocated_qty: 0n } });
    if (l.picked_qty < l.required_qty) missing.push({ sku: l.sku.code, qty: (l.required_qty - l.picked_qty).toString() });
  }
  await tx.allocations.updateMany({ where: { order_line: { order_id: o.id }, status: 'ACTIVE' }, data: { status: 'RELEASED' } });
  await tx.staging_assignments.updateMany({ where: { order_id: o.id, released_at: null }, data: { released_at: new Date() } });
  await tx.verifications.updateMany({ where: { order_id: o.id, status: 'IN_PROGRESS' }, data: { status: 'CANCELLED', completed_at: new Date() } });
  const prev = await tx.orders.findUniqueOrThrow({ where: { id: o.id }, select: { notes: true, ship_review_user_id: true } });
  const now = new Date();
  const tag = `[EMBARCADO] confirmado por ${ctx.username}${missing.length ? ` · con faltante: ${missing.map((m) => `${m.sku} ${m.qty}`).join(', ')}` : ''}${note ? ` · ${note}` : ''}`;
  await tx.orders.update({
    where: { id: o.id },
    data: { status: 'SHIPPED', shipped_at: now, shipped_by: ctx.userId, version: { increment: 1 }, notes: [prev.notes, tag].filter(Boolean).join('\n'), ...(prev.ship_review_user_id ? { ship_review_answer: 'SHIPPED', ship_review_answered_at: now } : {}) },
  });
  await audit(tx, ctx, { action: 'order.ship_confirmed', entity_type: 'order', entity_id: o.id, before: { status: o.status }, after: { status: 'SHIPPED', shipped, missing, pieces: pieces.toString() }, reason: note ?? 'Embarque confirmado en handheld' });
  return { order_id: o.id, order_number: o.order_number, status: 'SHIPPED', pallets: own.length, pieces: pieces.toString(), missing };
}

/** "Aún no": the order is still in the building. Nothing moves; the answer and the moment are kept. */
export async function markNotShipped(tx: Tx, ctx: ActorContext, input: { order_id: string; note?: string }) {
  const o = await lockOrder(tx, input.order_id);
  if (!AWAITING_SHIPMENT.includes(o.status)) throw new RuleError('ORDER_STATUS', `El pedido ${o.order_number} está ${o.status}`);
  await tx.orders.update({ where: { id: o.id }, data: { ship_review_answer: 'NOT_YET', ship_review_answered_at: new Date() } });
  await audit(tx, ctx, { action: 'order.ship_not_yet', entity_type: 'order', entity_id: o.id, after: { status: o.status }, reason: input.note?.trim() || 'Sigue en el almacén' });
  return { order_id: o.id, order_number: o.order_number, status: o.status, answer: 'NOT_YET' };
}

/**
 * The office makes a user say, order by order, which picked orders already left. Until every one is answered that
 * user's handheld shows only that list.
 */
export async function requestShipReview(tx: Tx, ctx: ActorContext, input: { username: string; order_ids?: string[] }) {
  const user = await tx.users.findUnique({ where: { username: input.username.trim().toLowerCase() }, include: { user_roles: { include: { role: true } } } });
  if (!user || !user.is_active) throw new NotFoundError('user', input.username);
  const perms = permissionsForRoles(user.user_roles.map((r) => r.role.code as Role));
  if (!perms.has('orders.confirm_shipped')) throw new ForbiddenError(`${user.username} no puede confirmar embarques (su rol no tiene orders.confirm_shipped)`);
  const ids = input.order_ids?.length ? input.order_ids : null;
  const rows = await tx.$queryRaw<{ id: string; order_number: string }[]>`
    UPDATE orders SET ship_review_user_id = ${user.id}::uuid, ship_review_requested_at = now(), ship_review_answer = NULL, ship_review_answered_at = NULL
     WHERE status = ANY(${AWAITING_SHIPMENT}) AND shipment_id IS NULL AND (${ids === null} OR id = ANY(${ids ?? []}::uuid[]))
     RETURNING id, order_number`;
  await audit(tx, ctx, { action: 'order.ship_review_requested', entity_type: 'user', entity_id: user.id, after: { username: user.username, orders: rows.length, order_numbers: rows.map((r) => r.order_number).slice(0, 200) } });
  return { username: user.username, requested: rows.length };
}

/** What blocks or waits for this user on the handheld (home badges and the gate). */
export async function shipCounters(tx: Tx, userId: string): Promise<{ to_ship: number; ship_review: number }> {
  const r = await tx.$queryRaw<{ to_ship: bigint; review: bigint }[]>`
    SELECT count(*)::bigint AS to_ship, count(*) FILTER (WHERE ship_review_user_id = ${userId}::uuid AND ship_review_answer IS NULL)::bigint AS review
      FROM orders WHERE status = ANY(${AWAITING_SHIPMENT}) AND shipment_id IS NULL`;
  return { to_ship: Number(r[0]?.to_ship ?? 0n), ship_review: Number(r[0]?.review ?? 0n) };
}
