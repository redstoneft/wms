// /masterdata — SKUs (UoMs + barcodes), customers, suppliers, carriers, printers, quarantine reasons.
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { productColor, type UomCode } from '@wms/shared';
import { masterdataApi } from '../api/masterdata';
import type { Party, Printer, Sku } from '../api/types';
import { fmtDateTime } from '../lib/format';
import { useAuth } from '../auth/AuthContext';
import { useToast } from '../components/Toast';
import { Alert, Button, Checkbox, Drawer, Field, Input, PageHeader, Pagination, Select, StatusChip, Table, Tabs, Modal } from '../components/ui';
import { useDebounced, useQueryParam } from '../lib/hooks';
import { es, fmtQty, fmtUom } from '../lib/format';

type Tab = 'skus' | 'customers' | 'suppliers' | 'carriers' | 'printers' | 'reasons';

export default function MasterDataPage() {
  const [tab, setTab] = useQueryParam('tab', 'skus');
  return (
    <div>
      <PageHeader title="Datos maestros" subtitle="SKUs con conversiones exactas de UoM (PALLET/CASE/INNER/PIECE) y códigos de barras por nivel de empaque." />
      <Tabs<Tab>
        value={tab as Tab}
        onChange={setTab}
        tabs={[
          { key: 'skus', label: 'SKUs' },
          { key: 'customers', label: 'Clientes' },
          { key: 'suppliers', label: 'Proveedores' },
          { key: 'carriers', label: 'Transportistas' },
          { key: 'printers', label: 'Impresoras' },
          { key: 'reasons', label: 'Motivos de cuarentena' },
        ]}
      />
      {tab === 'skus' && <Skus />}
      {(tab === 'customers' || tab === 'suppliers' || tab === 'carriers') && <Parties kind={tab} />}
      {tab === 'printers' && <Printers />}
      {tab === 'reasons' && <Reasons />}
    </div>
  );
}

function Skus() {
  const { can } = useAuth();
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const [offset, setOffset] = useState(0);
  const limit = 50;
  const list = useQuery({ queryKey: ['skus', dq, offset], queryFn: () => masterdataApi.skus({ q: dq || undefined, limit, offset }) });
  const [edit, setEdit] = useState<Partial<Sku> & { isNew?: boolean } | null>(null);
  return (
    <div>
      <div className="mb-3 flex gap-2">
        <Input placeholder="Buscar código o descripción" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-sm" />
        {can('masterdata.manage') && (
          <Button className="ml-auto" onClick={() => setEdit({ isNew: true, code: '', description: '', abc_class: 'C', unit_weight_kg: '0', uoms: [{ uom_code: 'PIECE', base_qty: '1' }, { uom_code: 'CASE', base_qty: '6' }, { uom_code: 'PALLET', base_qty: '240' }], barcodes: [], requires_lot: false, requires_expiry: false })}>
            Nuevo SKU
          </Button>
        )}
      </div>
      <Table
        rows={list.data?.items}
        loading={list.isLoading}
        rowKey={(s) => s.id}
        onRowClick={can('masterdata.manage') ? (s) => setEdit({ ...s }) : undefined}
        columns={[
          { key: 'c', header: 'SKU', render: (s) => <span className="font-mono font-semibold">{s.code}</span> },
          { key: 'g', header: 'GTIN', render: (s) => <span className="font-mono text-xs">{s.gtin ?? '—'}</span> },
          { key: 'd', header: 'Descripción', render: (s) => s.description },
          { key: 'f', header: 'Familia', render: (s) => s.family ?? '—' },
          { key: 'a', header: 'ABC', render: (s) => s.abc_class, align: 'center' },
          { key: 'u', header: 'UoMs', render: (s) => s.uoms.map((u) => `${u.uom_code}=${fmtQty(u.base_qty)}`).join(' · ') },
          { key: 'b', header: 'Códigos de barras', render: (s) => s.barcodes.map((b) => `${b.barcode} (${b.uom_code})`).join(', ') || '—' },
          { key: 'w', header: 'Peso u. (kg)', render: (s) => s.unit_weight_kg, align: 'right' },
          { key: 'fl', header: 'Reglas', render: (s) => [s.requires_lot && 'Lote', s.requires_expiry && 'Caducidad'].filter(Boolean).join(', ') },
          { key: 's', header: 'Activo', render: (s) => (s.is_active ? 'Sí' : 'No') },
        ]}
      />
      {list.data && <Pagination total={list.data.total} limit={limit} offset={offset} onChange={setOffset} />}
      <SkuDrawer sku={edit} onClose={() => setEdit(null)} />
    </div>
  );
}

