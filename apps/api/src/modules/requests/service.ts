// Requests the floor staff leave for a supervisor/administrator to decide. Today: pallet re-receipts and counts with
// differences (count tasks waiting in RECOUNT or PENDING_APPROVAL). The office page lists them with the figures the
// operator captured and lets the approver apply or reject each one; nothing is adjusted without that decision.
import type { Tx } from '../../db.js';
import { ForbiddenError, NotFoundError, RuleError } from '../../errors.js';
import { audit } from '../../lib/audit.js';
import type { ActorContext } from '../../lib/context.js';
import { approveCount, createCountTask, isLpnScope, movedSince, type CountScope } from '../counts/service.js';

const RE_RECEIPT = /^Re-recepción de tarima (PLT-\d{4}-\d{8}): ?/;

export interface RequestLine {
  line_id: string;
  location: string;
  lpn: string | null;
  sku: string;
  description: string;
  /** what the system had when the operator counted */
  system_qty: string;
  /** what the operator says is really there */
  proposed_qty: string;
  delta: string;
  /** what the pallet holds right now */
  current_qty: string;
  /** false when approving would not adjust this line (the pallet moved or changed after the count) */
  applicable: boolean;
  why: string | null;
}

async function linesOf(tx: Tx, taskId: string, scope: CountScope): Promise<RequestLine[]> {
  const since = { excludeTaskId: taskId, lpnOnly: isLpnScope(scope) };
  const rows = await tx.$queryRaw<{ id: string; location_id: string; location: string; lpn_id: string | null; lpn: string | null; lpn_status: string | null; lpn_location_id: string | null; sku_id: string; sku: string; description: string; system_qty: bigint; counted_qty: bigint | null; recount_qty: bigint | null; final_qty: bigint | null; status: string; counted_at: Date | null; recounted_at: Date | null }[]>`
    SELECT l.id, l.location_id, loc.code AS location, l.lpn_id, p.code AS lpn, p.status AS lpn_status, p.current_location_id AS lpn_location_id, l.sku_id, s.code AS sku, s.description,
           l.system_qty, l.counted_qty, l.recount_qty, l.final_qty, l.status, l.counted_at, l.recounted_at
      FROM count_lines l JOIN locations loc ON loc.id = l.location_id JOIN skus s ON s.id = l.sku_id LEFT JOIN lpns p ON p.id = l.lpn_id
     WHERE l.count_task_id = ${taskId}::uuid AND l.status IN ('RECOUNT','VARIANCE')
     ORDER BY loc.code, s.code`;
  const out: RequestLine[] = [];
  for (const r of rows) {
    const proposed = r.final_qty ?? r.recount_qty ?? r.counted_qty ?? 0n;
    let current = 0n;
    if (r.lpn_id) {
      const cur = await tx.$queryRaw<{ qty: bigint }[]>`SELECT COALESCE(sum(qty), 0)::bigint AS qty FROM inventory_balances WHERE lpn_id = ${r.lpn_id}::uuid AND sku_id = ${r.sku_id}::uuid`;
      current = cur[0]?.qty ?? 0n;
    }
    const observed = r.recounted_at ?? r.counted_at;
    let why: string | null = null;
    if (r.lpn_id && r.lpn_status !== 'STORED') why = `La tarima está ${r.lpn_status}: ya no se puede ajustar`;
    else if (r.lpn_id && r.lpn_location_id !== r.location_id) why = 'La tarima ya no está en la ubicación donde se contó';
    else if (r.lpn_id && current !== r.system_qty) why = `La tarima cambió después del conteo (tenía ${r.system_qty}, hoy tiene ${current})`;
    else if (observed && (await movedSince(tx, r.lpn_id, r.location_id, observed, since))) why = 'Hubo movimientos en la tarima o en la ubicación después del conteo';
    out.push({ line_id: r.id, location: r.location, lpn: r.lpn, sku: r.sku, description: r.description, system_qty: r.system_qty.toString(), proposed_qty: proposed.toString(), delta: (proposed - r.system_qty).toString(), current_qty: current.toString(), applicable: why === null, why });
  }
  return out;
}

