import type { Role } from './enums.js';

// Granular permission codes. The API enforces these on every route; the UI
// only uses them to hide what the user cannot do.
export const PERMISSIONS = {
  // admin / security
  'users.manage': 'Create, edit, deactivate users and assign roles',
  'settings.manage': 'Change system settings (allocation strategy, thresholds)',
  'audit.read': 'Read the audit log',
  'layout.manage': 'Create/move/configure zones, aisles, racks and locations',
  'layout.read': 'View warehouse layout and 3D map',
  'printers.manage': 'Configure Zebra printers',
  // master data
  'masterdata.read': 'View SKUs, customers, suppliers, carriers',
  'masterdata.manage': 'Create/edit SKUs, barcodes, UoMs, customers, suppliers',
  'imports.run': 'Import data files (SKUs, orders, inventory, ...)',
  // inbound
  'containers.read': 'View containers',
  'containers.manage': 'Create containers and change their status',
  'receiving.read': 'View receipts',
  'receiving.scan': 'Receive product by scanning (creates LPNs and inventory)',
  'receiving.close': 'Close receipts',
  'receiving.cancel_received': 'Cancel a receipt that already has pallets: its inventory is reverted (admin only)',
  'receiving.reopen': 'Reopen a completed or closed receipt so more product can be received on it (admin only)',
  'lpn.read': 'View LPNs and their history',
  'labels.print': 'Print labels',
  'labels.reprint': 'Reprint labels (audited)',
  'deliveries.manage': 'Keep the delivery calendar (whiteboard) and open the TV board',
  // storage
  'putaway.execute': 'Execute directed put-away',
  'putaway.override': 'Override the suggested put-away location (supervisor)',
  'transfers.execute': 'Move LPNs between locations',
  'transfers.relocate': 'Relocate a stored pallet in one step (handheld Reubicar)',
  'replenishment.execute': 'Execute replenishment tasks',
  'inventory.read': 'View inventory',
  'inventory.adjust': 'Create inventory adjustments (requires reason)',
  'inventory.quarantine': 'Move inventory to/from quarantine, block/unblock, mark damaged',
  'inventory.damage': 'Report damaged pieces (merma) from the handheld: on a stored pallet or on an outbound pallet being picked/loaded',
  'counts.manage': 'Create cycle count tasks',
  'counts.execute': 'Perform blind counts',
  'counts.approve': 'Approve count adjustments (supervisor)',
  'assembly.execute': 'Assembly orders: convert components into finished product (new pallets)',
  'tasks.self_create': 'Create own tasks from the handheld (pick, count, put-away) stating the purpose',
  // outbound
  'orders.read': 'View orders',
  'orders.manage': 'Create/import/accept/cancel orders',
  'orders.allocate': 'Allocate inventory to orders',
  'orders.force_deliver': 'Mark an order as delivered outside the normal flow (inventory leaves as shipped; admin only)',
  'orders.adjust': 'Change the quantities of an order that was already picked (excess back to stock, shortfall picked again; admin only)',
  'orders.reopen': 'Reopen a cancelled or delivered order (what was shipped comes back onto its pallets; admin only)',
  'orders.confirm_shipped': 'Confirm on the handheld that a picked order left the warehouse (ships exactly what was picked)',
  'picking.execute': 'Execute picking tasks',
  'picking.assign': 'Assign picking tasks',
  'picking.short': 'Close a pick line short from the handheld: what is missing is released and an incident is opened',
  'verification.execute': 'Perform second-person verification',
  'verification.override_same_user': 'Authorize picker == verifier exception (supervisor)',
  'shipments.read': 'View shipments',
  'shipments.manage': 'Create shipments, add orders',
  'loading.execute': 'Load LPNs onto trucks by scanning',
  'shipments.release': 'Release a shipment (all validations must pass)',
  // returns, incidents
  'returns.manage': 'Receive and classify returns',
  'returns.reopen': 'Reopen a closed return so more product can be received or reclassified (admin only)',
  'incidents.read': 'View incidents',
  'incidents.create': 'Report incidents',
  'incidents.resolve': 'Resolve/close incidents',
  // dashboards
  'dashboard.read': 'View dashboard and KPIs',
  'reports.read': 'View reports and timelines',
  // exceptions
  'exceptions.authorize': 'Authorize exceptions (generic supervisor authorization)',
} as const;

export type Permission = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

const OPERATOR_COMMON: Permission[] = [
  'layout.read',
  'masterdata.read',
  'printers.manage', // every operator may set up the printer they print on
  'labels.print',
  'labels.reprint', // a damaged or lost pallet label is reprinted on the floor (reason required, audited)
  'returns.manage', // quick returns from the handheld: a couple of pieces straight onto the pallet that holds the product
  'deliveries.manage', // the delivery calendar (whiteboard) is kept from the handheld
  'putaway.execute', // anyone on the floor puts pallets away and chooses their destination (e.g. after an assembly)
  'inventory.read',
  'lpn.read',
  'incidents.read',
  'incidents.create',
  'inventory.damage', // anyone on the floor reports a broken or dropped piece
  'dashboard.read',
];

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  ADMIN: ALL_PERMISSIONS,
  SUPERVISOR: ALL_PERMISSIONS.filter((p) => p !== 'users.manage' && p !== 'settings.manage' && p !== 'orders.force_deliver' && p !== 'orders.adjust' && p !== 'orders.reopen' && p !== 'receiving.cancel_received' && p !== 'receiving.reopen' && p !== 'returns.reopen'),
  RECEIVING: [
    ...OPERATOR_COMMON,
    'containers.read',
    'containers.manage',
    'receiving.read',
    'receiving.scan',
    'receiving.close',
    'labels.print',
    'returns.manage',
    'assembly.execute',
    'tasks.self_create',
  ],
  FORKLIFT: [
    ...OPERATOR_COMMON,
    'putaway.execute',
    'transfers.execute',
    'transfers.relocate',
    'replenishment.execute',
    'receiving.read',
    'tasks.self_create',
  ],
  PICKER: [...OPERATOR_COMMON, 'orders.read', 'orders.confirm_shipped', 'picking.execute', 'picking.short', 'labels.print', 'tasks.self_create', 'transfers.relocate'],
  VERIFIER: [...OPERATOR_COMMON, 'orders.read', 'verification.execute', 'shipments.read'],
  LOADER: [...OPERATOR_COMMON, 'orders.read', 'orders.confirm_shipped', 'shipments.read', 'loading.execute'],
  INVENTORY_CONTROL: [
    ...OPERATOR_COMMON,
    'inventory.adjust',
    'inventory.quarantine',
    'counts.manage',
    'counts.execute',
    'transfers.execute',
    'transfers.relocate',
    'orders.read',
    'receiving.read',
    'shipments.read',
    'reports.read',
    'audit.read',
    'labels.print',
    'labels.reprint',
    'imports.run',
    'masterdata.manage',
    'assembly.execute',
    'tasks.self_create',
  ],
};

// A role never lists the same permission twice (OPERATOR_COMMON overlaps explicit lists): dedupe once, at load time.
for (const r of Object.keys(ROLE_PERMISSIONS) as Role[]) {
  (ROLE_PERMISSIONS as Record<Role, readonly Permission[]>)[r] = [...new Set(ROLE_PERMISSIONS[r])];
}

export function permissionsForRoles(roles: readonly Role[]): Set<Permission> {
  const out = new Set<Permission>();
  for (const r of roles) for (const p of ROLE_PERMISSIONS[r] ?? []) out.add(p);
  return out;
}