function SkuDrawer({ sku, onClose }: { sku: (Partial<Sku> & { isNew?: boolean }) | null; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [f, setF] = useState<Partial<Sku> & { isNew?: boolean }>({});
  useEffect(() => {
    if (sku) setF(sku);
  }, [sku]);
  const save = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = {
        code: f.code,
        description: f.description,
        ...(f.isNew ? {} : { description_locked: f.description_locked ?? undefined }),
        family: f.family || undefined,
        color: f.color || null,
        compatibility_group: f.compatibility_group || undefined,
        abc_class: f.abc_class,
        unit_weight_kg: Number(f.unit_weight_kg ?? 0),
        case_length_cm: f.case_length_cm ? Number(f.case_length_cm) : undefined,
        case_width_cm: f.case_width_cm ? Number(f.case_width_cm) : undefined,
        case_height_cm: f.case_height_cm ? Number(f.case_height_cm) : undefined,
        pallet_height_cm: f.pallet_height_cm ? Number(f.pallet_height_cm) : undefined,
        case_weight_kg: f.case_weight_kg ? Number(f.case_weight_kg) : f.isNew ? undefined : null,
        product_depth_cm: f.product_depth_cm ? Number(f.product_depth_cm) : f.isNew ? undefined : null,
        product_width_cm: f.product_width_cm ? Number(f.product_width_cm) : f.isNew ? undefined : null,
        product_height_cm: f.product_height_cm ? Number(f.product_height_cm) : f.isNew ? undefined : null,
        cases_per_layer: f.cases_per_layer ? Number(f.cases_per_layer) : f.isNew ? undefined : null,
        layers_per_pallet: f.layers_per_pallet ? Number(f.layers_per_pallet) : f.isNew ? undefined : null,
        requires_lot: !!f.requires_lot,
        requires_expiry: !!f.requires_expiry,
        uoms: (f.uoms ?? []).filter((u) => u.base_qty).map((u) => ({ uom_code: u.uom_code, base_qty: String(u.base_qty) })),
        barcodes: (f.barcodes ?? []).filter((b) => b.barcode).map((b) => ({ barcode: b.barcode, uom_code: b.uom_code })),
      };
      if (!f.isNew) body.is_active = f.is_active;
      return f.isNew ? masterdataApi.createSku(body) : masterdataApi.updateSku(f.id!, body);
    },
    onSuccess: () => {
      toast.success('SKU guardado');
      void qc.invalidateQueries({ queryKey: ['skus'] });
      onClose();
    },
    onError: (e) => toast.error('No se pudo guardar', e),
  });
  const uoms = f.uoms ?? [];
  const barcodes = f.barcodes ?? [];
  const setUom = (code: UomCode, v: string) => {
    const others = uoms.filter((u) => u.uom_code !== code);
    setF({ ...f, uoms: v === '' ? others : [...others, { uom_code: code, base_qty: v }] });
  };
  return (
    <Drawer open={!!sku} onClose={onClose} title={f.isNew ? 'Nuevo SKU' : `SKU ${f.code}`} width="max-w-2xl" footer={<div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button onClick={() => save.mutate()} loading={save.isPending} disabled={!f.code || !f.description}>Guardar</Button></div>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Código" required><Input value={f.code ?? ''} onChange={(e) => setF({ ...f, code: e.target.value })} disabled={!f.isNew} className="font-mono" /></Field>
        <Field label="Descripción" required hint={f.isNew ? undefined : f.external_source === 'SAE' ? (f.description_locked ? 'Nombre fijado en el WMS: la sincronización con SAE no lo cambia.' : 'Este nombre viene de SAE. Si lo cambias aquí queda fijado y SAE ya no lo sobrescribe.') : undefined}>
          <Input value={f.description ?? ''} onChange={(e) => setF({ ...f, description: e.target.value })} />
        </Field>
        {!f.isNew && f.external_source === 'SAE' && (
          <Checkbox label="Conservar este nombre aunque SAE mande otro" checked={!!f.description_locked} onChange={(e) => setF({ ...f, description_locked: e.target.checked })} />
        )}
        <Field label="Familia"><Input value={f.family ?? ''} onChange={(e) => setF({ ...f, family: e.target.value })} /></Field>
        <Field label="Color en los bloques a piso del mapa 3D (vacío = se toma del nombre: ROSA, AZUL, NEGRO…)">
          <div className="flex items-center gap-2">
            <input type="color" value={f.color ?? productColor(f.code ?? '', f.description)} onChange={(e) => setF({ ...f, color: e.target.value })} className="h-9 w-14 cursor-pointer rounded border border-slate-300" />
            <span className="font-mono text-xs text-slate-500">{f.color ?? `auto ${productColor(f.code ?? '', f.description)}`}</span>
            {f.color && <Button variant="secondary" onClick={() => setF({ ...f, color: null })}>Automático</Button>}
          </div>
        </Field>
        <Field label="Grupo de compatibilidad"><Input value={f.compatibility_group ?? ''} onChange={(e) => setF({ ...f, compatibility_group: e.target.value })} /></Field>
        <Field label="Clase ABC"><Select value={f.abc_class ?? 'C'} onChange={(e) => setF({ ...f, abc_class: e.target.value })}><option>A</option><option>B</option><option>C</option></Select></Field>
        <Field label="Peso unitario (kg)"><Input type="number" step="0.001" value={String(f.unit_weight_kg ?? '')} onChange={(e) => setF({ ...f, unit_weight_kg: e.target.value })} /></Field>
        <Field label="Caja L×An×Al (cm)">
          <div className="flex gap-1">
            <Input placeholder="L" value={f.case_length_cm ?? ''} onChange={(e) => setF({ ...f, case_length_cm: e.target.value })} />
            <Input placeholder="An" value={f.case_width_cm ?? ''} onChange={(e) => setF({ ...f, case_width_cm: e.target.value })} />
            <Input placeholder="Al" value={f.case_height_cm ?? ''} onChange={(e) => setF({ ...f, case_height_cm: e.target.value })} />
          </div>
        </Field>
        <Field label="Altura pallet (cm)"><Input value={f.pallet_height_cm ?? ''} onChange={(e) => setF({ ...f, pallet_height_cm: e.target.value })} /></Field>
        <Field label="Peso caja master (kg)"><Input value={f.case_weight_kg ?? ''} onChange={(e) => setF({ ...f, case_weight_kg: e.target.value })} /></Field>
        <Field label="Producto Prof×An×Al (cm)">
          <div className="flex gap-1">
            <Input placeholder="Prof" value={f.product_depth_cm ?? ''} onChange={(e) => setF({ ...f, product_depth_cm: e.target.value })} />
            <Input placeholder="An" value={f.product_width_cm ?? ''} onChange={(e) => setF({ ...f, product_width_cm: e.target.value })} />
            <Input placeholder="Al" value={f.product_height_cm ?? ''} onChange={(e) => setF({ ...f, product_height_cm: e.target.value })} />
          </div>
        </Field>
        <Field label="Tarima: cajas por cama × camas" hint={f.cases_per_layer && f.layers_per_pallet ? `${Number(f.cases_per_layer) * Number(f.layers_per_pallet)} cajas por tarima` : 'Se cargan en bloque en Importaciones → SKU_MEASURES'}>
          <div className="flex gap-1">
            <Input placeholder="Cajas por cama" value={f.cases_per_layer ?? ''} onChange={(e) => setF({ ...f, cases_per_layer: e.target.value as never })} />
            <Input placeholder="Camas" value={f.layers_per_pallet ?? ''} onChange={(e) => setF({ ...f, layers_per_pallet: e.target.value as never })} />
          </div>
        </Field>
        <div className="flex flex-wrap gap-4 sm:col-span-2">
          <Checkbox label="Requiere lote" checked={!!f.requires_lot} onChange={(e) => setF({ ...f, requires_lot: e.target.checked })} />
          <Checkbox label="Requiere caducidad" checked={!!f.requires_expiry} onChange={(e) => setF({ ...f, requires_expiry: e.target.checked })} />
          {!f.isNew && <Checkbox label="Activo" checked={f.is_active !== false} onChange={(e) => setF({ ...f, is_active: e.target.checked })} />}
        </div>
      </div>
      <div className="mt-4">
        <div className="mb-1 text-sm font-semibold text-slate-700">Unidades de medida (piezas por unidad)</div>
        <div className="grid grid-cols-4 gap-2">
          {(['PIECE', 'INNER', 'CASE', 'PALLET'] as UomCode[]).map((c) => (
            <Field key={c} label={c}>
              <Input inputMode="numeric" value={String(uoms.find((u) => u.uom_code === c)?.base_qty ?? (c === 'PIECE' ? '1' : ''))} onChange={(e) => setUom(c, e.target.value.replace(/\D/g, ''))} disabled={c === 'PIECE'} />
            </Field>
          ))}
        </div>
        {uoms.length > 0 && <div className="mt-1 text-xs text-slate-500">Ejemplo: 250 piezas = {fmtUom(250, uoms)}</div>}
      </div>
      <div className="mt-4">
        <div className="mb-1 text-sm font-semibold text-slate-700">Códigos de barras</div>
        {barcodes.map((b, i) => (
          <div key={i} className="mb-2 grid grid-cols-[1fr_120px_40px] gap-2">
            <Input value={b.barcode} onChange={(e) => setF({ ...f, barcodes: barcodes.map((x, j) => (j === i ? { ...x, barcode: e.target.value } : x)) })} className="font-mono" />
            <Select value={b.uom_code} onChange={(e) => setF({ ...f, barcodes: barcodes.map((x, j) => (j === i ? { ...x, uom_code: e.target.value as UomCode } : x)) })}>
              {['PIECE', 'INNER', 'CASE', 'PALLET'].map((u) => <option key={u}>{u}</option>)}
            </Select>
            <Button variant="ghost" onClick={() => setF({ ...f, barcodes: barcodes.filter((_, j) => j !== i) })}>✕</Button>
          </div>
        ))}
        <Button size="sm" variant="secondary" onClick={() => setF({ ...f, barcodes: [...barcodes, { barcode: '', uom_code: 'PIECE' }] })}>+ Código</Button>
      </div>
      {!f.isNew && f.inventory && f.inventory.length > 0 && <Alert tone="info" className="mt-4">Inventario: {f.inventory.map((i) => `${es(i.status)} ${fmtQty(i.qty)} (${i.lpn_count} LPN)`).join(' · ')}</Alert>}
      {!f.isNew && f.id && <KitEditor sku={f as Sku} />}
    </Drawer>
  );
}

