// Excel template for a bulk import: the data sheet plus the reference catalogues the person filling it needs
// (our SKUs with every SAE key/GTIN, the location codes, customers/suppliers) and a filling guide.
// The import parser reads only the FIRST sheet, so the data sheet must stay first.
import ExcelJS from 'exceljs';
import type { ImportType } from '@wms/shared';
import { getDb } from '../../db.js';
import { TEMPLATES } from './service.js';

type Help = { desc: string; required: boolean; example: string };

const GENERIC_HELP: Record<string, Help> = {
  sku: { desc: 'Código WMS del producto o cualquiera de sus alias: clave de SAE tal como viene en la caja o GTIN. Ver pestaña SKUs.', required: true, example: '636570' },
  qty: { desc: 'Cantidad contada, número entero sin decimales, en la unidad indicada en uom_code.', required: true, example: '40' },
  uom_code: { desc: 'Unidad de la cantidad: PIECE (piezas), CASE (cajas), INNER, PALLET. Vacío = PIECE.', required: false, example: 'CASE' },
  pieces_per_case: { desc: 'Solo con uom_code = CASE: cuántas piezas trae cada caja contada en ESTA fila. Un mismo artículo puede venir con distinto factor de empaque, por eso se escribe aquí y no se toma del catálogo. Si se deja vacío se usa "Piezas por caja" de la pestaña SKUs.', required: false, example: '6' },
  location_code: { desc: 'Ubicación: escanea la etiqueta del hueco directamente (LOC-ALM-A-R01-N01-P01) o escribe el código sin el prefijo (ALM-A-R01-N01-P01); las dos formas valen. Ver pestaña Ubicaciones.', required: true, example: 'LOC-ALM-A-R01-N01-P01' },
  lot: { desc: 'Lote impreso en el producto. Obligatorio solo si el SKU requiere lote (pestaña SKUs).', required: false, example: 'L2409' },
  expiry_date: { desc: 'Caducidad en formato AAAA-MM-DD. Obligatoria solo si el SKU requiere caducidad.', required: false, example: '2027-03-31' },
  lpn: { desc: 'Nombre de la tarima. Vacío = todas las filas de la misma ubicación son UNA tarima (una posición = una tarima). Solo si en una misma ubicación hay dos tarimas, ponles nombres distintos (TARIMA-A, TARIMA-B).', required: false, example: '' },
  customer_code: { desc: 'Código del cliente. Ver pestaña Clientes.', required: true, example: 'CLI-001' },
  supplier_code: { desc: 'Código del proveedor. Ver pestaña Proveedores.', required: true, example: 'PROV-001' },
  order_number: { desc: 'Número de pedido; las filas con el mismo número forman un pedido.', required: true, example: 'PED-48571' },
  po_number: { desc: 'Número de orden de compra; las filas con el mismo número forman una OC.', required: true, example: 'OC-2026-001' },
  order_date: { desc: 'Fecha AAAA-MM-DD.', required: false, example: '2026-09-01' },
  expected_date: { desc: 'Fecha esperada de llegada AAAA-MM-DD.', required: false, example: '2026-09-15' },
  priority: { desc: 'Prioridad 1 (urgente) a 5.', required: false, example: '3' },
  destination: { desc: 'Destino o sucursal.', required: false, example: 'CEDIS Monterrey' },
  barcode: { desc: 'Código de barras completo.', required: true, example: '7501234567890' },
  description: { desc: 'Descripción del producto.', required: true, example: 'Olla express 6L' },
};
const REQUIRED_BY_TYPE: Partial<Record<ImportType, string[]>> = {
  INITIAL_INVENTORY: ['location_code', 'sku', 'qty'],
  ORDERS: ['order_number', 'customer_code', 'sku', 'qty'],
  PURCHASE_ORDERS: ['po_number', 'supplier_code', 'sku', 'qty'],
  BARCODES: ['sku', 'barcode'],
  SKUS: ['sku', 'description'],
  SKU_MEASURES: ['sku'],
};

