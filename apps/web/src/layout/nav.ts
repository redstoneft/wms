import type { Permission } from '@wms/shared';

export interface NavItem {
  to: string;
  label: string;
  icon: string; // emoji keeps the bundle asset-free
  /** any of these permissions shows the entry; empty = always */
  perms: Permission[];
  wm?: boolean;
}
export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const NAV: NavGroup[] = [
  {
    label: 'General',
    items: [
      { to: '/', label: 'Tablero', icon: '▦', perms: ['dashboard.read'] },
      { to: '/requests', label: 'Solicitudes', icon: '✋', perms: ['counts.approve'] },
      { to: '/map', label: 'Mapa 3D', icon: '⬢', perms: ['layout.read'] },
      { to: '/timeline', label: 'Trazabilidad', icon: '⟲', perms: ['inventory.read', 'lpn.read'] },
    ],
  },
  {
    label: 'Entradas',
    items: [
      { to: '/inbound/containers', label: 'Contenedores', icon: '▣', perms: ['containers.read'] },
      { to: '/inbound/receipts', label: 'Recepciones', icon: '⇩', perms: ['receiving.read'] },
      { to: '/returns', label: 'Devoluciones', icon: '↩', perms: ['returns.manage', 'orders.read'] },
    ],
  },
  {
    label: 'Inventario',
    items: [
      { to: '/inventory', label: 'Inventario', icon: '☰', perms: ['inventory.read'] },
      { to: '/storage', label: 'Almacenaje', icon: '⇄', perms: ['putaway.execute', 'transfers.execute', 'replenishment.execute', 'counts.manage', 'counts.execute'] },
      { to: '/assembly', label: 'Armado', icon: '⚒', perms: ['assembly.execute'] },
      { to: '/incidents', label: 'Incidencias', icon: '⚠', perms: ['incidents.read'] },
    ],
  },
  {
    label: 'Salidas',
    items: [
      { to: '/orders', label: 'Pedidos', icon: '≣', perms: ['orders.read'] },
      { to: '/wm/deliveries', label: 'Entregas (calendario)', icon: '📅', perms: ['deliveries.manage'] },
      { to: '/picking', label: 'Surtido', icon: '☑', perms: ['picking.assign', 'picking.execute'] },
      { to: '/shipments', label: 'Embarques', icon: '⇧', perms: ['shipments.read'] },
    ],
  },
  {
    label: 'Catálogos',
    items: [
      { to: '/masterdata', label: 'Datos maestros', icon: '▤', perms: ['masterdata.read'] },
      { to: '/layout', label: 'Layout', icon: '⊞', perms: ['layout.read'] },
      { to: '/labels', label: 'Etiquetas', icon: '⌸', perms: ['labels.print'] },
      { to: '/masterdata?tab=printers', label: 'Impresoras', icon: '⎙', perms: ['printers.manage'] },
      { to: '/print-station', label: 'Estación USB', icon: '⎘', perms: ['labels.print'] },
      { to: '/imports', label: 'Importaciones', icon: '⇪', perms: ['imports.run'] },
    ],
  },
  {
    label: 'Administración',
    items: [
      { to: '/admin/users', label: 'Usuarios', icon: '☺', perms: ['users.manage'] },
      { to: '/admin/authorizations', label: 'Autorizaciones', icon: '✔', perms: ['exceptions.authorize'] },
      { to: '/admin/audit', label: 'Auditoría', icon: '≡', perms: ['audit.read'] },
      { to: '/admin/sae', label: 'Integración SAE', icon: '⇄', perms: ['imports.run'] },
      { to: '/admin/slotting', label: 'Slotting', icon: '⊟', perms: ['layout.read'] },
      { to: '/admin/settings', label: 'Configuración', icon: '⚙', perms: ['settings.manage'] },
    ],
  },
];

/** Warehouse-mode entry points (handheld). */
export const WM_NAV: NavItem[] = [
  { to: '/wm/lookup', label: 'Consultar', icon: '🔍', perms: ['inventory.read'], wm: true },
  { to: '/wm/recount', label: 'Re-recibir tarima', icon: '⟲', perms: ['tasks.self_create'], wm: true },
  { to: '/wm/new-order', label: 'Capturar pedido', icon: '≣', perms: ['tasks.self_create'], wm: true },
  { to: '/wm/new-task', label: 'Nueva tarea', icon: '＋', perms: ['tasks.self_create'], wm: true },
  { to: '/wm/receive', label: 'Recibir', icon: '⇩', perms: ['receiving.scan'], wm: true },
  { to: '/wm/return', label: 'Devolución', icon: '↩', perms: ['returns.manage'], wm: true },
  { to: '/wm/damage', label: 'Merma / daño', icon: '⚠', perms: ['inventory.damage'], wm: true },
  { to: '/wm/print-queue', label: 'Cola de impresión', icon: '⎙', perms: ['labels.print'], wm: true },
  { to: '/wm/deliveries', label: 'Entregas', icon: '📅', perms: ['deliveries.manage'], wm: true },
  { to: '/wm/putaway', label: 'Ubicar', icon: '⇲', perms: ['putaway.execute'], wm: true },
  { to: '/wm/putaway-plan', label: 'Acomodo por lote', icon: '⊞', perms: ['putaway.execute'], wm: true },
  { to: '/wm/relocate', label: 'Reubicar', icon: '⇆', perms: ['transfers.relocate'], wm: true },
  { to: '/wm/transfer', label: 'Traslados', icon: '⇄', perms: ['transfers.execute'], wm: true },
  { to: '/wm/assembly', label: 'Armado', icon: '⚒', perms: ['assembly.execute'], wm: true },
  { to: '/wm/replenish', label: 'Reabasto', icon: '⇈', perms: ['replenishment.execute'], wm: true },
  { to: '/wm/count', label: 'Conteo', icon: '#', perms: ['counts.execute'], wm: true },
  { to: '/wm/pick', label: 'Surtir', icon: '☑', perms: ['picking.execute'], wm: true },
  { to: '/wm/ship', label: 'Embarcar', icon: '🚚', perms: ['orders.confirm_shipped'], wm: true },
  { to: '/wm/stage', label: 'Staging', icon: '▥', perms: ['picking.execute'], wm: true },
  { to: '/wm/split', label: 'Dividir tarima', icon: '⑂', perms: ['picking.execute'], wm: true },
  { to: '/wm/merge', label: 'Unir tarimas', icon: '⧉', perms: ['picking.execute'], wm: true },
  { to: '/wm/verify', label: 'Verificar', icon: '✓✓', perms: ['verification.execute'], wm: true },
  { to: '/wm/load', label: 'Cargar', icon: '⇧', perms: ['loading.execute'], wm: true },
];
