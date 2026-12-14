// Zod schemas shared by API (authoritative validation) and web (form hints).
import { z } from 'zod';
import {
  ALLOCATION_STRATEGIES,
  CONTAINER_STATUSES,
  COUNT_TYPES,
  EXCEPTION_TYPES,
  INCIDENT_SEVERITIES,
  INCIDENT_TYPES,
  LABEL_TYPES,
  LOCATION_ADMIN_STATUSES,
  LOCATION_TYPES,
  RETURN_DISPOSITIONS,
  ROLES,
  UOM_CODES,
  ZONE_TYPES,
} from './enums.js';

// A positive integer quantity. Accepts number or numeric string; produces bigint.
export const zQty = z
  .union([z.number().int(), z.string().regex(/^\d+$/), z.bigint()])
  .transform((v) => (typeof v === 'bigint' ? v : BigInt(v)))
  .refine((v) => v > 0n, { message: 'quantity must be > 0' })
  .refine((v) => v <= 1_000_000_000_000n, { message: 'quantity too large' });

export const zQtyOrZero = z
  .union([z.number().int(), z.string().regex(/^\d+$/), z.bigint()])
  .transform((v) => (typeof v === 'bigint' ? v : BigInt(v)))
  .refine((v) => v >= 0n, { message: 'quantity must be >= 0' })
  .refine((v) => v <= 1_000_000_000_000n, { message: 'quantity too large' });

export const zUuid = z.string().uuid();
export const zCode = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._\-/]*$/, 'invalid code characters');
export const zBarcode = z
  .string()
  .trim()
  .min(3)
  .max(64)
  .regex(/^[\x21-\x7E]+$/, 'barcode must be printable ASCII without spaces');
export const zUom = z.enum(UOM_CODES);
export const zReason = z.string().trim().min(3).max(500);
export const zNote = z.string().trim().max(2000).optional();

// ---- auth ----
export const zLogin = z.object({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(256),
  device_id: z.string().trim().max(128).optional(),
});
export const zMfaVerify = z.object({
  code: z.string().regex(/^\d{6}$/),
  /** issue a trusted-device cookie so this browser skips MFA for mfa_trusted_device_days */
  remember_device: z.boolean().default(false),
});
export const zChangePassword = z.object({
  current_password: z.string().min(1).max(256),
  new_password: z.string().min(12).max(256),
});

// ---- users ----
export const zCreateUser = z.object({
  username: z.string().trim().min(3).max(64).regex(/^[a-z0-9._-]+$/i),
  full_name: z.string().trim().min(1).max(200),
  email: z.string().email().max(254).optional(),
  password: z.string().min(12).max(256),
  roles: z.array(z.enum(ROLES)).min(1),
});
export const zUpdateUser = z.object({
  full_name: z.string().trim().min(1).max(200).optional(),
  email: z.string().email().max(254).nullable().optional(),
  is_active: z.boolean().optional(),
  roles: z.array(z.enum(ROLES)).min(1).optional(),
  reset_password: z.string().min(12).max(256).optional(),
});

// ---- master data ----
export const zSkuUom = z.object({ uom_code: zUom, base_qty: zQty });
/** Components of a set/battery: pieces of each component SKU in one finished set. An empty list removes the kit. */
export const zKitComponents = z.object({ components: z.array(z.object({ sku_code: zCode, qty_per_kit: zQty })).max(50) });
export type KitComponentsInput = z.infer<typeof zKitComponents>;
export const zCreateSku = z.object({
  code: zCode,
  description: z.string().trim().min(1).max(300),
  family: z.string().trim().max(60).optional(),
  compatibility_group: z.string().trim().max(60).optional(),
  abc_class: z.enum(['A', 'B', 'C']).default('C'),
  unit_weight_kg: z.number().nonnegative().max(100000).default(0),
  case_length_cm: z.number().positive().max(10000).optional(),
  case_width_cm: z.number().positive().max(10000).optional(),
  case_height_cm: z.number().positive().max(10000).optional(),
  pallet_height_cm: z.number().positive().max(10000).optional(),
  /** master case gross weight; the product itself (one piece); how the cases stack on a pallet */
  case_weight_kg: z.number().positive().max(100000).nullable().optional(),
  product_depth_cm: z.number().positive().max(10000).nullable().optional(),
  product_width_cm: z.number().positive().max(10000).nullable().optional(),
  product_height_cm: z.number().positive().max(10000).nullable().optional(),
  cases_per_layer: z.number().int().positive().max(10000).nullable().optional(),
  layers_per_pallet: z.number().int().positive().max(1000).nullable().optional(),
  requires_lot: z.boolean().default(false),
  requires_expiry: z.boolean().default(false),
  /** colour of the product on the 3D map (hex); empty = derived from the name */
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
  uoms: z.array(zSkuUom).default([]),
  barcodes: z.array(z.object({ barcode: zBarcode, uom_code: zUom.default('PIECE') })).default([]),
});
export const zUpdateSku = zCreateSku.partial().extend({ is_active: z.boolean().optional(), /** keep the WMS name even when SAE sends another */ description_locked: z.boolean().optional() });

export const zCreateParty = z.object({
  code: zCode,
  name: z.string().trim().min(1).max(200),
  tax_id: z.string().trim().max(40).optional(),
  contact: z.string().trim().max(500).optional(),
  address: z.string().trim().max(500).optional(),
});