const HEAD_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F3A5F' } };
const REQ_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF3CD' } };

function styleHeader(ws: ExcelJS.Worksheet, n: number) {
  const row = ws.getRow(1);
  for (let c = 1; c <= n; c++) {
    const cell = row.getCell(c);
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = HEAD_FILL;
    cell.alignment = { vertical: 'middle' };
  }
  row.height = 20;
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: n } };
}

export interface XlsxTemplateSummary {
  sheets: string[];
  skus: number;
  locations: number;
}

/**
 * Measurements workbook (import SKU_MEASURES): every active product on its own row with what the WMS already knows,
 * the cells to fill in yellow and the pallet figures calculated from them. It is both the template and the export:
 * fill it, save it and upload it back in Importaciones → SKU_MEASURES.
 */
async function measuresXlsx(): Promise<{ buffer: Buffer; summary: XlsxTemplateSummary }> {
  const db = getDb();
  const skus = await db.skus.findMany({ where: { is_active: true, merged_into_id: null }, include: { uoms: true } });
  const stock = await db.$queryRaw<{ sku_id: string; qty: bigint }[]>`
    SELECT b.sku_id, sum(b.qty)::bigint AS qty FROM inventory_balances b JOIN lpns l ON l.id = b.lpn_id
     WHERE b.qty > 0 AND l.status NOT IN ('CONSUMED','CANCELLED','SHIPPED') GROUP BY b.sku_id`;
  const stockBy = new Map(stock.map((r) => [r.sku_id, Number(r.qty)]));
  const rows = skus
    .map((s) => ({ s, qty: stockBy.get(s.id) ?? 0 }))
    .sort((a, b) => Number(b.qty > 0) - Number(a.qty > 0) || (a.s.family ?? 'ZZZ').localeCompare(b.s.family ?? 'ZZZ') || a.s.code.localeCompare(b.s.code));

  const wb = new ExcelJS.Workbook();
  wb.creator = 'WMS';
  wb.created = new Date();
  const ws = wb.addWorksheet('Medidas', { properties: { tabColor: { argb: 'FF1F3A5F' } } });
  type Col = { key: string; width: number; kind: 'info' | 'fill' | 'calc'; note: string };
  const cols: Col[] = [
    { key: 'sku', width: 18, kind: 'info', note: 'Clave del producto en el WMS. No la cambies: con ella se identifica la fila.' },
    { key: 'descripcion', width: 44, kind: 'info', note: 'Solo informativo.' },
    { key: 'gtin', width: 16, kind: 'info', note: 'Código de barras de la pieza. Solo informativo.' },
    { key: 'familia', width: 12, kind: 'info', note: 'Solo informativo.' },
    { key: 'existencia_piezas', width: 13, kind: 'info', note: 'Piezas en el almacén hoy. Sirve para empezar por lo que sí tienes.' },
    { key: 'piezas_por_caja', width: 11, kind: 'fill', note: 'CAJA MASTER: cuántas piezas trae.' },
    { key: 'caja_largo_cm', width: 11, kind: 'fill', note: 'CAJA MASTER: largo en centímetros.' },
    { key: 'caja_ancho_cm', width: 11, kind: 'fill', note: 'CAJA MASTER: ancho en centímetros.' },
    { key: 'caja_alto_cm', width: 11, kind: 'fill', note: 'CAJA MASTER: alto en centímetros.' },
    { key: 'caja_peso_kg', width: 11, kind: 'fill', note: 'CAJA MASTER: peso bruto en kilos (opcional).' },
    { key: 'producto_profundidad_cm', width: 13, kind: 'fill', note: 'PRODUCTO (una pieza): profundidad en centímetros.' },
    { key: 'producto_ancho_cm', width: 11, kind: 'fill', note: 'PRODUCTO (una pieza): anchura en centímetros.' },
    { key: 'producto_alto_cm', width: 11, kind: 'fill', note: 'PRODUCTO (una pieza): altura en centímetros.' },
    { key: 'cajas_por_cama', width: 11, kind: 'fill', note: 'TARIMA: cajas master que caben en una cama (una capa).' },
    { key: 'camas_por_tarima', width: 11, kind: 'fill', note: 'TARIMA: cuántas camas se estiban.' },
    { key: 'cajas_por_tarima_calc', width: 12, kind: 'calc', note: 'Calculado: cajas por cama × camas. No se importa.' },
    { key: 'piezas_por_tarima_calc', width: 12, kind: 'calc', note: 'Calculado: piezas por caja × cajas por tarima. No se importa.' },
    { key: 'altura_tarima_cm_calc', width: 12, kind: 'calc', note: 'Calculado: camas × alto de caja + 15 cm de la tarima. No se importa.' },
  ];
  ws.columns = cols.map((c) => ({ header: c.key, key: c.key, width: c.width }));
  const FILL: Record<Col['kind'], string> = { info: 'FFE5E7EB', fill: 'FFFFF7CC', calc: 'FFDBEAFE' };
  const HEAD: Record<Col['kind'], string> = { info: 'FF475569', fill: 'FFB45309', calc: 'FF1D4ED8' };
  const head = ws.getRow(1);
  head.height = 44;
  cols.forEach((c, i) => {
    const cell = head.getCell(i + 1);
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEAD[c.kind] } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.note = c.note;
  });
  ws.getColumn('sku').numFmt = '@';
  ws.getColumn('gtin').numFmt = '@';
  const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  let filled = 0;
  rows.forEach(({ s, qty }, idx) => {
    const r = idx + 2;
    const caseQ = s.uoms.find((u) => u.uom_code === 'CASE')?.base_qty;
    const row = ws.addRow({
      sku: s.code,
      descripcion: s.description,
      gtin: s.gtin ?? '',
      familia: s.family ?? '',
      existencia_piezas: qty,
      piezas_por_caja: caseQ ? Number(caseQ) : null,
      caja_largo_cm: n(s.case_length_cm),
      caja_ancho_cm: n(s.case_width_cm),
      caja_alto_cm: n(s.case_height_cm),
      caja_peso_kg: n(s.case_weight_kg),
      producto_profundidad_cm: n(s.product_depth_cm),
      producto_ancho_cm: n(s.product_width_cm),
      producto_alto_cm: n(s.product_height_cm),
      cajas_por_cama: s.cases_per_layer,
      camas_por_tarima: s.layers_per_pallet,
    });
    if (caseQ || s.case_length_cm || s.product_width_cm || s.cases_per_layer) filled++;
    row.getCell(16).value = { formula: `IF(AND(N${r}<>"",O${r}<>""),N${r}*O${r},"")` };
    row.getCell(17).value = { formula: `IF(AND(F${r}<>"",N${r}<>"",O${r}<>""),F${r}*N${r}*O${r},"")` };
    row.getCell(18).value = { formula: `IF(AND(I${r}<>"",O${r}<>""),O${r}*I${r}+15,"")` };
    cols.forEach((c, i) => {
      const cell = row.getCell(i + 1);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: FILL[c.kind] } };
      cell.border = { bottom: { style: 'hair', color: { argb: 'FFCBD5E1' } }, right: { style: 'hair', color: { argb: 'FFCBD5E1' } } };
      if (c.kind === 'fill') cell.dataValidation = { type: 'decimal', operator: 'greaterThan', formulae: [0], allowBlank: true, showErrorMessage: true, errorStyle: 'stop', errorTitle: 'Medida', error: 'Escribe solo el número, mayor que cero (sin "cm" ni "kg").' };
    });
  });
  ws.views = [{ state: 'frozen', ySplit: 1, xSplit: 2 }];
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };

  const ins = wb.addWorksheet('Instrucciones', { properties: { tabColor: { argb: 'FF6B7280' } } });
  ins.columns = [{ header: 'Paso', key: 'a', width: 14 }, { header: 'Qué hacer', key: 'b', width: 110 }];
  styleHeader(ins, 2);
  [
    ['Colores', 'GRIS = datos del producto, no se tocan. AMARILLO = lo que hay que llenar. AZUL = se calcula solo, no se importa.'],
    ['Qué llenar', 'Caja master: piezas por caja, largo, ancho, alto (cm) y peso (kg, opcional). Producto (una pieza): profundidad, anchura y altura (cm). Tarima: cajas por cama y camas por tarima.'],
    ['Cómo', 'Escribe solo el número (20, 12.5). No hace falta llenar todo: una celda vacía deja el dato como está en el WMS. Lo que ya venía lleno es lo que el WMS tiene hoy; si lo cambias, se actualiza.'],
    ['Orden', 'Arriba están los productos con existencia, por familia. Usa el filtro del encabezado para ver una familia o buscar una clave.'],
    ['No cambies', 'La columna sku ni los encabezados de la fila 1. Puedes borrar filas que no vayas a llenar; no agregues productos que no existan en el WMS.'],
    ['Subirlo', 'Guarda como .xlsx y súbelo en WMS → Importaciones → tipo SKU_MEASURES. Primero "Validar" (marca fila y columna de cualquier error) y luego "Aplicar".'],
    ['Otra vez', 'Para seguir capturando después, descarga de nuevo esta plantilla: siempre sale con lo último que tiene el WMS.'],
  ].forEach(([a, b]) => {
    const row = ins.addRow({ a, b });
    row.getCell(1).font = { bold: true };
    row.getCell(2).alignment = { wrapText: true, vertical: 'top' };
  });
  const buffer = Buffer.from(await wb.xlsx.writeBuffer());
  return { buffer, summary: { sheets: ['Medidas', 'Instrucciones'], skus: rows.length, locations: filled } };
}