/** Set / battery: which component SKUs (and how many pieces of each) make one finished unit. Saved on its own, for existing SKUs. */
function KitEditor({ sku }: { sku: Sku }) {
  const qc = useQueryClient();
  const toast = useToast();
  const spec = useQuery({ queryKey: ['sku-kit', sku.id], queryFn: () => masterdataApi.kit(sku.id) });
  const [rows, setRows] = useState<{ sku_code: string; qty_per_kit: string }[] | null>(null);
  const current = rows ?? (spec.data?.components ?? []).map((c) => ({ sku_code: c.sku_code, qty_per_kit: String(c.qty_per_kit) }));
  const save = useMutation({
    mutationFn: () => masterdataApi.setKit(sku.id, current.filter((r) => r.sku_code.trim()).map((r) => ({ sku_code: r.sku_code.trim().toUpperCase(), qty_per_kit: r.qty_per_kit || '1' }))),
    onSuccess: () => { toast.success('Componentes del set guardados'); setRows(null); void qc.invalidateQueries({ queryKey: ['sku-kit', sku.id] }); },
    onError: (e) => toast.error('No se pudo guardar el set', e),
  });
  const set = (i: number, patch: Partial<{ sku_code: string; qty_per_kit: string }>) => setRows(current.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <div className="mt-4 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
      <div className="mb-1 text-sm font-semibold">Set / batería: componentes de una unidad</div>
      <div className="mb-2 text-xs text-slate-500">Si este producto se arma con otros (batería, set de sartenes), captura aquí qué lleva cada unidad. El Armado solo acepta esos componentes y exige que lo consumido cuadre con los sets producidos.{spec.data?.is_kit ? ` Con la existencia disponible alcanzan ${spec.data.max_sets} sets.` : ''}</div>
      {current.map((r, i) => (
        <div key={i} className="mb-1 flex items-center gap-2">
          <Input value={r.sku_code} onChange={(e) => set(i, { sku_code: e.target.value })} placeholder="Código del componente" className="font-mono" />
          <Input type="number" min={1} value={r.qty_per_kit} onChange={(e) => set(i, { qty_per_kit: e.target.value })} className="w-24" />
          <span className="text-xs text-slate-500">pzas por set{spec.data?.components[i] && rows === null ? ` · ${spec.data.components[i]!.description}` : ''}</span>
          <Button variant="secondary" onClick={() => setRows(current.filter((_, j) => j !== i))}>Quitar</Button>
        </div>
      ))}
      <div className="mt-2 flex gap-2">
        <Button variant="secondary" onClick={() => setRows([...current, { sku_code: '', qty_per_kit: '1' }])}>+ Componente</Button>
        <Button onClick={() => save.mutate()} loading={save.isPending} disabled={rows === null}>Guardar componentes</Button>
      </div>
    </div>
  );
}