// ---- layout ----
/** Building geometry captured from the topographic survey. Local frame: x along the facade (0..width_m), y into the building
 *  (0 = facade / FRONT, depth_m = BACK), z up. `estimated` marks elements inferred (not measured) so the map can say so. */
export const zWarehouseFeatures = z.object({
  source: z.string().trim().max(300).optional(),
  footprint: z.array(z.object({ x: z.number(), y: z.number() })).min(3).max(60).optional(), // floor polygon (L-shapes…); default = width × depth rectangle // e.g. "Levantamiento topográfico HIDRO, ADC, agosto 2026, esc. 1:300"
  north_deg: z.number().min(0).max(360).optional(), // compass azimuth of the +y (depth) axis
  columns: z.array(z.object({ x: z.number(), y: z.number(), size: z.number().positive().max(5).default(0.5), estimated: z.boolean().default(false) })).max(500).default([]),
  openings: z
    .array(z.object({ side: z.enum(['FRONT', 'BACK', 'LEFT', 'RIGHT']), from: z.number().min(0), width: z.number().positive(), kind: z.enum(['PORTON', 'PUERTA', 'RAMPA', 'ANDEN']), label: z.string().trim().max(60).optional(), estimated: z.boolean().default(false) }))
    .max(100)
    .default([]),
  context: z.array(z.object({ x: z.number(), y: z.number(), w: z.number().positive(), d: z.number().positive(), label: z.string().trim().max(80), kind: z.enum(['PATIO', 'VECINO', 'OFICINAS', 'EXTERIOR', 'OTRO']).default('OTRO'), h: z.number().positive().max(60).optional() })).max(50).default([]),
  exclusions: z.array(z.object({ x: z.number(), y: z.number(), w: z.number().positive(), d: z.number().positive(), label: z.string().trim().max(80), h: z.number().positive().max(60).optional() })).max(50).default([]), // built volumes inside the hall (offices, cubicles): not storage
  roof: z.object({ spans_x: z.array(z.number()).max(20), ridge_height_m: z.number().positive().max(60) }).optional(), // ridge lines (x) of the gable spans
});
export type WarehouseFeatures = z.infer<typeof zWarehouseFeatures>;

export const zCreateZone = z.object({
  warehouse_id: zUuid,
  code: zCode.max(20),
  name: z.string().trim().min(1).max(120),
  zone_type: z.enum(ZONE_TYPES),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  x_m: z.number().min(0).max(10000).default(0),
  y_m: z.number().min(0).max(10000).default(0),
  width_m: z.number().positive().max(10000).default(10),
  depth_m: z.number().positive().max(10000).default(10),
});
// NOTE: update schemas are written without defaults on purpose — `.partial()` over a schema with `.default()` would
// silently reset the omitted fields (a PATCH moving a rack must never change its bays or positions).
export const zUpdateZone = z.object({
  code: zCode.max(20).optional(),
  name: z.string().trim().min(1).max(120).optional(),
  zone_type: z.enum(ZONE_TYPES).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  x_m: z.number().min(0).max(10000).optional(),
  y_m: z.number().min(0).max(10000).optional(),
  width_m: z.number().positive().max(10000).optional(),
  depth_m: z.number().positive().max(10000).optional(),
  is_active: z.boolean().optional(),
});

export const zCreateAisle = z.object({ zone_id: zUuid, code: zCode.max(20), name: z.string().trim().max(120).optional() });

/** A bridge: beam(s) spanning a walkway right after `after_bay`, with pallet positions only on `levels` (e.g. [3]).
 * Locations are coded <ZONE>-<AISLE>-<code>-N##-P## (ALM-F-PTE-N03-P01) so the labels stand out. */
export const zRackBridge = z.object({
  after_bay: z.number().int().min(1).max(200),
  width_m: z.number().positive().max(20).default(3),
  levels: z.array(z.number().int().min(1).max(30)).min(1).max(30).default([3]),
  positions: z.number().int().min(1).max(10).default(2),
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,6}$/, '2-6 letras o dígitos').default('PTE'),
});
export type RackBridge = z.infer<typeof zRackBridge>;

export const zCreateRack = z.object({
  aisle_id: zUuid,
  code: zCode.max(20),
  bays: z.number().int().min(1).max(200),
  levels: z.number().int().min(1).max(30),
  positions_per_bay: z.number().int().min(1).max(10).default(1),
  bay_width_m: z.number().positive().max(20).default(2.7),
  level_height_m: z.number().positive().max(10).default(1.8),
  depth_m: z.number().positive().max(10).default(1.2),
  x_m: z.number().min(0).max(10000).default(0),
  y_m: z.number().min(0).max(10000).default(0),
  rotation_deg: z.number().int().min(0).max(359).default(0),
  bridges: z.array(zRackBridge).max(10).optional(),
  location_type: z.enum(['RESERVE', 'PICKING']).default('RESERVE'),
  pallet_capacity: z.number().int().min(1).max(10).default(1),
  max_weight_kg: z.number().positive().max(100000).default(1500),
  /** generate locations for every bay/level/position */
  generate_locations: z.boolean().default(true),
});
export const zUpdateRack = z.object({
  code: zCode.max(20).optional(),
  bays: z.number().int().min(1).max(200).optional(),
  levels: z.number().int().min(1).max(30).optional(),
  positions_per_bay: z.number().int().min(1).max(10).optional(),
  bay_width_m: z.number().positive().max(20).optional(),
  level_height_m: z.number().positive().max(10).optional(),
  depth_m: z.number().positive().max(10).optional(),
  x_m: z.number().min(0).max(10000).optional(),
  y_m: z.number().min(0).max(10000).optional(),
  rotation_deg: z.number().int().min(0).max(359).optional(),
  /** [] removes every bridge; omitted = unchanged */
  bridges: z.array(zRackBridge).max(10).optional(),
  is_active: z.boolean().optional(),
});