export async function templateXlsx(type: ImportType): Promise<{ buffer: Buffer; summary: XlsxTemplateSummary }> {
  if (type === 'SKU_MEASURES') return measuresXlsx();
  const db = getDb();
  const t = TEMPLATES[type];
  const required = new Set(REQUIRED_BY_TYPE[type] ?? t.columns.slice(0, 2));
  const HELP: Record<string, Help> = { ...GENERIC_HELP };
  if (type === 'ORDERS') HELP.qty = { desc: 'Cantidad pedida, número entero, en la unidad de uom_code (CASE = cajas, PIECE = piezas).', required: true, example: '10' };
  if (type === 'PURCHASE_ORDERS') HELP.qty = { desc: 'Cantidad esperada, número entero, en la unidad de uom_code.', required: true, example: '400' };
  if (type === 'ORDERS') HELP.order_number = { desc: 'Número de pedido u orden de compra del cliente (por ejemplo la OC de Walmart). Todas las filas con el mismo número forman un pedido; una fila por producto.', required: true, example: '8834970889' };
  const wb = new ExcelJS.Workbook();
  wb.creator = 'WMS';
  wb.created = new Date();

  // 1) data sheet — first, header only (the example lives in Instrucciones so it is never imported by accident)
  const data = wb.addWorksheet(type, { properties: { tabColor: { argb: 'FF1F3A5F' } } });
  data.columns = t.columns.map((c) => ({ header: c, key: c, width: Math.max(16, c.length + 4) }));
  styleHeader(data, t.columns.length);
  t.columns.forEach((c, i) => {
    if (required.has(c)) data.getRow(1).getCell(i + 1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFB45309' } };
    if (c === 'expiry_date' || c.endsWith('_date')) data.getColumn(i + 1).numFmt = '@';
    if (c === 'sku' || c === 'barcode' || c === 'lot' || c === 'lpn' || c === 'location_code') data.getColumn(i + 1).numFmt = '@'; // keep leading zeros
    if (c === 'location_code') data.getColumn(i + 1).width = 26;
  });
  const DATA_ROWS = 2000;
  const uomCol = t.columns.indexOf('uom_code');
  if (uomCol >= 0) {
    for (let r = 2; r <= DATA_ROWS; r++) {
      data.getCell(r, uomCol + 1).dataValidation = { type: 'list', allowBlank: true, formulae: ['"PIECE,CASE,INNER,PALLET"'], showErrorMessage: true, errorStyle: 'stop', errorTitle: 'Unidad', error: 'Usa PIECE, CASE, INNER o PALLET (o deja vacío = piezas).' };
    }
  }
  for (const [name, title] of [['qty', 'Cantidad'], ['pieces_per_case', 'Piezas por caja']] as const) {
    const col = t.columns.indexOf(name);
    if (col < 0) continue;
    for (let r = 2; r <= DATA_ROWS; r++) {
      data.getCell(r, col + 1).dataValidation = { type: 'whole', operator: 'greaterThan', formulae: [0], showErrorMessage: true, errorStyle: 'stop', errorTitle: title, error: 'Número entero mayor que cero.' };
    }
  }

  const prioCol = t.columns.indexOf('priority');
  if (prioCol >= 0) for (let r = 2; r <= DATA_ROWS; r++) data.getCell(r, prioCol + 1).dataValidation = { type: 'whole', operator: 'between', formulae: [1, 5], allowBlank: true, showErrorMessage: true, errorStyle: 'stop', errorTitle: 'Prioridad', error: '1 = urgente … 5 = normal (o vacío).' };
  const sheets: string[] = [type];
  let skuCount = 0;
  let locCount = 0;

  // 2) SKUs catalogue (every file that references a product, except the SKU catalogue import itself)
  if (t.columns.includes('sku') && type !== 'SKUS') {
    const skus = await db.skus.findMany({ where: { is_active: true }, orderBy: { code: 'asc' }, include: { barcodes: { orderBy: { barcode: 'asc' } }, uoms: true } });
    skuCount = skus.length;
    const ws = wb.addWorksheet('SKUs', { properties: { tabColor: { argb: 'FF2F7D4F' } } });
    ws.columns = [
      { header: 'Código WMS', key: 'code', width: 22 },
      { header: 'Descripción', key: 'desc', width: 48 },
      { header: 'GTIN', key: 'gtin', width: 16 },
      { header: 'Claves SAE / alias (cualquiera sirve en la columna sku)', key: 'alias', width: 52 },
      { header: 'Piezas por caja', key: 'case', width: 14 },
      { header: 'Cajas por pallet', key: 'pallet', width: 14 },
      { header: 'Requiere lote', key: 'lot', width: 12 },
      { header: 'Requiere caducidad', key: 'exp', width: 16 },
      { header: 'Familia', key: 'family', width: 18 },
      { header: 'Modelo', key: 'model', width: 18 },
    ];
    styleHeader(ws, 10);
    ws.getColumn('gtin').numFmt = '@';
    ws.getColumn('alias').numFmt = '@';
    for (const s of skus) {
      const caseQ = s.uoms.find((u) => u.uom_code === 'CASE')?.base_qty;
      const palletQ = s.uoms.find((u) => u.uom_code === 'PALLET')?.base_qty;
      const alias = s.barcodes.map((b) => b.barcode).filter((b) => b !== s.code && b !== s.gtin);
      ws.addRow({
        code: s.code,
        desc: s.description,
        gtin: s.gtin ?? '',
        alias: alias.join(' ; '),
        case: caseQ ? Number(caseQ) : '',
        pallet: caseQ && palletQ ? Number(palletQ / caseQ) : '',
        lot: s.requires_lot ? 'SÍ' : 'no',
        exp: s.requires_expiry ? 'SÍ' : 'no',
        family: s.family ?? '',
        model: s.model_code ?? '',
      });
    }
    sheets.push('SKUs');
    const skuCol = t.columns.indexOf('sku');
    if (skuCount > 0 && skuCol >= 0) {
      // warning (not stop): aliases typed from the box are valid too
      for (let r = 2; r <= DATA_ROWS; r++) {
        data.getCell(r, skuCol + 1).dataValidation = { type: 'list', allowBlank: true, formulae: [`SKUs!$A$2:$A$${skuCount + 1}`], showErrorMessage: true, errorStyle: 'warning', errorTitle: 'SKU no está en la lista', error: 'No coincide con un Código WMS. Si es una clave de SAE o un GTIN de la pestaña SKUs, acepta; si no, revísalo.' };
      }
    }
  }

  // 3) Locations catalogue
  if (t.columns.includes('location_code')) {
    const locs = await db.locations.findMany({ where: { is_active: true, admin_status: 'ACTIVE' }, orderBy: { code: 'asc' }, include: { zone: { select: { code: true, name: true } }, warehouse: { select: { code: true } } } });
    locCount = locs.length;
    const ws = wb.addWorksheet('Ubicaciones', { properties: { tabColor: { argb: 'FFB45309' } } });
    ws.columns = [
      { header: 'Código de barras (escanear)', key: 'barcode', width: 26 },
      { header: 'Código (location_code)', key: 'code', width: 24 },
      { header: 'Tipo', key: 'type', width: 12 },
      { header: 'Zona', key: 'zone', width: 22 },
      { header: 'Almacén', key: 'wh', width: 12 },
      { header: 'Módulo', key: 'bay', width: 8 },
      { header: 'Nivel', key: 'level', width: 8 },
      { header: 'Posición', key: 'pos', width: 8 },
    ];
    styleHeader(ws, 8);
    for (const l of locs) {
      ws.addRow({ barcode: l.barcode, code: l.code, type: l.location_type, zone: l.zone ? `${l.zone.code} · ${l.zone.name}` : '', wh: l.warehouse.code, bay: l.bay ?? '', level: l.level ?? '', pos: l.position ?? '' });
    }
    sheets.push('Ubicaciones');
    const locCol = t.columns.indexOf('location_code');
    if (locCount > 0 && locCol >= 0) {
      for (let r = 2; r <= DATA_ROWS; r++) {
        // list = barcodes (what the scanner types); typing the bare code is also valid, so this is a warning, never a stop
        data.getCell(r, locCol + 1).dataValidation = { type: 'list', allowBlank: true, formulae: [`Ubicaciones!$A$2:$A$${locCount + 1}`], showErrorMessage: true, errorStyle: 'warning', errorTitle: 'Ubicación', error: 'No coincide con una etiqueta escaneada (LOC-…). Si escribiste el código sin LOC-, acepta; si no, revisa la pestaña Ubicaciones.' };
      }
    }
  }

  // 4) Customers / suppliers
  if (t.columns.includes('customer_code')) {
    const rows = await db.customers.findMany({ where: { is_active: true }, orderBy: { code: 'asc' }, select: { code: true, name: true, tax_id: true } });
    const ws = wb.addWorksheet('Clientes');
    ws.columns = [{ header: 'Código (customer_code)', key: 'code', width: 22 }, { header: 'Nombre', key: 'name', width: 44 }, { header: 'RFC', key: 'tax_id', width: 16 }];
    styleHeader(ws, 3);
    rows.forEach((r) => ws.addRow({ code: r.code, name: r.name, tax_id: r.tax_id ?? '' }));
    sheets.push('Clientes');
    const col = t.columns.indexOf('customer_code');
    if (rows.length && col >= 0) for (let r = 2; r <= DATA_ROWS; r++) data.getCell(r, col + 1).dataValidation = { type: 'list', allowBlank: true, formulae: [`Clientes!$A$2:$A$${rows.length + 1}`], showErrorMessage: true, errorStyle: 'stop', errorTitle: 'Cliente', error: 'Elige el código exacto de la pestaña Clientes.' };
  }
  if (t.columns.includes('supplier_code')) {
    const rows = await db.suppliers.findMany({ where: { is_active: true }, orderBy: { code: 'asc' }, select: { code: true, name: true, tax_id: true } });
    const ws = wb.addWorksheet('Proveedores');
    ws.columns = [{ header: 'Código (supplier_code)', key: 'code', width: 22 }, { header: 'Nombre', key: 'name', width: 44 }, { header: 'RFC', key: 'tax_id', width: 16 }];
    styleHeader(ws, 3);
    rows.forEach((r) => ws.addRow({ code: r.code, name: r.name, tax_id: r.tax_id ?? '' }));
    sheets.push('Proveedores');
    const col = t.columns.indexOf('supplier_code');
    if (rows.length && col >= 0) for (let r = 2; r <= DATA_ROWS; r++) data.getCell(r, col + 1).dataValidation = { type: 'list', allowBlank: true, formulae: [`Proveedores!$A$2:$A$${rows.length + 1}`], showErrorMessage: true, errorStyle: 'stop', errorTitle: 'Proveedor', error: 'Elige el código exacto de la pestaña Proveedores.' };
  }

  // 5) Instructions
  const ins = wb.addWorksheet('Instrucciones', { properties: { tabColor: { argb: 'FF6B7280' } } });
  ins.columns = [
    { header: 'Columna', key: 'col', width: 18 },
    { header: 'Obligatoria', key: 'req', width: 12 },
    { header: 'Qué se captura', key: 'desc', width: 90 },
    { header: 'Ejemplo', key: 'ex', width: 22 },
  ];
  styleHeader(ins, 4);
  t.columns.forEach((c, i) => {
    const h = HELP[c];
    const row = ins.addRow({ col: c, req: required.has(c) ? 'SÍ' : 'no', desc: h?.desc ?? t.description, ex: h?.example ?? t.example[i] ?? '' });
    if (required.has(c)) row.getCell(2).fill = REQ_FILL;
    row.getCell(3).alignment = { wrapText: true, vertical: 'top' };
  });
  ins.addRow({});
  const notes = [
    `Captura solo en la pestaña "${type}" (la primera). El sistema ignora las demás pestañas: son catálogos de consulta.`,
    'No cambies ni muevas los encabezados de la fila 1. Una fila por registro; sin filas vacías intermedias.',
    'Guarda como .xlsx y súbelo en WMS → Importaciones → tipo ' + type + '. Primero "Validar": si hay un solo error en cualquier fila, no se aplica nada.',
    'Corrige los errores que marque (fila y columna), vuelve a subir, valida de nuevo y entonces "Aplicar". Un mismo archivo no se puede aplicar dos veces.',
  ];
  if (type === 'INITIAL_INVENTORY') {
    notes.push(
      'Cada fila (o grupo de filas con el mismo lpn) crea una tarima real con etiqueta LPN. Imprime esas etiquetas en Etiquetas → LPN y pégalas en la tarima.',
      'Si contaste cajas: uom_code = CASE, qty = número de cajas y pieces_per_case = piezas que trae cada caja de esa fila (el mismo artículo puede venir en cajas de distinto tamaño). Piezas = qty × pieces_per_case.',
      'Una ubicación puede tener varias filas (varios productos o cajas completas + una caja abierta): con lpn vacío todas van en la misma tarima. Un lpn distinto por fila solo si de verdad hay varias tarimas en esa posición.',
    );
  }
  if (type === 'ORDERS') {
    notes.push(
      'Un pedido = varias filas con el mismo order_number (una por producto). customer_code sale de la pestaña Clientes (WALMART, HEB…).',
      'Al aplicar, el pedido entra en estatus Importado: el supervisor lo acepta y asigna inventario, y aparece en Surtir del handheld. Los pedidos de la plataforma (Walmart) llegan solos; este archivo es para pedidos que no vienen de ahí.',
    );
  }
  notes.forEach((n, i) => {
    const row = ins.addRow({ col: `Paso ${i + 1}`, desc: n });
    row.getCell(3).alignment = { wrapText: true, vertical: 'top' };
    row.getCell(1).font = { bold: true };
  });
  sheets.push('Instrucciones');

  const buffer = Buffer.from(await wb.xlsx.writeBuffer());
  return { buffer, summary: { sheets, skus: skuCount, locations: locCount } };
}
