// Tasks an operator creates for themself from the handheld, stating the purpose.
import { api } from './client';

export type SelfTaskKind = 'PICK' | 'COUNT' | 'PUTAWAY' | 'RECEIPT';
export interface SelfTaskResult {
  kind: SelfTaskKind;
  id: string;
  next: string;
  mode?: 'ALLOCATED' | 'FREE';
  order_number?: string;
  lines?: number;
  staging?: string;
  lpn?: string;
  receipt_number?: string;
  dock?: string;
}
export interface DamageReportRow {
  id: string;
  created_at: string;
  lpn: string;
  sku: string;
  description: string;
  qty: string;
  reason: string;
  mode: 'STORAGE' | 'OUTBOUND';
  order_number: string | null;
  order_status: string | null;
  task_id: string | null;
}
export interface DamageReportResult {
  report_id: string | null;
  mode: 'STORAGE' | 'OUTBOUND';
  lpn: string;
  damaged_lpn: string;
  sku: string;
  qty: string;
  order_number: string | null;
  replanned: { task_id: string | null; added: number; short: string[] } | null;
}
export interface LpnRecountResult {
  mode: 'APPLIED' | 'COUNT' | 'OUTBOUND';
  lpn: string;
  location: string;
  deltas: { sku: string; system: string; counted: string; delta: string }[];
  task_id: string | null;
  status: string;
  order_number?: string;
  order_status?: string;
  replanned?: { task_id: string | null; added: number; short: string[] };
}
export interface HandheldOrderResult {
  order_id: string;
  order_number: string;
  lines: number;
  task_id: string | null;
  staging?: string;
  next: string;
}
/** A pallet the office asked the floor to count again. */
export interface RecountOrder {
  id: string;
  lpn: string;
  lpn_status: string;
  location: string | null;
  order_number: string | null;
  pieces: string;
  purpose: string;
  created_at: string;
}
/** A picked order still in the building (second stage of picking: confirm it left). */
export interface ShipOrder {
  id: string;
  order_number: string;
  status: string;
  customer: string;
  destination: string | null;
  picked: string;
  required: string;
  pallets: number;
  locations: string | null;
  picked_at: string | null;
  picker: string | null;
  /** the office asked THIS user to say whether it already left */
  review_mine: boolean;
  answer: 'SHIPPED' | 'NOT_YET' | null;
  answered_at: string | null;
}
export interface ShipDetail {
  id: string;
  order_number: string;
  status: string;
  customer: string;
  destination: string | null;
  lines: { sku: string; description: string; required: string; picked: string }[];
  pallets: { lpn: string; location: string | null; pieces: string }[];
}
export interface ShipConfirmResult {
  order_id: string;
  order_number: string;
  status: string;
  pallets: number;
  pieces: string;
  missing: { sku: string; qty: string }[];
}
export interface WmPending {
  to_ship: number;
  /** > 0: the handheld shows only the shipping list until every one is answered */
  ship_review: number;
  recount_orders: number;
}
export const wmTasksApi = {
  pending: () => api.get<WmPending>('/wm/pending'),
  recountOrders: () => api.get<{ orders: RecountOrder[] }>('/wm/recount-orders'),
  shipList: (q?: string) => api.get<{ orders: ShipOrder[]; total: number; review_pending: number }>('/wm/ship', q ? { q } : undefined),
  shipDetail: (id: string) => api.get<ShipDetail>(`/wm/ship/${id}`),
  /** idempotent: ONE key per order, reused on every retry */
  shipConfirm: (orderId: string, key: string) => api.postIdem<ShipConfirmResult>('/wm/ship/confirm', { order_id: orderId }, key),
  shipNotYet: (orderId: string) => api.post<{ order_id: string; answer: string }>('/wm/ship/not-yet', { order_id: orderId }),
  reportDamage: (body: { lpn_code: string; sku_code: string; qty: string; uom_code: string; reason: string; order_number?: string }) => api.post<DamageReportResult>('/wm/damage', body),
  damageOrders: (sku: string) => api.get<{ orders: { order_number: string; customer: string; status: string; picked: string }[] }>(`/wm/damage/orders?sku=${encodeURIComponent(sku)}`),
  linkDamageToOrder: (body: { order_number: string; sku_code: string; qty: string; uom_code: string; lpn_code?: string; reason: string; report_id?: string }) => api.post<DamageReportResult>('/wm/damage/link-order', body),
  myDamageReports: () => api.get<{ reports: DamageReportRow[] }>('/wm/damage/mine'),
  recountLpn: (body: { lpn_code: string; purpose: string; lines: { sku_code: string; qty: string; uom_code: string }[] }) => api.post<LpnRecountResult>('/wm/lpn-recount', body),
  createOrder: (body: { order_number: string; customer_code: string; destination?: string; purpose: string; lines: { sku_code: string; qty: string; uom_code: string }[]; start_now: boolean }) => api.post<HandheldOrderResult>('/wm/orders', body),
  create: (body: { kind: SelfTaskKind; reference: string; purpose: string; new_order?: { customer_code: string; destination?: string } }) => api.post<SelfTaskResult>('/wm/tasks', body),
};
