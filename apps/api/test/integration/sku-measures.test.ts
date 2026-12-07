// Measurements per model: the Excel template lists every product with what is known; filling it and importing it updates only the cells that carry a value.
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeApp, getApp, makeFixture, sql, userWithRoles, type Client, type Fixture } from '../helpers.js';
import { runImport } from '../../src/modules/imports/service.js';
import { templateXlsx } from '../../src/modules/imports/template-xlsx.js';
import { SYSTEM_ACTOR } from '../../src/lib/context.js';

let sup: Client;
let f: Fixture;
beforeAll(async () => {
  await getApp();
  sup = await userWithRoles('measup', ['SUPERVISOR']);
  f = await makeFixture({ skus: 3 });
});
afterAll(closeApp);

const csv = (rows: string[][]) => Buffer.from(rows.map((r) => r.join(',')).join('\n'), 'utf8');
const skuRow = async (code: string) => (await sql<Record<string, unknown>>(`SELECT case_length_cm::text, case_width_cm::text, case_height_cm::text, case_weight_kg::text, product_depth_cm::text, product_width_cm::text, product_height_cm::text, cases_per_layer, layers_per_pallet, (SELECT base_qty FROM sku_uoms u WHERE u.sku_id = s.id AND u.uom_code = 'CASE') AS case_qty FROM skus s WHERE code = $1`, [code]))[0]!;

describe('SKU measurements import', () => {
  it('updates only the cells with a value, accepts "5 cm", "12,5" and "n/a", resolves aliases and never touches other fields', async () => {
    const [a, b, c] = f.skus;
    const head = ['sku', 'descripcion', 'piezas_por_caja', 'caja_largo_cm', 'caja_ancho_cm', 'caja_alto_cm', 'caja_peso_kg', 'producto_profundidad_cm', 'producto_ancho_cm', 'producto_alto_cm', 'cajas_por_cama', 'camas_por_tarima', 'cajas_por_tarima_calc'];
    const file = csv([
      head,
      [a!.code, 'lo que sea', '', '45', '42', '32', '"9,5"', '5 cm', '20 cm', 'n/a', '6', '5', '30'],
      [b!.piece_barcode, '', '', '', '', '', '', '', '28', '', '', '', ''], // by barcode alias, a single cell
      [c!.code, '', '', '', '', '', '', '', '', '', '', '', ''], // listed, nothing to change
    ]);
    const v = await runImport(SYSTEM_ACTOR, 'SKU_MEASURES', file, 'medidas.csv', 'VALIDATE');
    expect(v.ok, JSON.stringify(v.errors)).toBe(true);
    expect(v.summary).toMatchObject({ products: 3, with_measures: 2 });
    const r = await runImport(SYSTEM_ACTOR, 'SKU_MEASURES', file, 'medidas.csv', 'APPLY');
    expect(r.status).toBe('APPLIED');
    expect((r as { result: unknown }).result).toMatchObject({ updated: 2, unchanged: 1 });
    expect(await skuRow(a!.code)).toMatchObject({ case_length_cm: '45.00', case_width_cm: '42.00', case_height_cm: '32.00', case_weight_kg: '9.500', product_depth_cm: '5.00', product_width_cm: '20.00', product_height_cm: null, cases_per_layer: 6, layers_per_pallet: 5, case_qty: 6n });
    expect(await skuRow(b!.code)).toMatchObject({ product_width_cm: '28.00', case_length_cm: null, cases_per_layer: null });
    // the description column of the file is informative: the product keeps its own
    expect((await sql<{ description: string }>(`SELECT description FROM skus WHERE code = $1`, [a!.code]))[0]!.description).toBe('Test sku 1');
  });

  it('rejects unknown products, repeated rows and bad numbers without applying anything', async () => {
    const bad = csv([['sku', 'caja_largo_cm', 'cajas_por_cama'], ['NO-EXISTE-999', '10', ''], [f.skus[0]!.code, 'abc', '2.5'], [f.skus[0]!.code, '11', '']]);
    const v = await runImport(SYSTEM_ACTOR, 'SKU_MEASURES', bad, 'malas.csv', 'APPLY');
    expect(v.ok).toBe(false);
    expect(v.status).toBe('REJECTED');
    const cols = v.errors.map((e) => e.column).sort();
    expect(cols).toContain('caja_largo_cm');
    expect(cols).toContain('cajas_por_cama');
    expect((await skuRow(f.skus[0]!.code)).case_length_cm).toBe('45.00');
  });

  it('the Excel template carries every product with its current values and imports back unchanged', async () => {
    const { buffer, summary } = await templateXlsx('SKU_MEASURES');
    expect(summary.sheets).toEqual(['Medidas', 'Instrucciones']);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ExcelJS.Buffer);
    const ws = wb.worksheets[0]!;
    const header = (ws.getRow(1).values as unknown[]).slice(1).map(String);
    expect(header.slice(0, 6)).toEqual(['sku', 'descripcion', 'gtin', 'familia', 'existencia_piezas', 'piezas_por_caja']);
    const found: unknown[][] = [];
    ws.eachRow((row) => { if (row.getCell(1).value === f.skus[0]!.code) found.push(Array.from({ length: 10 }, (_, i) => row.getCell(6 + i).value ?? null)); });
    expect(found).toHaveLength(1);
    expect(found[0]).toEqual([6, 45, 42, 32, 9.5, 5, 20, null, 6, 5]);
    const back = await runImport(SYSTEM_ACTOR, 'SKU_MEASURES', buffer, 'plantilla.xlsx', 'VALIDATE');
    expect(back.ok, JSON.stringify(back.errors.slice(0, 3))).toBe(true);
    // the office downloads it from Importaciones
    const dl = await sup.get('/imports/templates');
    expect(dl.status).toBe(200);
    expect(dl.body.SKU_MEASURES.columns[0]).toBe('sku');
  });
});
