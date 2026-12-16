import { getSettings } from '../settings/routes.js';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { zAdjustOrderLines, zAllocateOrder, zCancelOrder, zCreateOrder, zForceDeliver, zShipConfirm, zShipReviewRequest, zUuid, zReopenOrder } from '@wms/shared';
import { getDb, withTx } from '../../db.js';
import { fingerprint, runIdempotent } from '../../lib/idempotency.js';
import * as svc from './service.js';
import * as ship from './shipping.js';
import { registerDeliveredPicks } from './delivered.js';
import { reopenPicking } from '../wm-tasks/service.js';

export async function orderRoutes(app: FastifyInstance) {
  const db = getDb();

  app.get('/orders', { preHandler: app.requirePermission('orders.read') }, async (req) => {
    const q = z.object({ status: z.string().optional(), q: z.string().trim().max(60).optional(), customer_id: zUuid.optional(), shipment_id: zUuid.optional(), unassigned: z.enum(['true', 'false']).optional(), limit: z.coerce.number().int().min(1).max(500).default(100), offset: z.coerce.number().int().min(0).default(0) }).parse(req.query);
    const where = {
      ...(q.status ? { status: { in: q.status.split(',') } } : {}),
      ...(q.customer_id ? { customer_id: q.customer_id } : {}),
      ...(q.shipment_id ? { shipment_id: q.shipment_id } : {}),
      ...(q.unassigned === 'true' ? { shipment_id: null } : {}),
      ...(q.q ? { OR: [{ order_number: { contains: q.q, mode: 'insensitive' as const } }, { customer: { name: { contains: q.q, mode: 'insensitive' as const } } }] } : {}),
    };
    const [items, total] = await Promise.all([
      db.orders.findMany({
        where,
        include: { customer: { select: { code: true, name: true } }, lines: { select: { required_qty: true, allocated_qty: true, picked_qty: true, verified_qty: true, loaded_qty: true } }, shipment: { select: { shipment_number: true } } },
        orderBy: [{ priority: 'asc' }, { created_at: 'asc' }],
        take: q.limit,
        skip: q.offset,
      }),
      db.orders.count({ where }),
    ]);
    return {
      total,
      items: items.map((o) => ({
        ...o,
        lines: undefined,
        line_count: o.lines.length,
        totals: o.lines.reduce(
          (a, l) => ({ required: a.required + l.required_qty, allocated: a.allocated + l.allocated_qty, picked: a.picked + l.picked_qty, verified: a.verified + l.verified_qty, loaded: a.loaded + l.loaded_qty }),
          { required: 0n, allocated: 0n, picked: 0n, verified: 0n, loaded: 0n },
        ),
      })),
    };
  });

  app.get('/orders/:id', { preHandler: app.requirePermission('orders.read') }, async (req) => {
    const id = zUuid.parse((req.params as { id: string }).id);
    return withTx((tx) => svc.orderDetail(tx, id));
  });

  app.post('/orders', { preHandler: app.requirePermission('orders.manage') }, async (req, reply) => {
    const body = zCreateOrder.parse(req.body);
    const o = await withTx(async (tx) => {
      const made = await svc.createOrder(tx, req.actor!, { ...body, source: 'MANUAL' });
      if (svc.autoPickCustomers((await getSettings(tx)).auto_pick_customer_codes).has(body.customer_code.toUpperCase())) await svc.autoStartPicking(tx, req.actor!, made.id);
      return tx.orders.findUniqueOrThrow({ where: { id: made.id }, include: { lines: true } });
    });
    reply.status(201);
    return o;
  });

  app.post('/orders/:id/accept', { preHandler: app.requirePermission('orders.manage') }, async (req) => {
    const id = zUuid.parse((req.params as { id: string }).id);
    return withTx((tx) => svc.acceptOrder(tx, req.actor!, id));
  });

  /** Reabrir surtido: pending quantities of a closed pick go back to the pickers, without changing the order. */
  app.post('/orders/:id/reopen-picking', { preHandler: app.requirePermission('picking.assign') }, async (req) => {
    const id = zUuid.parse((req.params as { id: string }).id);
    return withTx((tx) => reopenPicking(tx, req.actor!, id));
  });

  app.post('/orders/allocate', { preHandler: app.requirePermission('orders.allocate') }, async (req) => {
    const body = zAllocateOrder.parse(req.body);
    return withTx((tx) => svc.allocateOrder(tx, req.actor!, body));
  });

  app.post('/orders/adjust', { preHandler: app.requirePermission('orders.adjust') }, async (req) => {
    const body = zAdjustOrderLines.parse(req.body);
    return withTx((tx) => svc.adjustOrderLines(tx, req.actor!, body));
  });
  app.post('/orders/force-deliver', { preHandler: app.requirePermission('orders.force_deliver') }, async (req) => {
    const body = zForceDeliver.parse(req.body);
    return withTx((tx) => svc.forceDeliver(tx, req.actor!, body));
  });
  app.post('/orders/reopen', { preHandler: app.requirePermission('orders.reopen') }, async (req) => {
    const body = zReopenOrder.parse(req.body);
    return withTx((tx) => svc.reopenOrder(tx, req.actor!, body));
  });
  app.post('/orders/cancel', { preHandler: app.requirePermission('orders.manage') }, async (req) => {
    const body = zCancelOrder.extend({ authorization_id: zUuid.optional() }).parse(req.body);
    return withTx((tx) => svc.cancelOrder(tx, req.actor!, body));
  });

  /** Office: the order already left; register from which pallets the delivered pieces came (normal pick, idempotent). Then confirm it with "Embarcar". */
  app.post('/orders/delivered-picks', { preHandler: app.requirePermission('picking.assign') }, async (req, reply) => {
    const body = z
      .object({ order_id: zUuid, reason: z.string().trim().min(5).max(400), picks: z.array(z.object({ sku_code: z.string().trim().min(1).max(64), lpn_code: z.string().trim().min(1).max(40), qty: z.coerce.number().int().positive() })).min(1).max(100) })
      .parse(req.body);
    const r = await runIdempotent(req.actor!, fingerprint('POST', '/orders/delivered-picks', body), async (tx) => ({ status: 200, body: await registerDeliveredPicks(tx, req.actor!, { ...body, picks: body.picks.map((p) => ({ ...p, qty: BigInt(p.qty) })) }) }));
    if (r.replayed) reply.header('Idempotent-Replayed', 'true');
    return r.body;
  });

  // ---- second stage of picking: the picker confirms the order left the warehouse ----
  /** Picked orders still in the building (the ones this user must answer for come first). */
  app.get('/wm/ship', { preHandler: app.requirePermission('orders.confirm_shipped') }, async (req) => {
    const q = z.object({ q: z.string().trim().max(60).optional() }).parse(req.query);
    return withTx((tx) => ship.ordersAwaitingShipment(tx, req.actor!, q));
  });
  app.get('/wm/ship/:id', { preHandler: app.requirePermission('orders.confirm_shipped') }, async (req) => {
    const id = zUuid.parse((req.params as { id: string }).id);
    return withTx((tx) => ship.shipDetail(tx, id));
  });
  /** "Ya fue embarcado": ships exactly what was picked, from the order's own pallets (idempotent). */
  app.post('/wm/ship/confirm', { preHandler: app.requirePermission('orders.confirm_shipped') }, async (req, reply) => {
    const body = zShipConfirm.parse(req.body);
    const r = await runIdempotent(req.actor!, fingerprint('POST', '/wm/ship/confirm', body), async (tx) => ({ status: 200, body: await ship.confirmShipped(tx, req.actor!, body) }));
    if (r.replayed) reply.header('Idempotent-Replayed', 'true');
    return r.body;
  });
  /** "Aún no": still in the building; nothing moves. */
  app.post('/wm/ship/not-yet', { preHandler: app.requirePermission('orders.confirm_shipped') }, async (req) => {
    const body = zShipConfirm.parse(req.body);
    return withTx((tx) => ship.markNotShipped(tx, req.actor!, body));
  });
  /** Office: this user must answer which picked orders already left before using the handheld for anything else. */
  app.post('/orders/ship-review', { preHandler: app.requirePermission('orders.manage') }, async (req) => {
    const body = zShipReviewRequest.parse(req.body);
    return withTx((tx) => ship.requestShipReview(tx, req.actor!, body));
  });
}