export const zCreateAreaLocation = z.object({
  warehouse_id: zUuid,
  zone_id: zUuid.optional(),
  code: zCode.max(40),
  location_type: z.enum(LOCATION_TYPES),
  x_m: z.number().min(0).max(10000).default(0),
  y_m: z.number().min(0).max(10000).default(0),
  width_m: z.number().positive().max(100).default(1.2),
  depth_m: z.number().positive().max(100).default(1.2),
  height_m: z.number().positive().max(30).default(1.8),
  pallet_capacity: z.number().int().min(1).max(500).default(1),
  max_weight_kg: z.number().positive().max(1000000).default(1500),
});
/** Floor blocks ("bloques a piso"): a grid of rack-less storage locations, each a rectangle on the floor that holds
 * several pallets (side by side and stacked). Codes: <prefix>-<row letter><col##>, e.g. HID-PISO-A01. */
export const zCreateFloorBlocks = z.object({
  warehouse_id: zUuid,
  zone_id: zUuid.optional(),
  prefix: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{2,24}$/, 'letras, dígitos y guiones'),
  /** bottom-left corner of the grid, metres from the warehouse origin */
  x_m: z.number().min(0).max(10000),
  y_m: z.number().min(0).max(10000),
  rows: z.number().int().min(1).max(26),
  cols: z.number().int().min(1).max(60),
  block_width_m: z.number().positive().max(50),
  block_depth_m: z.number().positive().max(50),
  /** walkway between columns / between rows (0 = blocks touch) */
  gap_x_m: z.number().min(0).max(20).default(0),
  gap_y_m: z.number().min(0).max(20).default(0),
  height_m: z.number().positive().max(30).default(3),
  /** pallets per block = pallets that fit on the floor × stack levels (given directly, or computed from stack_levels) */
  pallet_capacity: z.number().int().min(1).max(500).optional(),
  /** how many pallets high the block is stacked (1 = no stacking) */
  stack_levels: z.number().int().min(1).max(6).default(2),
  /** pallets side by side on the floor of one block (default: fitted from the block size, 1.2 m per pallet) */
  pallets_per_layer: z.number().int().min(1).max(100).optional(),
  max_weight_kg: z.number().positive().max(1000000).default(20000),
  location_type: z.enum(['RESERVE', 'PICKING']).default('RESERVE'),
  /** first row letter (A) and first column number (1) let a second grid continue the numbering */
  first_row: z.string().regex(/^[A-Z]$/).default('A'),
  first_col: z.number().int().min(1).max(999).default(1),
  /** rows grow away from the origin along +y (default) or along -y (grid drawn from its far edge) */
  rows_direction: z.enum(['UP', 'DOWN']).default('UP'),
  /** positions grow along +x (default) or along -x (numbered from the entrance side) */
  cols_direction: z.enum(['RIGHT', 'LEFT']).default('RIGHT'),
  /** pallets side by side across the block that get their own label (A01-1, A01-2…); the block depth is split among them */
  positions_across: z.number().int().min(1).max(4).default(1),
});
export type CreateFloorBlocksInput = z.infer<typeof zCreateFloorBlocks>;
export const zUpdateLocation = z.object({
  admin_status: z.enum(LOCATION_ADMIN_STATUSES).optional(),
  /** size of an area (rack-less) location: docks, lanes, floor blocks; rack slots take theirs from the rack */
  width_m: z.number().positive().max(100).optional(),
  depth_m: z.number().positive().max(100).optional(),
  block_reason: z.string().trim().max(300).optional(),
  pallet_capacity: z.number().int().min(1).max(500).optional(),
  max_weight_kg: z.number().positive().max(1000000).optional(),
  height_m: z.number().positive().max(30).optional(),
  restrictions: z
    .object({
      allowed_families: z.array(z.string().max(60)).optional(),
      allowed_compatibility_groups: z.array(z.string().max(60)).optional(),
      max_height_cm: z.number().positive().optional(),
      /** the engine never suggests this location by itself; only a person choosing or scanning it puts a pallet there */
      manual_only: z.boolean().optional(),
    })
    .optional(),
  pick_sequence: z.number().int().min(0).optional(),
  x_m: z.number().min(0).max(10000).optional(),
  y_m: z.number().min(0).max(10000).optional(),
  z_m: z.number().min(0).max(100).optional(),
  is_active: z.boolean().optional(),
  reason: zReason.optional(),
});