/** Everything waiting for a decision, newest first, plus counters of the other things that need attention in the office. */
export async function listRequests(tx: Tx) {
  const tasks = await tx.$queryRaw<{ id: string; status: string; notes: string | null; scope: CountScope; created_at: Date; username: string | null; full_name: string | null }[]>`
    SELECT t.id, t.status, t.notes, t.scope, t.created_at, u.username, u.full_name
      FROM count_tasks t LEFT JOIN users u ON u.id = t.created_by
     WHERE t.status IN ('RECOUNT','PENDING_APPROVAL') ORDER BY t.created_at DESC LIMIT 300`;
  const requests = [];
  for (const t of tasks) {
    const m = t.notes ? RE_RECEIPT.exec(t.notes) : null;
    const lines = await linesOf(tx, t.id, t.scope);
    requests.push({
      id: t.id,
      kind: m ? ('RE_RECEIPT' as const) : ('COUNT' as const),
      status: t.status,
      lpn: m?.[1] ?? null,
      purpose: m ? t.notes!.replace(RE_RECEIPT, '') : t.notes,
      requested_by: t.full_name ?? t.username,
      requested_by_username: t.username,
      created_at: t.created_at,
      lines,
      applicable: lines.length > 0 && lines.every((l) => l.applicable),
    });
  }
  const other = await tx.$queryRaw<{ incidents: bigint; receipts: bigint; returns: bigint; assemblies: bigint; recounts: bigint }[]>`
    SELECT (SELECT count(*) FROM incidents WHERE status IN ('OPEN','IN_REVIEW'))::bigint AS incidents,
           (SELECT count(*) FROM count_tasks WHERE count_type = 'LPN' AND status = 'PENDING')::bigint AS recounts,
           (SELECT count(*) FROM receipts WHERE status IN ('COMPLETED','WITH_INCIDENT'))::bigint AS receipts,
           (SELECT count(*) FROM returns WHERE status = 'INSPECTING')::bigint AS returns,
           (SELECT count(*) FROM assembly_orders WHERE status = 'IN_PROGRESS')::bigint AS assemblies`;
  const o = other[0]!;
  return { requests, pending: requests.length, other: { incidents_open: Number(o.incidents), receipts_to_close: Number(o.receipts), returns_inspecting: Number(o.returns), assemblies_open: Number(o.assemblies), recounts_ordered: Number(o.recounts) } };
}

/** Number of requests waiting (menu badge). */
export async function pendingRequests(tx: Tx): Promise<number> {
  const r = await tx.$queryRaw<{ n: bigint }[]>`SELECT count(*)::bigint AS n FROM count_tasks WHERE status IN ('RECOUNT','PENDING_APPROVAL')`;
  return Number(r[0]?.n ?? 0n);
}

/**
 * The approver decides on a request. A count still waiting for a second count (RECOUNT) is decided on the operator's
 * figures: the approver's review replaces the recount. Approval goes through the normal count approval, so a pallet
 * that moved after the count is never adjusted (the request stays open, flagged, to be rejected or counted again).
 */
export async function decideRequest(tx: Tx, ctx: ActorContext, id: string, input: { decision: 'APPROVE' | 'REJECT'; reason: string }) {
  if (!ctx.permissions.has('counts.approve')) throw new ForbiddenError('Deciding requests requires counts.approve');
  const rows = await tx.$queryRaw<{ id: string; status: string; notes: string | null }[]>`SELECT id, status, notes FROM count_tasks WHERE id = ${id}::uuid FOR UPDATE`;
  const task = rows[0];
  if (!task) throw new NotFoundError('request', id);
  if (!['RECOUNT', 'PENDING_APPROVAL'].includes(task.status)) throw new RuleError('REQUEST_STATUS', `La solicitud ya está ${task.status}`);
  if (task.status === 'RECOUNT') {
    // the operator's own figures become the final ones (no second count): the approver takes that responsibility
    const pend = await tx.count_lines.findMany({ where: { count_task_id: id, status: 'RECOUNT' } });
    for (const l of pend) {
      const final = l.recount_qty ?? l.counted_qty ?? 0n;
      const variance = final - l.system_qty;
      await tx.count_lines.update({ where: { id: l.id }, data: { final_qty: final, variance, status: variance === 0n ? 'MATCHED' : 'VARIANCE' } });
    }
    await tx.count_tasks.update({ where: { id }, data: { status: 'PENDING_APPROVAL', completed_at: new Date() } });
    await audit(tx, ctx, { action: 'request.direct_review', entity_type: 'count_task', entity_id: id, after: { lines: pend.length, decision: input.decision }, reason: input.reason });
  }
  const res = await approveCount(tx, ctx, { count_task_id: id, decision: input.decision, reason: input.reason });
  // keep what the operator asked for; the decision is appended instead of replacing it
  const verdict = input.decision === 'REJECT' ? 'RECHAZADA' : res.status === 'APPROVED' ? 'APROBADA' : 'NO APLICADA';
  await tx.count_tasks.update({ where: { id }, data: { notes: `${task.notes ?? ''}\n[${verdict} por ${ctx.username}] ${input.reason}`.trim() } });
  return { id, decision: input.decision, status: res.status, adjusted: res.adjusted, skipped: res.skipped };
}