function Parties({ kind }: { kind: 'customers' | 'suppliers' | 'carriers' }) {
  const { can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const list = useQuery({ queryKey: [kind, dq], queryFn: () => masterdataApi.parties(kind, { q: dq || undefined, limit: 500 }) });
  const [edit, setEdit] = useState<Partial<Party> & { isNew?: boolean } | null>(null);
  const save = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = { name: edit!.name, tax_id: edit!.tax_id || undefined, contact: edit!.contact || undefined, address: edit!.address || undefined };
      return edit!.isNew ? masterdataApi.createParty(kind, { code: edit!.code, ...body }) : masterdataApi.updateParty(kind, edit!.id!, { ...body, is_active: edit!.is_active });
    },
    onSuccess: () => { toast.success('Guardado'); setEdit(null); void qc.invalidateQueries({ queryKey: [kind] }); },
    onError: (e) => toast.error('No se pudo guardar', e),
  });
  const label = { customers: 'cliente', suppliers: 'proveedor', carriers: 'transportista' }[kind];
  return (
    <div>
      <div className="mb-3 flex gap-2">
        <Input placeholder="Buscar" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-sm" />
        {can('masterdata.manage') && <Button className="ml-auto" onClick={() => setEdit({ isNew: true, code: '', name: '' })}>Nuevo {label}</Button>}
      </div>
      <Table
        rows={list.data?.items}
        loading={list.isLoading}
        rowKey={(p) => p.id}
        onRowClick={can('masterdata.manage') ? (p) => setEdit({ ...p }) : undefined}
        columns={[
          { key: 'c', header: 'Código', render: (p) => <span className="font-mono font-semibold">{p.code}</span> },
          { key: 'n', header: 'Nombre', render: (p) => p.name },
          ...(kind !== 'carriers' ? [{ key: 't', header: 'RFC', render: (p: Party) => p.tax_id ?? '—' }] : []),
          ...(kind === 'suppliers' ? [{ key: 'ct', header: 'Contacto', render: (p: Party) => p.contact ?? '—' }] : []),
          ...(kind === 'customers' ? [{ key: 'a', header: 'Dirección', render: (p: Party) => p.address ?? '—' }] : []),
          { key: 's', header: 'Activo', render: (p) => (p.is_active ? 'Sí' : 'No') },
        ]}
      />
      <Drawer open={!!edit} onClose={() => setEdit(null)} title={edit?.isNew ? `Nuevo ${label}` : edit?.name ?? ''} footer={<div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setEdit(null)}>Cancelar</Button><Button onClick={() => save.mutate()} loading={save.isPending} disabled={!edit?.code || !edit?.name}>Guardar</Button></div>}>
        {edit && (
          <div className="grid gap-3">
            <Field label="Código" required><Input value={edit.code ?? ''} onChange={(e) => setEdit({ ...edit, code: e.target.value })} disabled={!edit.isNew} className="font-mono" /></Field>
            <Field label="Nombre" required><Input value={edit.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            {kind !== 'carriers' && <Field label="RFC"><Input value={edit.tax_id ?? ''} onChange={(e) => setEdit({ ...edit, tax_id: e.target.value })} /></Field>}
            {kind === 'suppliers' && <Field label="Contacto"><Input value={edit.contact ?? ''} onChange={(e) => setEdit({ ...edit, contact: e.target.value })} /></Field>}
            {kind === 'customers' && <Field label="Dirección"><Input value={edit.address ?? ''} onChange={(e) => setEdit({ ...edit, address: e.target.value })} /></Field>}
            {!edit.isNew && <Checkbox label="Activo" checked={edit.is_active !== false} onChange={(e) => setEdit({ ...edit, is_active: e.target.checked })} />}
          </div>
        )}
      </Drawer>
    </div>
  );
}