// ---- inbound ----
export const zCreateContainer = z.object({
  container_number: zCode.max(40),
  supplier_id: zUuid.optional(),
  po_id: zUuid.optional(),
  carrier_id: zUuid.optional(),
  bl_number: z.string().trim().max(80).optional(),
  seal_number: z.string().trim().max(80).optional(),
  plates: z.string().trim().max(40).optional(),
  driver_name: z.string().trim().max(120).optional(),
  scheduled_at: z.coerce.date().optional(),
  dock_location_id: zUuid.optional(),
  notes: zNote,
});
export const zContainerTransition = z.object({
  status: z.enum(CONTAINER_STATUSES),
  version: z.number().int().positive(),
  notes: zNote,
  seal_number: z.string().trim().max(80).optional(),
  plates: z.string().trim().max(40).optional(),
  driver_name: z.string().trim().max(120).optional(),
});

export const zCreateReceipt = z.object({
  container_id: zUuid.optional(),
  po_id: zUuid.optional(),
  receiving_location_id: zUuid,
  notes: zNote,
  /** expected lines when no PO: [{ sku_code, qty, uom_code }] */
  expected: z.array(z.object({ sku_code: zCode, qty: zQty, uom_code: zUom.default('CASE') })).optional(),
});

/** Undo a receiving scan (wrong product or quantity registered twice): removes qty from a pallet still at the dock. */
export const zReceiveUndo = z.object({
  receipt_id: zUuid,
  lpn_code: z.string().trim().min(1).max(30),
  sku_code: zCode,
  qty: zQty,
  uom_code: zUom.default('PIECE'),
  reason: z.string().trim().max(300).optional(),
});

// One physical pallet built during receiving: scanned barcode + counted qty.
export const zReceiveScan = z.object({
  receipt_id: zUuid,
  barcode: zBarcode, // SKU barcode (any packaging level)
  qty: zQty, // in the UoM of the barcode
  uom_code: zUom.optional(), // override the barcode's UoM
  /** add to an existing open LPN of this receipt (mixed pallet) or create a new one */
  lpn_code: z.string().trim().max(30).optional(),
  cases_count: z.number().int().min(0).max(100000).optional(),
  weight_kg: z.number().nonnegative().max(100000).optional(),
  lot: z.string().trim().max(60).optional(),
  /** ISO date YYYY-MM-DD — sent as text end to end to avoid timezone shifts */
  expiry_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD').optional(),
  damaged: z.boolean().default(false),
  note: zNote,
  /** the quantity arrives on this many pallets of the same product: each one is born, closed and gets its put-away (not with lpn_code) */
  pallets: z.number().int().min(1).max(200).default(1),
  /** pieces on each pallet (same UoM as qty; must add up to qty): one pallet per entry, instead of an even split */
  pallet_qtys: z.array(zQty).min(1).max(200).optional(),
});

export const zReopenReceipt = z.object({ reason: zReason });

export const zCloseReceipt = z.object({
  receipt_id: zUuid,
  /** accept shortages/overages (incidents are still created) */
  accept_differences: z.boolean().default(false),
  notes: zNote,
});

// ---- put-away / transfers ----
export const zPutawayScanLpn = z.object({ lpn_code: z.string().trim().min(1).max(30) });
/** Operator picks the destination of a put-away: a location from the list, or "another one" chosen by the engine. */
export const zPutawayChoose = z.object({
  location_code: z.string().trim().min(1).max(40).optional(),
  other: z.boolean().default(false),
});
export const zPutawayConfirm = z.object({
  task_id: zUuid,
  lpn_code: z.string().trim().min(1).max(30),
  location_barcode: zBarcode,
  /** supervisor override: allow a different location with reason */
  override_reason: zReason.optional(),
  authorization_id: zUuid.optional(),
});
export const zTransferStart = z.object({
  lpn_code: z.string().trim().min(1).max(30),
  to_location_barcode: zBarcode,
  reason: z.string().trim().max(300).optional(),
});
export const zTransferComplete = z.object({
  transfer_id: zUuid,
  lpn_code: z.string().trim().min(1).max(30),
  location_barcode: zBarcode,
});
/** One-step relocation of a stored pallet: destination by location code (chosen from the list) or barcode (scanned). */
export const zRelocate = z.object({
  lpn_code: z.string().trim().min(1).max(30),
  location: z.string().trim().min(1).max(64),
  reason: z.string().trim().max(300).optional(),
});
export type RelocateInput = z.infer<typeof zRelocate>;

// ---- assembly (components → finished product) ----
/** One finished pallet: full cases × pieces per case, optionally one incomplete case, and defective pieces found on it. */
export const zAssemblyPallet = z.object({
  cases: z.number().int().min(0).max(10000),
  pieces_per_case: z.number().int().min(1).max(100000),
  /** pieces in the last, incomplete case (0 = none) */
  partial_pieces: z.number().int().min(0).max(100000).default(0),
  /** defective pieces attributed to this pallet (they are scrap) */
  defective: z.number().int().min(0).max(100000).default(0),
}).refine((p) => p.cases > 0 || p.partial_pieces > 0, 'La tarima debe tener al menos una caja o piezas');