// ---------------------------------------------------------------------------
// Pallet recounts the office asks the floor for. They are count tasks of type LPN in PENDING: the handheld lists them
// under "Re-recibir tarima"; when someone re-receives that pallet the order is closed and (without approval rights)
// a fresh request with the operator's figures takes its place.
// ---------------------------------------------------------------------------

const lpnRef = (lpnId: string) => JSON.stringify(lpnId);

/** The office asks for a pallet to be counted again. One open order per pallet. */
export async function orderLpnRecount(tx: Tx, ctx: ActorContext, input: { lpn_code: string; reason: string }) {
  if (!ctx.permissions.has('counts.approve')) throw new ForbiddenError('Ordering a pallet recount requires counts.approve');
  const code = input.lpn_code.trim().toUpperCase();
  const lpn = await tx.lpns.findUnique({ where: { code }, select: { id: true, code: true, status: true, current_location_id: true, order_id: true } });
  if (!lpn) throw new NotFoundError('LPN', code);
  const outbound = ['PICKING', 'STAGED'].includes(lpn.status) && !!lpn.order_id;
  if (!outbound && !['STORED', 'OPEN'].includes(lpn.status)) throw new RuleError('LPN_STATUS', `La tarima ${lpn.code} está ${lpn.status}: ya no hay nada que contar`);
  if (!lpn.current_location_id) throw new RuleError('LPN_WITHOUT_LOCATION', `La tarima ${lpn.code} no tiene ubicación`);
  const open = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM count_tasks WHERE count_type = 'LPN' AND status = 'PENDING' AND scope->'lpn_ids' @> ${lpnRef(lpn.id)}::jsonb LIMIT 1`;
  if (open[0]) return { task_id: open[0].id, lpn: lpn.code, created: false };
  const task = await createCountTask(tx, ctx, { count_type: 'LPN', lpn_ids: [lpn.id], is_blind: true, notes: `Re-recepción de tarima ${lpn.code}: ${input.reason.trim()}` });
  await audit(tx, ctx, { action: 'lpn.recount_ordered', entity_type: 'lpn', entity_id: lpn.id, after: { count_task: task.id }, reason: input.reason });
  return { task_id: task.id, lpn: lpn.code, created: true };
}

/** What the handheld shows under "Re-recibir tarima": pallets somebody must count. */
export async function listRecountOrders(tx: Tx) {
  const rows = await tx.$queryRaw<{ id: string; notes: string | null; created_at: Date; lpn: string; lpn_status: string; location: string | null; order_number: string | null; pieces: bigint }[]>`
    SELECT t.id, t.notes, t.created_at, p.code AS lpn, p.status AS lpn_status, loc.code AS location, o.order_number,
           (SELECT COALESCE(sum(b.qty), 0) FROM inventory_balances b WHERE b.lpn_id = p.id)::bigint AS pieces
      FROM count_tasks t
      JOIN lpns p ON t.scope->'lpn_ids' @> to_jsonb(p.id::text)
      LEFT JOIN locations loc ON loc.id = p.current_location_id
      LEFT JOIN orders o ON o.id = p.order_id AND p.status IN ('PICKING','STAGED')
     WHERE t.count_type = 'LPN' AND t.status = 'PENDING' AND p.status IN ('OPEN','STORED','PICKING','STAGED')
     ORDER BY loc.code NULLS LAST, p.code LIMIT 300`;
  return rows.map((r) => ({ id: r.id, lpn: r.lpn, lpn_status: r.lpn_status, location: r.location, order_number: r.order_number, pieces: r.pieces.toString(), purpose: (r.notes ?? '').replace(RE_RECEIPT, ''), created_at: r.created_at }));
}

export async function pendingRecountOrders(tx: Tx): Promise<number> {
  const r = await tx.$queryRaw<{ n: bigint }[]>`SELECT count(*)::bigint AS n FROM count_tasks t JOIN lpns p ON t.scope->'lpn_ids' @> to_jsonb(p.id::text)
     WHERE t.count_type = 'LPN' AND t.status = 'PENDING' AND p.status IN ('OPEN','STORED','PICKING','STAGED')`;
  return Number(r[0]?.n ?? 0n);
}

/** The pallet was just re-received: the orders asking for it are done. */
export async function closeRecountOrders(tx: Tx, ctx: ActorContext, lpn: { id: string; code: string }, how: string): Promise<number> {
  const open = await tx.$queryRaw<{ id: string; notes: string | null }[]>`SELECT id, notes FROM count_tasks WHERE count_type = 'LPN' AND status = 'PENDING' AND scope->'lpn_ids' @> ${lpnRef(lpn.id)}::jsonb FOR UPDATE`;
  for (const t of open) {
    await tx.count_lines.updateMany({ where: { count_task_id: t.id, status: { in: ['PENDING', 'COUNTED'] } }, data: { status: 'REJECTED' } });
    await tx.count_tasks.update({ where: { id: t.id }, data: { status: 'CLOSED', completed_at: new Date(), notes: `${t.notes ?? ''}\n[ATENDIDA por ${ctx.username}] ${how}`.trim() } });
    await audit(tx, ctx, { action: 'lpn.recount_order_done', entity_type: 'count_task', entity_id: t.id, after: { lpn: lpn.code, how } });
  }
  return open.length;
}

/** A newer count of the same pallet replaces the older requests still waiting for a decision (they describe a past state). */
export async function supersedeRecountRequests(tx: Tx, ctx: ActorContext, lpn: { id: string; code: string }, exceptTaskId: string | null): Promise<number> {
  const old = await tx.$queryRaw<{ id: string; notes: string | null }[]>`
    SELECT id, notes FROM count_tasks
     WHERE status IN ('RECOUNT','PENDING_APPROVAL') AND (${exceptTaskId}::uuid IS NULL OR id <> ${exceptTaskId}::uuid)
       AND (notes LIKE ${`Re-recepción de tarima ${lpn.code}:%`} OR scope->'lpn_ids' @> ${lpnRef(lpn.id)}::jsonb)
     FOR UPDATE`;
  for (const t of old) {
    await tx.count_lines.updateMany({ where: { count_task_id: t.id, status: { in: ['PENDING', 'COUNTED', 'RECOUNT', 'VARIANCE'] } }, data: { status: 'REJECTED' } });
    await tx.count_tasks.update({ where: { id: t.id }, data: { status: 'REJECTED', completed_at: new Date(), notes: `${t.notes ?? ''}\n[SUSTITUIDA] ${ctx.username} volvió a contar la tarima`.trim() } });
    await audit(tx, ctx, { action: 'request.superseded', entity_type: 'count_task', entity_id: t.id, after: { lpn: lpn.code, by_task: exceptTaskId } });
  }
  return old.length;
}

/**
 * "Que la cuenten de nuevo": the request is rejected (its figures are old or cover the wrong pallets) and, when the pallet
 * still exists, the floor gets an order to count it again. Nothing is adjusted here.
 */
export async function recountRequest(tx: Tx, ctx: ActorContext, id: string, input: { reason: string }) {
  if (!ctx.permissions.has('counts.approve')) throw new ForbiddenError('Deciding requests requires counts.approve');
  const rows = await tx.$queryRaw<{ id: string; status: string; notes: string | null }[]>`SELECT id, status, notes FROM count_tasks WHERE id = ${id}::uuid FOR UPDATE`;
  const task = rows[0];
  if (!task) throw new NotFoundError('request', id);
  const m = task.notes ? RE_RECEIPT.exec(task.notes) : null;
  if (!m) throw new RuleError('NOT_A_PALLET_REQUEST', 'Solo las re-recepciones de tarima se pueden mandar a contar de nuevo; un conteo se rechaza y se crea otro');
  const rejected = await decideRequest(tx, ctx, id, { decision: 'REJECT', reason: `Se pidió contar de nuevo: ${input.reason}` });
  const lpn = await tx.lpns.findUnique({ where: { code: m[1]! }, select: { code: true, status: true, current_location_id: true, order_id: true } });
  const alive = !!lpn && !!lpn.current_location_id && (['STORED', 'OPEN'].includes(lpn.status) || (['PICKING', 'STAGED'].includes(lpn.status) && !!lpn.order_id));
  if (!alive) return { id, status: rejected.status, lpn: m[1]!, recount_task_id: null, why: lpn ? `La tarima está ${lpn.status}: ya no hay nada que contar` : 'La tarima ya no existe' };
  const order = await orderLpnRecount(tx, ctx, { lpn_code: m[1]!, reason: input.reason });
  return { id, status: rejected.status, lpn: m[1]!, recount_task_id: order.task_id, why: null };
}