function Printers() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const list = useQuery({ queryKey: ['printers'], queryFn: masterdataApi.printers });
  const [edit, setEdit] = useState<Partial<Printer> & { isNew?: boolean } | null>(null);
  const save = useMutation({
    mutationFn: () => {
      const body = { code: edit!.code, name: edit!.name, host: edit!.mode === 'AGENT' ? edit!.host || 'estacion-usb' : edit!.host, mode: edit!.mode ?? 'NETWORK', port: Number(edit!.port ?? 9100), dpi: Number(edit!.dpi ?? 203), label_width_mm: Number(edit!.label_width_mm ?? 100), label_height_mm: Number(edit!.label_height_mm ?? 150), is_default: !!edit!.is_default };
      return edit!.isNew ? masterdataApi.createPrinter(body) : masterdataApi.updatePrinter(edit!.id!, { ...body, is_active: edit!.is_active });
    },
    onSuccess: () => { toast.success('Impresora guardada'); setEdit(null); void qc.invalidateQueries({ queryKey: ['printers'] }); },
    onError: (e) => toast.error('No se pudo guardar', e),
  });
  const [token, setToken] = useState<{ printer: string; token: string } | null>(null);
  const genToken = useMutation({
    mutationFn: (id: string) => masterdataApi.printerAgentToken(id),
    onSuccess: (r) => {
      setToken(r);
      void qc.invalidateQueries({ queryKey: ['printers'] });
    },
    onError: (e) => toast.error('No se pudo generar el token', e),
  });
  return (
    <div>
      {can('printers.manage') && <div className="mb-3"><Button onClick={() => setEdit({ isNew: true, code: '', name: '', host: '', mode: 'NETWORK', port: 9100, dpi: 203, label_width_mm: 101, label_height_mm: 84, is_default: false })}>Nueva impresora</Button></div>}
      <Modal open={!!token} onClose={() => setToken(null)} title={`Estación de impresión · ${token?.printer ?? ''}`}>
        <p className="text-sm text-slate-700">
          La Zebra está en USB en una computadora; el WMS le manda las etiquetas a través de la <b>estación de impresión</b>, que corre en esa PC. Un solo archivo la deja lista y la hace arrancar sola al prender la PC.
        </p>
        <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-slate-700">
          <li>En la PC de la Zebra descarga <span className="font-mono">estacion_wms.bat</span> y dale doble clic. Se copia solo a la carpeta Inicio de Windows y arranca la estación.</li>
          <li>Si la PC tiene Python instalado (python.org, "Add Python to PATH"), la estación queda corriendo <b>en segundo plano, sin ventana</b>: imprime por el driver normal de Windows y además atiende a la app de etiquetas SAE (127.0.0.1:9101), así las dos apps comparten la Zebra. Su registro queda en <span className="font-mono">%LOCALAPPDATA%\wms-print\estacion.log</span> y se detiene con <span className="font-mono">detener_estacion.bat</span> de esa misma carpeta. Si no hay Python, abre la estación del navegador: ahí presionas <b>Elegir la Zebra</b> la primera vez.</li>
          <li>Listo: desde ese momento, y cada vez que se prenda la PC, imprime sola todo lo que se mande desde el WMS. Aquí la verás como "conectada".</li>
        </ol>
        <div className="mt-3 flex flex-wrap gap-2">
          <a className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white" href={URL.createObjectURL(new Blob([`@echo off\r\nrem Estacion de impresion WMS - ${token?.printer ?? ''}. Doble clic una vez: queda corriendo en segundo plano (sin ventana) y arranca sola al prender la PC.\r\nrem Con Python instalado imprime por el driver de Windows y atiende tambien a la app de etiquetas SAE (127.0.0.1:9101). Sin Python abre la estacion del navegador.\r\ntitle Estacion de impresion WMS - ${token?.printer ?? ''}\r\nset "WMS_URL=${window.location.origin}"\r\nset "WMS_PRINT_TOKEN=${token?.token ?? ''}"\r\nset "URL=${window.location.origin}/print-station#token=${token?.token ?? ''}"\r\nset "INICIO=%APPDATA%\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\"\r\nset "DIR=%LOCALAPPDATA%\\wms-print\\"\r\nif not exist "%DIR%" mkdir "%DIR%"\r\npython --version >nul 2>nul\r\nif errorlevel 1 goto navegador\r\necho Descargando la estacion...\r\npowershell -NoProfile -ExecutionPolicy Bypass -Command "try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; Invoke-WebRequest -UseBasicParsing '%WMS_URL%/print-agent/wms_print_agent.py' -OutFile '%DIR%wms_print_agent.py' } catch {}"\r\nif not exist "%DIR%wms_print_agent.py" goto navegador\r\npython -m pip install --quiet pywin32 requests >nul 2>nul\r\nrem --- bucle que corre sin ventana (pythonw) y se reinicia solo ---\r\n> "%DIR%estacion_loop.bat" (\r\n  echo @echo off\r\n  echo set "WMS_URL=%WMS_URL%"\r\n  echo set "WMS_PRINT_TOKEN=%WMS_PRINT_TOKEN%"\r\n  echo cd /d "%DIR%"\r\n  echo :loop\r\n  echo pythonw wms_print_agent.py\r\n  echo if errorlevel 3 exit\r\n  echo timeout /t 5 ^>nul\r\n  echo goto loop\r\n)\r\n> "%DIR%estacion_oculta.vbs" echo CreateObject("WScript.Shell").Run "cmd /c """"%DIR%estacion_loop.bat""""", 0, False\r\n> "%DIR%detener_estacion.bat" (\r\n  echo @echo off\r\n  echo taskkill /f /im pythonw.exe ^>nul 2^>nul\r\n  echo echo Estacion de impresion WMS detenida. Para volver a iniciarla: doble clic en estacion_wms.bat\r\n  echo timeout /t 5\r\n)\r\n> "%INICIO%estacion_wms.bat" (\r\n  echo @echo off\r\n  echo timeout /t 20 ^>nul\r\n  echo wscript "%DIR%estacion_oculta.vbs"\r\n)\r\ntaskkill /f /im pythonw.exe >nul 2>nul\r\nwscript "%DIR%estacion_oculta.vbs"\r\necho.\r\necho La estacion quedo corriendo en segundo plano, sin ventana, y arrancara sola al prender la PC.\r\necho Comprueba en el WMS: Datos maestros - Impresoras - "conectada".\r\necho Registro: %DIR%estacion.log   Para detenerla: %DIR%detener_estacion.bat\r\ntimeout /t 12\r\nexit /b 0\r\n:navegador\r\nif /i not "%~dp0"=="%INICIO%" copy /y "%~f0" "%INICIO%estacion_wms.bat" >nul 2>nul\r\nif /i "%~dp0"=="%INICIO%" timeout /t 20 >nul\r\nstart "" msedge --app="%URL%" 2>nul || start "" chrome --app="%URL%" 2>nul || start "" "%URL%"\r\n`], { type: 'application/octet-stream' }))} download="estacion_wms.bat" data-testid="agent-download-station">
            Descargar estacion_wms.bat
          </a>
          <a className="rounded-md bg-slate-200 px-3 py-2 text-sm font-semibold text-slate-700" href={`/print-station#token=${token?.token ?? ''}`} target="_blank" rel="noreferrer" data-testid="agent-open-station">
            Abrir la estación aquí mismo (si esta ya es la PC de la Zebra)
          </a>
        </div>
        <details className="mt-3 text-xs text-slate-500">
          <summary>Reparar la Zebra / usarla junto con la app de etiquetas SAE · y opción B (estación Python)</summary>
          <p className="mt-2"><b>reparar_impresora.bat</b> (pide administrador) regresa la Zebra al driver normal de Windows si quedó en WinUSB por WebUSB, limpia la cola, crea la impresora "ZEBRA" e imprime una prueba. Después de eso la app de etiquetas SAE (EstacionZebra.exe) y la estación del WMS imprimen las dos por Windows sin pelearse.</p>
          <p className="mt-2">Instala Python desde python.org marcando "Add Python to PATH". Guarda estos archivos en una carpeta (por ejemplo C:\wms-print) y ejecuta run_agent.bat; las librerías se instalan solas. prueba_impresora.bat imprime una prueba; reparar_impresora.bat arregla la cola de Windows si marca "Error".</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <a className="rounded-md bg-sky-600 px-3 py-2 text-sm font-semibold text-white" href={URL.createObjectURL(new Blob([`@echo off\r\ntitle Estacion de impresion WMS - ${token?.printer ?? ''}\r\ncd /d %~dp0\r\nset WMS_URL=${window.location.origin}\r\nset WMS_PRINT_TOKEN=${token?.token ?? ''}\r\nrem Si hay varias Zebra o no imprime, pon aqui el nombre exacto de la impresora de Windows (quita el 'rem'):\r\nrem set WMS_WINDOWS_PRINTER=ZDesigner GK420t\r\nif "%1"=="prueba" (python -m pip install --quiet pywin32 requests & python wms_print_agent.py --test & pause & exit /b 0)\r\npython --version >nul 2>nul || (echo No se encontro Python. Instalalo desde python.org marcando "Add Python to PATH" y vuelve a abrir este archivo. & pause & exit /b 1)\r\npython -m pip install --quiet pywin32 requests\r\n:loop\r\npython wms_print_agent.py\r\necho.\r\necho La estacion se detuvo. Reiniciando en 5 segundos... (cierra esta ventana para salir)\r\ntimeout /t 5 >nul\r\ngoto loop\r\n`], { type: 'application/octet-stream' }))} download="run_agent.bat">
              run_agent.bat
            </a>
            <a className="rounded-md bg-slate-600 px-3 py-2 text-sm font-semibold text-white" href={URL.createObjectURL(new Blob([`@echo off\r\ncd /d %~dp0\r\ncall run_agent.bat prueba\r\n`], { type: 'application/octet-stream' }))} download="prueba_impresora.bat">
              prueba_impresora.bat
            </a>
            <a className="rounded-md bg-rose-700 px-3 py-2 text-sm font-semibold text-white" href={URL.createObjectURL(new Blob([`@echo off\r\ntitle Reparar impresora Zebra - WMS\r\ncd /d %~dp0\r\nnet session >nul 2>nul || (echo Pidiendo permisos de administrador... & powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs" & exit /b)\r\necho Descargando la herramienta de reparacion...\r\npowershell -NoProfile -ExecutionPolicy Bypass -Command "[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; Invoke-WebRequest -UseBasicParsing '${window.location.origin}/print-agent/reparar_impresora.ps1' -OutFile '%~dp0reparar_impresora.ps1'"\r\nif not exist "%~dp0reparar_impresora.ps1" (echo No se pudo descargar. Revisa el internet de esta PC. & pause & exit /b 1)\r\npowershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0reparar_impresora.ps1"\r\necho.\r\npause\r\n`], { type: 'application/octet-stream' }))} download="reparar_impresora.bat">
              reparar_impresora.bat
            </a>
            <a className="rounded-md bg-slate-700 px-3 py-2 text-sm font-semibold text-white" href="/print-agent/wms_print_agent.py" download="wms_print_agent.py">
              wms_print_agent.py
            </a>
          </div>
        </details>
        <details className="mt-3 text-xs text-slate-500">
          <summary>Ver el token</summary>
          <pre className="mt-2 select-all break-all rounded bg-slate-900 p-3 font-mono text-sm text-emerald-300" data-testid="agent-token">{token?.token}</pre>
          <p className="mt-1">Se muestra una sola vez. Si lo pierdes, genera otro (el anterior deja de servir).</p>
        </details>
      </Modal>
      <Table
        rows={list.data}
        loading={list.isLoading}
        rowKey={(p) => p.id}
        onRowClick={can('printers.manage') ? (p) => setEdit({ ...p }) : undefined}
        columns={[
          { key: 'c', header: 'Código', render: (p) => <b>{p.code}</b> },
          { key: 'n', header: 'Nombre', render: (p) => p.name },
          { key: 'm', header: 'Modo', render: (p) => (p.mode === 'AGENT' ? 'Estación USB' : 'Red') },
          { key: 'h', header: 'Host:puerto', render: (p) => (p.mode === 'AGENT' ? <span className="text-slate-500">{p.agent_host ? `PC ${p.agent_host}` : 'sin conectar'}</span> : <span className="font-mono">{p.host}:{p.port}</span>) },
          { key: 'ls', header: 'Estación', render: (p) => (p.mode !== 'AGENT' ? '—' : p.agent_last_seen_at ? (Date.now() - new Date(p.agent_last_seen_at).getTime() < 60_000 ? <span className="text-emerald-700">conectada</span> : <span className="text-amber-700">última vez {fmtDateTime(p.agent_last_seen_at)}</span>) : <span className="text-rose-700">nunca conectada</span>) },
          { key: 'd', header: 'DPI', render: (p) => p.dpi },
          { key: 'l', header: 'Etiqueta', render: (p) => `${p.label_width_mm} × ${p.label_height_mm} mm` },
          { key: 'dl', header: 'Estación', render: (p) => (p.mode === 'AGENT' ? <a className="rounded-md bg-emerald-600 px-2 py-1 text-xs font-semibold text-white" href={`/api/printers/${p.id}/station.bat`} download="estacion_wms.bat" onClick={(e) => e.stopPropagation()} title="Descárgalo en la PC de la Zebra y dale doble clic. Usa el token vigente: no apaga una estación que ya esté corriendo.">Descargar estación</a> : '') },
          { key: 'df', header: 'Predeterminada', render: (p) => (p.is_default ? <StatusChip status="ACTIVE" /> : '') },
          { key: 'a', header: 'Activa', render: (p) => (p.is_active ? 'Sí' : 'No') },
        ]}
      />
      <Drawer open={!!edit} onClose={() => setEdit(null)} title={edit?.isNew ? 'Nueva impresora' : edit?.name ?? ''} footer={<div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setEdit(null)}>Cancelar</Button><Button onClick={() => save.mutate()} loading={save.isPending} disabled={!edit?.code || (edit?.mode !== 'AGENT' && !edit?.host)}>Guardar</Button></div>}>
        {edit && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Código" required><Input value={edit.code ?? ''} onChange={(e) => setEdit({ ...edit, code: e.target.value })} /></Field>
            <Field label="Nombre" required><Input value={edit.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label="Conexión" required hint={edit.mode === 'AGENT' ? 'La Zebra está en USB en una PC: esa PC corre la estación de impresión con un token.' : 'La Zebra tiene IP fija en la red y escucha en el puerto 9100.'}>
              <Select value={edit.mode ?? 'NETWORK'} onChange={(e) => setEdit({ ...edit, mode: e.target.value as 'NETWORK' | 'AGENT' })}>
                <option value="NETWORK">Red (IP + puerto 9100)</option>
                <option value="AGENT">Estación USB (PC con el agente)</option>
              </Select>
            </Field>
            {edit.mode !== 'AGENT' && <Field label="Host / IP" required><Input value={edit.host ?? ''} onChange={(e) => setEdit({ ...edit, host: e.target.value })} className="font-mono" /></Field>}
            {edit.mode !== 'AGENT' && <Field label="Puerto"><Input type="number" value={edit.port ?? 9100} onChange={(e) => setEdit({ ...edit, port: Number(e.target.value) })} /></Field>}
            {edit.mode === 'AGENT' && !edit.isNew && (
              <Field label="Token de la estación" hint="Se pega en la PC que tiene la impresora. Generar uno nuevo invalida el anterior.">
                <Button variant="secondary" onClick={() => genToken.mutate(edit.id!)} loading={genToken.isPending}>Generar token</Button>
              </Field>
            )}
            <Field label="DPI"><Select value={String(edit.dpi ?? 203)} onChange={(e) => setEdit({ ...edit, dpi: Number(e.target.value) })}><option value="203">203</option><option value="300">300</option></Select></Field>
            <Field label="Etiqueta (mm)"><div className="flex gap-1"><Input type="number" value={edit.label_width_mm ?? 100} onChange={(e) => setEdit({ ...edit, label_width_mm: Number(e.target.value) })} /><Input type="number" value={edit.label_height_mm ?? 150} onChange={(e) => setEdit({ ...edit, label_height_mm: Number(e.target.value) })} /></div></Field>
            <Checkbox label="Predeterminada" checked={!!edit.is_default} onChange={(e) => setEdit({ ...edit, is_default: e.target.checked })} />
            {!edit.isNew && <Checkbox label="Activa" checked={edit.is_active !== false} onChange={(e) => setEdit({ ...edit, is_active: e.target.checked })} />}
          </div>
        )}
      </Drawer>
    </div>
  );
}

function Reasons() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const list = useQuery({ queryKey: ['quarantine-reasons'], queryFn: masterdataApi.quarantineReasons });
  const [f, setF] = useState({ code: '', description: '' });
  const m = useMutation({
    mutationFn: () => masterdataApi.createQuarantineReason(f),
    onSuccess: () => { toast.success('Motivo guardado'); setF({ code: '', description: '' }); void qc.invalidateQueries({ queryKey: ['quarantine-reasons'] }); },
    onError: (e) => toast.error('No se pudo guardar', e),
  });
  return (
    <div className="max-w-2xl">
      {can('settings.manage') && (
        <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="mb-3 grid grid-cols-[140px_1fr_auto] gap-2">
          <Input placeholder="Código" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} required className="font-mono" />
          <Input placeholder="Descripción" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} required />
          <Button type="submit" loading={m.isPending}>Guardar</Button>
        </form>
      )}
      <Table rows={list.data} loading={list.isLoading} rowKey={(r) => r.code} columns={[{ key: 'c', header: 'Código', render: (r) => <span className="font-mono font-semibold">{r.code}</span> }, { key: 'd', header: 'Descripción', render: (r) => r.description }]} />
    </div>
  );
}