export const zAssemblyComplete = z.object({
  /** where the work happens; the new pallets are born here and get a put-away task (omitted or empty → the warehouse's assembly station) */
  station_barcode: z.string().trim().max(64).optional(),
  inputs: z
    .array(z.object({ lpn_code: z.string().trim().min(1).max(30), sku_code: zCode, qty: zQty }))
    .min(1)
    .max(50),
  output: z.object({
    sku_code: zCode,
    lot: z.string().trim().max(60).optional(),
    expiry_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    /** one entry per physical pallet produced; the packing factor is per pallet (cases of 12 today, of 6 tomorrow) */
    pallets: z.array(zAssemblyPallet).min(1).max(50),
  }),
  /** pieces lost during assembly; required to explain any difference between consumed and produced */
  scrap: z.object({ qty: zQty, reason: zReason }).optional(),
  /** "para qué": why this assembly is being done (mandatory: every self-started task states its purpose) */
  notes: z.string().trim().min(5).max(2000),
  /** produced straight for this order: the pallets are outbound and go to its staging lane (no put-away) */
  for_order_number: z.string().trim().max(60).optional(),
});

/** Phase 1 of an assembly: the components are taken to the station and blocked; the order stays open until confirmed. */
export const zAssemblyStart = z.object({
  /** omitted or empty → the warehouse's assembly station (zone ARM, else the first floor area) is used */
  station_barcode: z.string().trim().max(64).optional(),
  inputs: z
    .array(z.object({ lpn_code: z.string().trim().min(1).max(30), sku_code: zCode, qty: zQty }))
    .min(1)
    .max(50),
  output_sku_code: zCode,
  notes: z.string().trim().min(5).max(2000),
  for_order_number: z.string().trim().max(60).optional(),
});
/** Phase 2: what came out (pallets, defective pieces) — the inputs of the open order are consumed here. */
export const zAssemblyFinish = z.object({
  lot: z.string().trim().max(60).optional(),
  expiry_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  pallets: z.array(zAssemblyPallet).min(1).max(50),
  scrap: z.object({ qty: zQty, reason: zReason }).optional(),
  notes: z.string().trim().max(2000).optional(),
  for_order_number: z.string().trim().max(60).optional(),
});
export type AssemblyStartInput = z.infer<typeof zAssemblyStart>;
export type AssemblyFinishInput = z.infer<typeof zAssemblyFinish>;

// ---- tasks an operator creates for themself from the handheld ----
export const SELF_TASK_KINDS = ['PICK', 'COUNT', 'PUTAWAY', 'RECEIPT'] as const;
export const zSelfTask = z.object({
  kind: z.enum(SELF_TASK_KINDS),
  /** PICK: order number · COUNT: location barcode/code · PUTAWAY: LPN code · RECEIPT: optional dock; empty = the warehouse's receiving dock */
  reference: z.string().trim().max(64).default(''),
  /** "para qué": mandatory, audited */
  purpose: z.string().trim().min(5).max(300),
  /** PICK only: when the order does not exist yet it is created here and picked freely (scan pallets over time) */
  new_order: z.object({ customer_code: zCode, destination: z.string().trim().max(500).optional() }).optional(),
});
export type SelfTaskInput = z.infer<typeof zSelfTask>;

