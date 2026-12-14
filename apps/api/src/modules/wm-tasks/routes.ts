import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import { zHandheldOrder, zLpnRecount, zSelfTask, zDamageLinkOrder, zDamageReport } from '@wms/shared';
import { withTx } from '../../db.js';
import { createHandheldOrder, createSelfTask, damageCandidateOrders, linkDamageToOrder, myDamageReports, recountLpn, reportDamage } from './service.js';
import { listRecountOrders, pendingRecountOrders } from '../requests/service.js';
import { shipCounters } from '../orders/shipping.js';

export async function wmTaskRoutes(app: FastifyInstance) {
  /** Re-receive a pallet (what it really holds). Applied at once with counts.approve; otherwise a finished count for approval. */
  app.get('/wm/damage/mine', { preHandler: app.requirePermission('inventory.damage') }, async (req) => ({ reports: await withTx((tx) => myDamageReports(tx, req.actor!)) }));
  app.get('/wm/damage/orders', { preHandler: app.requirePermission('inventory.damage') }, async (req) => {
    const sku = z.object({ sku: z.string().trim().min(1).max(64) }).parse(req.query).sku;
    return { orders: await withTx((tx) => damageCandidateOrders(tx, sku)) };
  });
  app.post('/wm/damage/link-order', { preHandler: app.requirePermission('inventory.damage') }, async (req, reply) => {
    const body = zDamageLinkOrder.parse(req.body);
    const r = await withTx((tx) => linkDamageToOrder(tx, req.actor!, body));
    reply.status(201);
    return r;
  });
  app.post('/wm/damage', { preHandler: app.requirePermission('inventory.damage') }, async (req, reply) => {
    const body = zDamageReport.parse(req.body);
    const r = await withTx((tx) => reportDamage(tx, req.actor!, body));
    reply.status(201);
    return r;
  });
  /** What waits for this user on the handheld: home badges, and `ship_review` > 0 locks the handheld on the shipping list. */
  app.get('/wm/pending', { preHandler: app.requireAuth }, async (req) => {
    const actor = req.actor!;
    return withTx(async (tx) => {
      const s = actor.permissions.has('orders.confirm_shipped') ? await shipCounters(tx, actor.userId) : { to_ship: 0, ship_review: 0 };
      const recount_orders = actor.permissions.has('tasks.self_create') ? await pendingRecountOrders(tx) : 0;
      return { ...s, recount_orders };
    });
  });
  /** Pallets the office asked to be counted again. */
  app.get('/wm/recount-orders', { preHandler: app.requirePermission('tasks.self_create') }, async () => ({ orders: await withTx((tx) => listRecountOrders(tx)) }));
  app.post('/wm/lpn-recount', { preHandler: app.requirePermission('tasks.self_create') }, async (req, reply) => {
    const body = zLpnRecount.parse(req.body);
    const r = await withTx((tx) => recountLpn(tx, req.actor!, body));
    reply.status(201);
    return r;
  });
  /** Manual order captured on the handheld (customer + scanned products); purpose mandatory. */
  app.post('/wm/orders', { preHandler: app.requirePermission('tasks.self_create') }, async (req, reply) => {
    const body = zHandheldOrder.parse(req.body);
    const r = await withTx((tx) => createHandheldOrder(tx, req.actor!, body));
    reply.status(201);
    return r;
  });
  /** An operator creates a task for themself from the handheld; the purpose is mandatory and audited. */
  app.post('/wm/tasks', { preHandler: app.requirePermission('tasks.self_create') }, async (req, reply) => {
    const body = zSelfTask.parse(req.body);
    const r = await withTx((tx) => createSelfTask(tx, req.actor!, body));
    reply.status(201);
    return r;
  });
}