/** Order numbers as customers write them: letters, digits, spaces and . _ - / # (e.g. "OC 8834970889", "CASA LEY-12"). */
export const zOrderNumber = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .regex(/^[A-Za-z0-9][A-Za-z0-9 ._\-/#]*$/, 'número de pedido: solo letras, números, espacios y . _ - / #');

/** Manual order captured on the handheld: customer, scanned products with quantities, mandatory purpose. */
export const zHandheldOrder = z.object({
  order_number: zOrderNumber,
  customer_code: zCode,
  destination: z.string().trim().max(500).optional(),
  purpose: z.string().trim().min(5).max(300),
  /** sku_code may be any alias: scanned GTIN, SAE key or WMS code */
  lines: z.array(z.object({ sku_code: z.string().trim().min(1).max(64), qty: zQty, uom_code: zUom.default('PIECE') })).min(1).max(200),
  /** allocate and create my pick task right away */
  start_now: z.boolean().default(false),
});
export type HandheldOrderInput = z.infer<typeof zHandheldOrder>;

/** Re-receive a pallet: what it REALLY holds, product by product (mixed pallets, wrong initial capture). */
export const zLpnRecount = z.object({
  lpn_code: z.string().trim().min(1).max(30),
  purpose: z.string().trim().min(5).max(300),
  lines: z.array(z.object({ sku_code: z.string().trim().min(1).max(64), qty: zQtyOrZero, uom_code: zUom.default('PIECE') })).max(200),
});
export type LpnRecountInput = z.infer<typeof zLpnRecount>;

/** Damaged pieces (merma) reported from the handheld on any pallet that holds the product. */
export const zDamageReport = z.object({
  lpn_code: z.string().trim().min(1).max(30),
  sku_code: z.string().trim().min(1).max(64),
  qty: zQty,
  uom_code: zUom.default('PIECE'),
  reason: z.string().trim().min(3).max(300),
  /** Storage pallet scanned but the pieces were already picked for this order: the order loses them and re-plans. */
  order_number: z.string().trim().min(1).max(64).optional(),
});
export type DamageReportInput = z.infer<typeof zDamageReport>;

/** After a merma was registered on a storage pallet: the pieces actually belonged to an order already picked. */
export const zDamageLinkOrder = z.object({
  order_number: z.string().trim().min(1).max(64),
  sku_code: z.string().trim().min(1).max(64),
  qty: zQty,
  uom_code: zUom.default('PIECE'),
  /** The storage pallet where the merma was registered; the order's pieces go back there as AVAILABLE to compensate. */
  lpn_code: z.string().trim().min(1).max(30).optional(),
  reason: z.string().trim().min(3).max(300),
  /** The merma report being charged to the order (from the user's history). */
  report_id: z.string().uuid().optional(),
});
export type DamageLinkOrderInput = z.infer<typeof zDamageLinkOrder>;

/** Free picking: add a whole pallet (no qty) or part of a single-SKU pallet to the order being built. */
export const zFreePickScan = z.object({
  pick_task_id: zUuid,
  lpn_code: z.string().trim().min(1).max(30),
  qty: zQty.optional(),
  uom_code: z.enum(UOM_CODES).optional(),
});
export type AssemblyCompleteInput = z.infer<typeof zAssemblyComplete>;

// ---- inventory adjustments / quarantine ----
export const zAdjustInventory = z.object({
  lpn_code: z.string().trim().min(1).max(30),
  sku_code: zCode,
  direction: z.enum(['IN', 'OUT']),
  qty: zQty,
  uom_code: zUom.default('PIECE'),
  reason: zReason,
  incident_id: zUuid.optional(),
  authorization_id: zUuid.optional(),
});
export const zStatusChange = z.object({
  lpn_code: z.string().trim().min(1).max(30),
  sku_code: zCode.optional(), // omitted => whole LPN
  action: z.enum(['QUARANTINE', 'RELEASE_QUARANTINE', 'BLOCK', 'UNBLOCK', 'DAMAGE', 'RELEASE_DAMAGE']),
  qty: zQty.optional(), // omitted => all
  reason_code: z.string().trim().max(40).optional(),
  reason: zReason,
});

// ---- replenishment ----
export const zReplenRule = z.object({
  sku_code: zCode,
  pick_location_barcode: zBarcode,
  min_qty: zQtyOrZero,
  max_qty: zQty,
});

// ---- counts ----
export const zCreateCount = z.object({
  count_type: z.enum(COUNT_TYPES),
  location_barcodes: z.array(zBarcode).max(500).optional(),
  /** count_type LPN: the pallets to count (only their own lines are snapshotted) */
  lpn_codes: z.array(z.string().trim().min(1).max(30)).max(200).optional(),
  sku_codes: z.array(zCode).max(500).optional(),
  zone_id: zUuid.optional(),
  abc_class: z.enum(['A', 'B', 'C']).optional(),
  random_sample: z.number().int().min(1).max(500).optional(),
  incident_id: zUuid.optional(),
  scheduled_for: z.coerce.date().optional(),
  assigned_to: zUuid.optional(),
  is_blind: z.boolean().default(true),
  notes: zNote,
});
export const zSubmitCount = z.object({
  count_task_id: zUuid,
  location_barcode: zBarcode,
  lpn_code: z.string().trim().max(30).optional(),
  barcode: zBarcode,
  qty: zQtyOrZero,
  uom_code: zUom.optional(),
  /** moment the handheld scanned the location: the count's observation time (server time when absent or implausible) */
  scanned_at: z.coerce.date().optional(),
});
export const zApproveCount = z.object({
  count_task_id: zUuid,
  decision: z.enum(['APPROVE', 'REJECT']),
  reason: zReason,
});

/** Office decision on a staff request (re-receipt, count with differences). */
export const zRequestDecision = z.object({ decision: z.enum(['APPROVE', 'REJECT']), reason: zReason });
/** Office asks the floor to count a pallet again (it shows up on the handheld, Re-recibir tarima). */
export const zLpnRecountOrder = z.object({ lpn_code: z.string().trim().min(1).max(30), reason: zReason });
/** Handheld: the picker confirms a picked order left the warehouse (or that it is still here). */
export const zShipConfirm = z.object({ order_id: zUuid, note: z.string().trim().max(300).optional() });
/** Office: a user must say which picked orders already left before doing anything else on the handheld. */
export const zShipReviewRequest = z.object({ username: z.string().trim().min(1).max(64), order_ids: z.array(zUuid).max(500).optional() });

// ---- orders ----
export const zOrderLineInput = z.object({
  sku_code: zCode,
  qty: zQty,
  uom_code: zUom.default('PIECE'),
});
export const zCreateOrder = z.object({
  order_number: zCode.max(60),
  customer_code: zCode,
  destination: z.string().trim().max(500).optional(),
  order_date: z.coerce.date().optional(),
  priority: z.number().int().min(1).max(9).default(5),
  external_ref: z.string().trim().max(80).optional(),
  notes: zNote,
  lines: z.array(zOrderLineInput).min(1).max(1000),
});
export const zAllocateOrder = z.object({
  order_id: zUuid,
  strategy: z.enum(ALLOCATION_STRATEGIES).optional(),
  allow_partial: z.boolean().default(false),
});
export const zCancelOrder = z.object({ order_id: zUuid, reason: zReason });
/** Admin: the order left the warehouse without following the flow; inventory is shipped from wherever it was. */
export const zForceDeliver = z.object({ order_id: zUuid, reason: zReason, keep_stock: z.boolean().default(false) });
export const zReopenOrder = z.object({ order_id: zUuid, reason: zReason });
/** Admin: new required quantities for an order that was already picked. Less than picked → the excess returns to stock
 * on a new storage pallet (put-away task); more than picked → the difference is allocated and picked again. qty 0 removes the line. */
export const zAdjustOrderLines = z.object({
  order_id: zUuid,
  reason: zReason,
  lines: z.array(z.object({ sku_code: z.string().trim().min(1).max(64), qty: z.coerce.bigint().nonnegative(), uom_code: zUom.default('PIECE') })).min(1).max(200),
});

// ---- picking ----
export const zPickScan = z
  .object({
    pick_task_id: zUuid,
    line_id: zUuid,
    step: z.enum(['LOCATION', 'LPN', 'QTY']),
    scanned: z.string().trim().min(1).max(64).optional(),
    qty: zQty.optional(),
    uom_code: zUom.optional(),
  })
  .refine((v) => v.step !== 'QTY' || (v.qty !== undefined && v.uom_code !== undefined), { message: 'qty and uom_code are required for the QTY step', path: ['uom_code'] })
  .refine((v) => v.step === 'QTY' || (v.scanned !== undefined && v.scanned.length > 0), { message: 'scanned is required', path: ['scanned'] });
export const zPickShort = z.object({ pick_task_id: zUuid, line_id: zUuid, reason: zReason });
/** The picker closes the outbound pallet being filled (it is full / goes elsewhere): the next pieces start a new one. */
export const zClosePallet = z.object({ pick_task_id: zUuid, destination: z.string().trim().max(120).optional() });
/** Delivery destination (CEDIS / store) of one outbound pallet; empty clears it. */
export const zPalletDestination = z.object({ lpn_code: z.string().trim().min(1).max(30), destination: z.string().trim().max(120) });
/** Part of an outbound pallet moves to another pallet of the same order (new one, or an existing one scanned). */
export const zSplitPallet = z.object({
  from_lpn_code: z.string().trim().min(1).max(30),
  sku_code: z.string().trim().min(1).max(64),
  qty: zQty,
  uom_code: zUom.default('PIECE'),
  to_lpn_code: z.string().trim().max(30).optional(),
  destination: z.string().trim().max(120).optional(),
});
/** Unir tarimas: everything on a small storage pallet goes onto another storage pallet of the same model(s). */
export const zMergePallet = z.object({
  from_lpn_code: z.string().trim().min(1).max(30),
  to_lpn_code: z.string().trim().min(1).max(30),
});
export const zStageLpn = z.object({
  lpn_code: z.string().trim().min(1).max(30),
  staging_location_barcode: zBarcode,
});

// ---- verification ----
export const zStartVerification = z.object({ order_id: zUuid, authorization_id: zUuid.optional() });
export const zVerifyScan = z.object({
  verification_id: zUuid,
  lpn_code: z.string().trim().min(1).max(30),
  barcode: zBarcode,
  qty: zQty,
  uom_code: zUom.optional(),
});
export const zCompleteVerification = z.object({ verification_id: zUuid });

// ---- shipments / loading ----
export const zCreateShipment = z.object({
  carrier_id: zUuid.optional(),
  vehicle: z.string().trim().max(80).optional(),
  plates: z.string().trim().max(40).optional(),
  driver_name: z.string().trim().max(120).optional(),
  destination: z.string().trim().max(500).optional(),
  dock_location_id: zUuid.optional(),
  order_ids: z.array(zUuid).max(200).default([]),
  notes: zNote,
});
export const zLoadScan = z.object({
  shipment_id: zUuid,
  lpn_code: z.string().trim().min(1).max(30),
  dock_location_barcode: zBarcode.optional(),
});
export const zReleaseShipment = z.object({ shipment_id: zUuid, version: z.number().int().positive() });

// ---- incidents ----
export const zCreateIncident = z.object({
  incident_type: z.enum(INCIDENT_TYPES),
  severity: z.enum(INCIDENT_SEVERITIES).default('MEDIUM'),
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().max(5000).optional(),
  entity_type: z.string().trim().max(40).optional(),
  entity_id: z.string().trim().max(64).optional(),
  sku_code: zCode.optional(),
  lpn_code: z.string().trim().max(30).optional(),
  location_barcode: zBarcode.optional(),
  order_id: zUuid.optional(),
  shipment_id: zUuid.optional(),
  receipt_id: zUuid.optional(),
  qty: zQty.optional(),
  assigned_to: zUuid.optional(),
});
export const zResolveIncident = z.object({
  status: z.enum(['IN_REVIEW', 'RESOLVED', 'CLOSED', 'REJECTED']),
  resolution: z.string().trim().max(5000).optional(),
  comment: z.string().trim().max(5000).optional(),
});

// ---- returns ----
export const zCreateReturn = z.object({
  customer_code: zCode,
  original_order_number: z.string().trim().max(60).optional(),
  reason: z.string().trim().max(500).optional(),
  lines: z.array(z.object({ sku_code: zCode, qty: zQty, uom_code: zUom.default('PIECE') })).min(1),
});
/** Quick return from the handheld: the pieces go straight onto a pallet that already holds the product (or, if damaged, to the returns area). */
export const zQuickReturn = z.object({
  sku_code: zCode,
  qty: zQty,
  uom_code: zUom.default('PIECE'),
  damaged: z.boolean().default(false),
  /** destination pallet (required unless damaged) */
  to_lpn_code: z.string().trim().max(30).optional(),
  /** what the operator scanned at the rack to confirm: the pallet's LPN or the location (code or barcode) */
  scanned: z.string().trim().max(64).optional(),
  customer_code: zCode.optional(),
  original_order_number: z.string().trim().max(60).optional(),
  note: z.string().trim().max(300).optional(),
  /** whole pallets coming back: this many NEW pallets are born at the returns area (available, with put-away; damaged → DAMAGED). to_lpn_code/scanned not needed. */
  new_pallets: z.number().int().min(0).max(200).default(0),
  /** receive onto an OPEN return (reopened or formal) instead of creating a new closed one: a line is added to it */
  return_id: zUuid.optional(),
});
export type QuickReturnInput = z.infer<typeof zQuickReturn>;

export const zReceiveReturnLine = z.object({
  return_id: zUuid,
  line_id: zUuid,
  qty: zQty,
  uom_code: zUom,
  returns_location_barcode: zBarcode,
  /** the quantity arrives on this many pallets: the line is split, one pallet each */
  pallets: z.number().int().min(1).max(200).default(1),
});
export const zReopenReturn = z.object({ reason: zReason });
/** A pallet of an open return that is really several: split it evenly, every pallet gets a put-away task to choose its spot. */
export const zSplitReturnPallet = z.object({
  return_id: zUuid,
  lpn_code: z.string().trim().min(1).max(30),
  /** equal split into this many pallets… */
  pallets: z.number().int().min(2).max(50).optional(),
  /** …or the pieces per pallet; the sum must be what the return received. When the pallet also holds pieces that are
   *  not from the return, every part goes to a NEW pallet and the original keeps only those other pieces. */
  parts: z.array(zQty).min(1).max(50).optional(),
}).refine((v) => v.pallets || v.parts, { message: 'pallets o parts' });
export const zClassifyReturnLine = z.object({
  return_id: zUuid,
  line_id: zUuid,
  disposition: z.enum(RETURN_DISPOSITIONS),
  qty: zQty,
  reason: zReason,
});

// ---- labels ----
export const zPrintLabel = z.object({
  label_type: z.enum(LABEL_TYPES),
  entity_id: z.string().trim().min(1).max(64),
  printer_id: zUuid.optional(),
  copies: z.number().int().min(1).max(10).default(1),
  reprint_reason: zReason.optional(),
  /** print again even when the same label was sent or queued moments ago (the duplicate guard is skipped) */
  force: z.boolean().default(false),
});

// ---- authorizations ----
export const zAuthorize = z.object({
  exception_type: z.enum(EXCEPTION_TYPES),
  entity_type: z.string().trim().min(1).max(60),
  entity_id: z.string().trim().min(1).max(64),
  requested_by: zUuid.optional(),
  reason: zReason,
});

/** Supervisor authorizes an exception right on the operator's handheld with their own credentials (no ID to copy). */
export const zInlineAuthorize = z.object({
  username: z.string().trim().min(1).max(60),
  password: z.string().min(1).max(200),
  /** TOTP code when the supervisor has MFA */
  code: z.string().trim().regex(/^\d{6}$/).optional(),
  exception_type: z.enum(EXCEPTION_TYPES),
  entity_type: z.string().trim().min(1).max(60),
  entity_id: z.string().trim().min(1).max(64),
  reason: zReason,
});

// ---- delivery calendar (whiteboard → handheld + TV board) ----
export const zDelivery = z.object({
  title: z.string().trim().min(1).max(120),
  customer_code: zCode.optional(),
  order_number: z.string().trim().max(60).optional(),
  delivery_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD').refine((d) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().startsWith(d), 'Fecha inválida'),
  delivery_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'HH:MM').optional(),
  notes: z.string().trim().max(500).optional(),
});
export const zDeliveryUpdate = zDelivery.partial().extend({ status: z.enum(['PLANNED', 'DONE', 'CANCELLED']).optional() });
export type DeliveryInput = z.infer<typeof zDelivery>;

// ---- settings ----
export const zSettings = z.object({
  allocation_strategy: z.enum(ALLOCATION_STRATEGIES).optional(),
  session_ttl_hours: z.number().int().min(1).max(72).optional(),
  require_mfa_for_admin: z.boolean().optional(),
  auto_print_lpn_labels: z.boolean().optional(),
  /** days a browser may skip the second factor after "remember this device" (0 disables the option) */
  mfa_trusted_device_days: z.number().int().min(0).max(90).optional(),
  /** platform orders (Walmart/HEB POs) dated before this day are never imported: the go-live cutoff */
  orders_import_since: z.union([z.literal(''), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]).optional(),
  /** the handheld may build an order by scanning pallets (no lines in advance); off = every order needs its lines first */
  free_pick_enabled: z.boolean().optional(),
  /** customer codes (comma separated) whose orders go straight to picking when imported or captured: accepted, planned, task created */
  auto_pick_customer_codes: z.string().trim().max(500).optional(),
  /** every order imported from the orders platform (SAE) goes straight to picking, whatever the customer */
  auto_pick_imported_orders: z.boolean().optional(),
});

export type LoginInput = z.infer<typeof zLogin>;
export type CreateSkuInput = z.infer<typeof zCreateSku>;
export type ReceiveScanInput = z.infer<typeof zReceiveScan>;
export type ReceiveUndoInput = z.infer<typeof zReceiveUndo>;
export type CreateOrderInput = z.infer<typeof zCreateOrder>;
