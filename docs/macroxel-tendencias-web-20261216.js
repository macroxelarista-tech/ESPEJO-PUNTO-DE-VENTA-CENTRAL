'use strict';
/* Motor de Tendencias Web Macroxel — cálculo compartido con PV 1.0.22, sin acceso a red. */
(function(){
const DAY_MS = 86400000;

function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function parseMoney(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const cleaned = String(value ?? '').replace(/[^0-9.-]/g, '');
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

function roundMoney(value) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

function safeIsoDate(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  let y = 0;
  let m = 0;
  let d = 0;
  let match = text.match(/\b(20\d{2})[-\/](\d{1,2})[-\/](\d{1,2})\b/);
  if (match) {
    y = Number(match[1]);
    m = Number(match[2]);
    d = Number(match[3]);
  }
  if (!match) {
    match = text.match(/\b(\d{1,2})[-\/](\d{1,2})[-\/](20\d{2}|\d{2})\b/);
    if (match) {
      d = Number(match[1]);
      m = Number(match[2]);
      y = Number(match[3]);
      if (y < 100) y += 2000;
    }
  }
  if (!y || !m || !d) return '';
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return '';
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function dateFromIso(value) {
  const iso = safeIsoDate(value);
  return iso ? new Date(`${iso}T00:00:00`) : null;
}

function isoFromDate(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDays(iso, delta) {
  const date = dateFromIso(iso);
  if (!date) return '';
  date.setDate(date.getDate() + Number(delta || 0));
  return isoFromDate(date);
}

function inclusiveDays(start, end) {
  const a = dateFromIso(start);
  const b = dateFromIso(end);
  if (!a || !b) return 0;
  return Math.max(0, Math.floor((b - a) / DAY_MS) + 1);
}

function percentChange(current, previous) {
  const cur = Number(current || 0);
  const prev = Number(previous || 0);
  if (Math.abs(prev) < 0.000001) return Math.abs(cur) < 0.000001 ? 0 : null;
  return roundMoney(((cur - prev) / Math.abs(prev)) * 100);
}


function normalizeIndexText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function derivedFolio(value) {
  const folioKey = normalizeIndexText(value);
  const match = folioKey.match(/^(VE|EN|SA|AB|CV)\s*(\d+)/);
  return {
    folioKey,
    folioPrefix: match ? match[1] : '',
    folioNumber: match ? Number(match[2]) || 0 : 0
  };
}


function rowMatchesUser(row, user) {
  const expected = normalizeText(user);
  if (!expected || expected === 'TODOS') return true;
  return normalizeText(row.user_key || row.usuario || 'ADMIN') === expected;
}

function rowInRange(row, start, end) {
  const date = safeIsoDate(row.date_key) || safeIsoDate(row.fecha);
  if (!date || date < start || date > end) return false;
  row.date_key = date;
  return true;
}

function legacyRowToKardex(row = {}) {
  let cells = [];
  let attrs = {};
  try { cells = JSON.parse(String(row.cells_json || '[]')); } catch (_) {}
  try { attrs = JSON.parse(String(row.attrs_json || '{}')); } catch (_) {}
  const c = Array.from({ length: 17 }, (_, index) => String(cells[index] ?? ''));
  const folio = derivedFolio(c[1]);
  return {
    id: `LEGACY-${row.row_key || row.order_index || ''}`,
    row_key: String(row.row_key || ''),
    order_index: Number(row.order_index || 0),
    fecha: c[0],
    date_key: safeIsoDate(c[0]),
    folio: c[1],
    folio_key: folio.folioKey,
    folio_prefix: folio.folioPrefix,
    importe_total: c[2],
    codigo: c[3],
    generica: c[4],
    distintiva: c[5],
    lote_caducidad: c[6],
    movimiento: c[7],
    movement_key: normalizeIndexText(c[7]),
    cantidad: c[8],
    costo: c[12],
    precio: c[13],
    usuario: c[14],
    user_key: normalizeIndexText(c[14]),
    observaciones: c[15],
    titularRegistroSanitario: c[16],
    folio_venta_original: attrs?.dataset?.folioVentaOriginal || '',
    devolucion_folio_venta: attrs?.dataset?.devolucionFolioVenta || '',
    tipo_cancelacion: attrs?.dataset?.tipoCancelacion || '',
    cancelacion_venta: Number(attrs?.dataset?.cancelacionVenta || 0),
    origen_devolucion_cliente: Number(attrs?.dataset?.origenDevolucionCliente || 0),
    attrs_json: JSON.stringify(attrs || {})
  };
}


function parseAttrs(value) {
  try {
    const attrs = JSON.parse(String(value || '{}'));
    return attrs && typeof attrs === 'object' ? attrs : {};
  } catch (_) {
    return {};
  }
}

function extractAmount(text, label) {
  const source = normalizeText(text);
  const escaped = String(label || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = source.match(new RegExp(`${escaped}:\\s*\\$?\\s*([0-9,]+(?:\\.[0-9]+)?)`));
  return match ? parseMoney(match[1]) : 0;
}

function extractOriginalSaleFolio(row) {
  const direct = normalizeText(row.folio_venta_original || row.devolucion_folio_venta || '');
  if (direct) return direct.replace(/\s+/g, '-');
  const text = normalizeText(row.observaciones || '');
  const patterns = [
    /TICKET ORIGINAL:\s*([^|]+)/,
    /FOLIO VENTA ORIGINAL:\s*([^|]+)/,
    /VENTA ORIGINAL:\s*([^|]+)/,
    /FOLIO ORIGINAL:\s*([^|]+)/
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) return normalizeText(match[1]).replace(/\s+/g, '-');
  }
  return '';
}

function isReturnRow(row) {
  const text = normalizeText(`${row.movement_key || row.movimiento || ''} ${row.observaciones || ''}`);
  return text.includes('DEVOLUCION CLIENTE');
}

function isCancellationRow(row) {
  if (Number(row.cancelacion_venta || 0) === 1) return true;
  const text = normalizeText(`${row.tipo_cancelacion || ''} ${row.movement_key || row.movimiento || ''} ${row.observaciones || ''}`);
  return text.includes('CANCELACION') && text.includes('VENTA');
}

function isSaleRow(row) {
  if (isReturnRow(row) || isCancellationRow(row)) return false;
  const movement = normalizeText(row.movement_key || row.movimiento || '');
  const prefix = normalizeText(row.folio_prefix || '');
  const obs = normalizeText(row.observaciones || '');
  return prefix === 'VE'
    || movement === 'VENTA' || movement.includes('VENTA');
}

function inventoryKey(code, generic = '', distinctive = '') {
  const normalizedCode = normalizeText(code);
  if (normalizedCode) return normalizedCode;
  return `${normalizeText(generic)}|${normalizeText(distinctive)}`;
}

const UNKNOWN_TITULAR = 'SIN TITULAR REGISTRADO';
function cleanTitular(value) {
  const name = normalizeText(value);
  return !name || ['-', '0', 'N/A', 'NA', 'NO APLICA', 'SIN DATO', 'SIN TITULAR', UNKNOWN_TITULAR].includes(name) ? '' : name;
}
function registryKey(value) { return normalizeIndexText(value).replace(/ /g, ''); }
function uniqueTitular(values) { return values?.size === 1 ? [...values][0] : ''; }
function addTitular(map, key, value) {
  if (!key || !value) return;
  if (!map.has(key)) map.set(key, new Set());
  map.get(key).add(value);
}

function loadInventory(serializedRows, registry = new Map()) {
  const byKey = new Map();
  const departments = new Set();
  for (const entry of serializedRows || []) {
    const c=entry.cells || [];
    const row={codigo:c[0],generica:c[1],distintiva:c[2],presentacion:c[3],existencia:c[7],departamento:c[8],costo:c[10],precio:c[11],attrs_json:JSON.stringify(entry.attrs || {})};
    const key = inventoryKey(row.codigo, row.generica, row.distintiva);
    if (!key) continue;
    const current = byKey.get(key) || {
      key,
      codigo: normalizeText(row.codigo),
      generica: normalizeText(row.generica),
      distintiva: normalizeText(row.distintiva),
      presentacion: '',
      departamento: '',
      stock: 0,
      costo: 0,
      precio: 0,
      departmentCounts: new Map(), titularCandidates: new Set()
    };
    const ds = parseAttrs(row.attrs_json).dataset || {};
    if (String(ds.indicacionEnlaceEntradaConfiable || '') === '1') {
      const titular = cleanTitular(ds.titularSanitario) || uniqueTitular(registry.get(registryKey(ds.registroSanitario)));
      if (titular) current.titularCandidates.add(titular);
    }
    current.stock += Number(row.existencia || 0) || 0;
    const presentation = normalizeText(row.presentacion);
    const department = normalizeText(row.departamento) || 'SIN CLASIFICACIÓN';
    if (!current.presentacion && presentation) current.presentacion = presentation;
    current.departmentCounts.set(department, (current.departmentCounts.get(department) || 0) + 1);
    current.costo = current.costo || parseMoney(row.costo);
    current.precio = current.precio || parseMoney(row.precio);
    departments.add(department);
    byKey.set(key, current);
  }
  for (const current of byKey.values()) {
    current.departamento = Array.from(current.departmentCounts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'))[0]?.[0] || 'SIN CLASIFICACIÓN';
    delete current.departmentCounts;
    current.stock = roundMoney(current.stock);
  }
  return { byKey, departments };
}


function loadProductTitulares(inventory, registry, rows) {
  const historical = new Map();
  const add = row => {
    const ds = parseAttrs(row.attrs_json).dataset || {};
    const titular = cleanTitular(ds.titularRegistroSanitario || ds.titularSanitario || row.titularRegistroSanitario)
      || uniqueTitular(registry.get(registryKey(ds.registroSanitario)));
    const code = normalizeText(row.codigo);
    if (code) addTitular(historical, code, titular);
  };
  rows.forEach(add);
  const result = new Map();
  for (const [key, values] of historical) result.set(key, uniqueTitular(values));
  for (const [key, item] of inventory.byKey) {
    if (item.titularCandidates?.size) result.set(key, uniqueTitular(item.titularCandidates));
    item.titular = result.get(key) || '';
  }
  return result;
}


function startOfWeekIso(iso) {
  const date = dateFromIso(iso);
  if (!date) return '';
  const shift = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - shift);
  return isoFromDate(date);
}

function periodAccumulator() {
  return { soldPieces:0, returnedPieces:0, netPieces:0, grossSales:0, returns:0, netSales:0, cost:0, tickets:new Set() };
}
function addToPeriod(map, key, op, line, sign, costContribution = 0) {
  if (!key) return;
  let item = map.get(key);
  if (!item) { item = periodAccumulator(); map.set(key,item); }
  if (op.type === 'SALE') {
    item.soldPieces += line.quantity;
    item.grossSales += line.net;
    item.tickets.add(op.folio || op.key);
  } else {
    item.returnedPieces += line.quantity;
    item.returns += line.net;
  }
  item.netPieces += sign * line.quantity;
  item.netSales += sign * line.net;
  item.cost += costContribution;
}
function periodRows(map, kind) {
  return Array.from(map.entries()).sort(([a],[b]) => a.localeCompare(b)).map(([key, value]) => {
    const { tickets, ...numbers } = value;
    const rounded = Object.fromEntries(Object.entries(numbers).map(([k,v]) => [k,roundMoney(v)]));
    return { period:key, utility:roundMoney(rounded.netSales - rounded.cost),
      margin:rounded.netSales > 0 ? roundMoney(((rounded.netSales - rounded.cost) / rounded.netSales) * 100) : 0,
      start:kind === 'W' ? key : `${key}-01`,
      end:kind === 'W' ? addDays(key,6) : addDays(`${key}-01`, new Date(Number(key.slice(0,4)), Number(key.slice(5,7)), 0).getDate()-1),
      ...rounded, tickets:tickets.size };
  });
}
function fillEmptyPeriods(map, start, end, kind) {
  let cursor = kind === 'W' ? startOfWeekIso(start) : `${start.slice(0,7)}-01`;
  while (cursor && cursor <= end) {
    const key = kind === 'W' ? cursor : cursor.slice(0,7);
    if (!map.has(key)) map.set(key,periodAccumulator());
    if (kind === 'W') cursor = addDays(cursor,7);
    else {
      const date = dateFromIso(cursor);
      if (!date) break;
      date.setMonth(date.getMonth() + 1);
      cursor = isoFromDate(date);
    }
  }
}
function productPeriodRows(map, kind) {
  return Array.from(map.values()).map(({ item, ...identity }) => ({
    ...identity,
    ...periodRows(new Map([[identity.period, item]]), kind)[0]
  })).sort((a,b) => a.period.localeCompare(b.period) || b.netSales-a.netSales || String(a.codigo).localeCompare(String(b.codigo)));
}

function operationKey(row, type) {
  const folio = normalizeText(row.folio_key || row.folio || '').replace(/\s+/g, '-');
  return `${type}|${folio || row.row_key || row.id}`;
}

function buildOperations(rows, canceledFolios, inventoryByKey, supplierByCode = new Map(), titularByCode = new Map()) {
  const operations = new Map();
  const users = new Set();
  for (const row of rows) {
    if (isCancellationRow(row)) continue;
    const type = isReturnRow(row) ? 'RETURN' : (isSaleRow(row) ? 'SALE' : '');
    if (!type) continue;
    const attrs = parseAttrs(row.attrs_json);
    const dataset = attrs.dataset && typeof attrs.dataset === 'object' ? attrs.dataset : {};
    const key = operationKey(row, type);
    let op = operations.get(key);
    if (!op) {
      op = {
        key,
        type,
        date: safeIsoDate(row.date_key) || safeIsoDate(row.fecha),
        folio: normalizeText(row.folio_key || row.folio || '').replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, ''),
        user: normalizeText(row.user_key || row.usuario || 'ADMIN'),
        total: 0,
        discount: 0,
        wallet: 0,
        canceled: false,
        online: false,
        lines: []
      };
      operations.set(key, op);
    }
    if (/^WEB-[0-9A-F-]+$/i.test(String(dataset.shopGoogleOrderId || "")) || /\bMACROXEL SHOP\s+WEB-[0-9A-F-]+\b/i.test(String(row.observaciones || "")) || normalizeText(row.codigo) === "SERV-REPARTO-SHOP") op.online = true;
    users.add(op.user);
    op.total = Math.max(op.total, parseMoney(row.importe_total));
    op.discount = Math.max(op.discount, extractAmount(row.observaciones, 'DESCUENTO'));
    op.wallet = Math.max(op.wallet, extractAmount(row.observaciones, 'MONEDERO USADO'));
    const code = normalizeText(row.codigo);
    const generic = normalizeText(row.generica);
    const distinctive = normalizeText(row.distintiva);
    const productKey = inventoryKey(code, generic, distinctive);
    const inventory = inventoryByKey.get(productKey) || {};
    const presentation = normalizeText(
      type === 'SALE'
        ? (dataset.ventaPresentacion || inventory.presentacion || '')
        : (dataset.devolucionPresentacion || inventory.presentacion || '')
    );
    const directRaw = type === 'SALE' ? dataset.ventaImporteNetoLinea : dataset.devolucionImporteLinea;
    const directNet = directRaw === undefined || directRaw === null || String(directRaw).trim() === '' ? null : parseMoney(directRaw);
    op.lines.push({
      productKey,
      codigo: code,
      generica: generic,
      distintiva: distinctive,
      presentacion: presentation,
      departamento: normalizeText(inventory.departamento || 'SIN CLASIFICACIÓN'),
      proveedor: supplierByCode.get(code) || '',
      titular: titularByCode.get(productKey) || '',
      stock: Number(inventory.stock || 0) || 0,
      quantity: Math.abs(Number(row.cantidad || 0) || 0),
      costUnit: parseMoney(row.costo),
      priceUnit: parseMoney(row.precio),
      gross: Math.abs(Number(row.cantidad || 0) || 0) * parseMoney(row.precio),
      directNet,
      reintegrated: normalizeText(`${row.movimiento || ''} ${row.observaciones || ''}`).includes('REINTEGR'),
      observations: String(row.observaciones || '')
    });
    const normalizedFolio = normalizeText(op.folio).replace(/\s+/g, '-');
    if (type === 'SALE' && (canceledFolios.has(normalizedFolio) || normalizeText(`${row.movimiento || ''} ${row.observaciones || ''}`).includes('CANCEL'))) op.canceled = true;
  }
  return { operations: Array.from(operations.values()), users };
}

function allocateOperation(op) {
  const grossTotal = op.lines.reduce((sum, line) => sum + line.gross, 0);
  const directCount = op.lines.filter(line => line.directNet !== null).length;
  let target = op.total > 0 ? op.total : Math.max(0, grossTotal - op.discount - op.wallet);
  if (op.type === 'RETURN') target = op.total > 0 ? op.total : grossTotal;
  const allocated = [];
  let accumulated = 0;
  op.lines.forEach((line, index) => {
    let net;
    if (line.directNet !== null) net = Math.max(0, line.directNet);
    else if (grossTotal > 0) net = Math.max(0, target * (line.gross / grossTotal));
    else net = 0;
    if (index === op.lines.length - 1 && directCount !== op.lines.length) net = Math.max(0, target - accumulated);
    net = roundMoney(net);
    accumulated = roundMoney(accumulated + net);
    allocated.push({ ...line, net });
  });
  if (allocated.length && Math.abs(accumulated - target) > 0.01) {
    allocated[allocated.length - 1].net = roundMoney(Math.max(0, allocated[allocated.length - 1].net + (target - accumulated)));
  }
  return allocated;
}

function matchesLine(line, productSearch, department, supplier = 'TODOS', titular = 'TODOS') {
  const holder = normalizeText(titular);
  if (holder && holder !== 'TODOS' && (cleanTitular(line.titular) || UNKNOWN_TITULAR) !== holder) return false;
  const supplierFilter = normalizeText(supplier);
  if (supplierFilter && supplierFilter !== 'TODOS' && normalizeText(line.proveedor) !== supplierFilter) return false;
  const departmentFilter = normalizeText(department);
  if (departmentFilter && departmentFilter !== 'TODOS' && normalizeText(line.departamento) !== departmentFilter) return false;
  const query = normalizeText(productSearch);
  if (!query) return true;
  const haystack = normalizeText(`${line.codigo} ${line.generica} ${line.distintiva} ${line.presentacion}`);
  return query.split(' ').filter(Boolean).every(token => haystack.includes(token));
}

function emptyProduct(line) {
  return {
    key: line.productKey,
    codigo: line.codigo,
    generica: line.generica,
    distintiva: line.distintiva,
    presentacion: line.presentacion,
    departamento: line.departamento || 'SIN CLASIFICACIÓN',
    proveedor: line.proveedor || '',
    titular: line.titular || '',
    stock: roundMoney(line.stock || 0),
    soldPieces: 0,
    physicalSales: 0, onlineSales: 0, physicalPieces: 0, onlinePieces: 0,
    returnedPieces: 0,
    netPieces: 0,
    sales: 0,
    returns: 0,
    netSales: 0,
    cost: 0,
    utility: 0,
    tickets: new Set(),
    lastSale: '',
    sparkline: Array(12).fill(0)
  };
}

function summarizeOperations(operations, range, filters = {}) {
  const start = safeIsoDate(range.start);
  const end = safeIsoDate(range.end);
  const days = inclusiveDays(start, end);
  const products = new Map();
  const daily = new Map();
  const dayOfWeek = Array.from({ length: 7 }, (_, index) => ({
    index,
    label: ['DOM','LUN','MAR','MIÉ','JUE','VIE','SÁB'][index],
    sales: 0,
    pieces: 0,
    tickets: new Set(),
    activeDates: new Set(),
    occurrences: 0
  }));
  // El comportamiento semanal debe ser comparable entre días aunque el rango
  // contenga, por ejemplo, cinco jueves y sólo cuatro lunes. Contamos cada
  // ocurrencia real del día dentro del periodo y después calculamos el promedio
  // neto por día de la semana; el total se conserva para trazabilidad.
  for (let cursor = dateFromIso(start); cursor && cursor <= dateFromIso(end); cursor = new Date(cursor.getTime() + DAY_MS)) {
    dayOfWeek[cursor.getDay()].occurrences += 1;
  }
  const userStats = new Map();
  const departmentStats = new Map();
  const monthlyDepartmentStats = new Map();
  // Los departamentos se agregan con las MISMAS partidas, costos y devoluciones
  // que alimentan las KPI generales; nunca se estiman desde precios de inventario.
  function acumularDepartamento(map, key, departamento, period, op, line, revenue, pieces, costContribution) {
    let item = map.get(key);
    if (!item) {
      item = { departamento, period, sales:0, returns:0, netSales:0, cost:0, utility:0,
        soldPieces:0, returnedPieces:0, netPieces:0, tickets:new Set() };
      map.set(key, item);
    }
    if (op.type === 'RETURN') {
      item.returns += Math.abs(revenue);
      item.returnedPieces += Math.abs(pieces);
    } else {
      item.sales += revenue;
      item.soldPieces += pieces;
      item.tickets.add(op.folio || op.key);
    }
    item.netSales += revenue;
    item.cost += costContribution;
    item.utility += revenue - costContribution;
    item.netPieces += pieces;
  }
  const monthly = new Map();
  const weekly = new Map();
  const monthlyProducts = new Map();
  const weeklyProducts = new Map();
  function acumularProductoPeriodo(map, period, op, line, sign, costContribution) {
    const key = `${period}|${line.productKey}`;
    let record = map.get(key);
    if (!record) {
      record = { period, codigo:line.codigo, producto:[line.generica,line.distintiva].filter(Boolean).join(' '),
        presentacion:line.presentacion, proveedor:line.proveedor, item:periodAccumulator() };
      map.set(key, record);
    }
    const single = new Map([[period,record.item]]);
    addToPeriod(single,period,op,line,sign,costContribution);
  }
  const saleTickets = new Set();
  const returnTickets = new Set();
  let grossSales = 0;
  let returns = 0;
  let piecesSold = 0;
  let piecesReturned = 0;
  let cost = 0;
  const channels = {online:0,fisica:0,onlineCount:0,fisicaCount:0,reparto:0};
  let canceledAmount = 0;
  let cancellations = 0;
  const startDate = dateFromIso(start);

  for (const op of operations) {
    if (!op.date || op.date < start || op.date > end) continue;
    const allocated = allocateOperation(op);
    const matched = allocated.filter(line => matchesLine(line, filters.productSearch, filters.department, filters.supplier, filters.titular));
    if (!matched.length) continue;
    if (op.canceled && op.type === 'SALE') {
      cancellations += 1;
      canceledAmount += matched.reduce((sum, line) => sum + line.net, 0);
      continue;
    }
    const sign = op.type === 'RETURN' ? -1 : 1;
    const dateStats = daily.get(op.date) || { date: op.date, sales: 0, pieces: 0, utility: 0, tickets: new Set(), returns: 0 };
    const dateObject = dateFromIso(op.date);
    const dow = dateObject ? dateObject.getDay() : 0;
    const bucketIndex = startDate && dateObject && days > 0 ? Math.min(11, Math.max(0, Math.floor(((dateObject - startDate) / DAY_MS) / Math.max(1, days / 12)))) : 0;
    let opMatchedNet = 0;
    let opMatchedPieces = 0;
    let opMatchedCost = 0;
    for (const line of matched) {
      const revenue = roundMoney(sign * line.net);
      const quantity = roundMoney(sign * line.quantity);
      const costContribution = op.type === 'RETURN'
        ? (line.reintegrated ? -Math.abs(line.costUnit * line.quantity) : 0)
        : Math.abs(line.costUnit * line.quantity);
      const utility = roundMoney(revenue - costContribution);
      const month = op.date.slice(0,7);
      const week = startOfWeekIso(op.date);
      const departamento = normalizeText(line.departamento) || 'SIN CLASIFICACIÓN';
      acumularDepartamento(departmentStats, departamento, departamento, '', op, line, revenue, quantity, costContribution);
      acumularDepartamento(monthlyDepartmentStats, `${month}|${departamento}`, departamento, month, op, line, revenue, quantity, costContribution);
      addToPeriod(monthly, month, op, line, sign, costContribution);
      addToPeriod(weekly, week, op, line, sign, costContribution);
      acumularProductoPeriodo(monthlyProducts,month,op,line,sign,costContribution);
      acumularProductoPeriodo(weeklyProducts,week,op,line,sign,costContribution);
      opMatchedNet += revenue;
      opMatchedPieces += quantity;
      opMatchedCost += costContribution;
      let product = products.get(line.productKey);
      if (!product) {
        product = emptyProduct(line);
        products.set(line.productKey, product);
      }
      if (op.type === 'RETURN') {
        product.returnedPieces += line.quantity;
        product.returns += line.net;
      } else {
        product.soldPieces += line.quantity;
        product.sales += line.net;
        if (op.online) { product.onlineSales += line.net; product.onlinePieces += line.quantity; }
        else { product.physicalSales += line.net; product.physicalPieces += line.quantity; }
        if (op.online && line.codigo === "SERV-REPARTO-SHOP") channels.reparto += line.net;
        if (!product.lastSale || op.date > product.lastSale) product.lastSale = op.date;
      }
      product.netPieces += quantity;
      product.netSales += revenue;
      product.cost += costContribution;
      product.utility += utility;
      product.tickets.add(op.folio || op.key);
      product.sparkline[bucketIndex] += revenue;
    }
    opMatchedNet = roundMoney(opMatchedNet);
    opMatchedPieces = roundMoney(opMatchedPieces);
    opMatchedCost = roundMoney(opMatchedCost);
    const opUtility = roundMoney(opMatchedNet - opMatchedCost);
    if (op.type === 'RETURN') {
      returns += Math.abs(opMatchedNet);
      piecesReturned += Math.abs(opMatchedPieces);
      returnTickets.add(op.folio || op.key);
      dateStats.returns += Math.abs(opMatchedNet);
    } else {
      grossSales += opMatchedNet;
      if (op.online) { channels.online += opMatchedNet; channels.onlineCount++; }
      else { channels.fisica += opMatchedNet; channels.fisicaCount++; }
      piecesSold += opMatchedPieces;
      saleTickets.add(op.folio || op.key);
      dateStats.tickets.add(op.folio || op.key);
      dayOfWeek[dow].tickets.add(op.folio || op.key);
    }
    cost += opMatchedCost;
    dateStats.sales += opMatchedNet;
    dateStats.pieces += opMatchedPieces;
    dateStats.utility += opUtility;
    dayOfWeek[dow].sales += opMatchedNet;
    dayOfWeek[dow].pieces += opMatchedPieces;
    dayOfWeek[dow].activeDates.add(op.date);
    daily.set(op.date, dateStats);

    const user = op.user || 'SIN USUARIO';
    const userEntry = userStats.get(user) || { usuario: user, sales: 0, pieces: 0, tickets: new Set() };
    userEntry.sales += opMatchedNet;
    userEntry.pieces += opMatchedPieces;
    if (op.type === 'SALE') userEntry.tickets.add(op.folio || op.key);
    userStats.set(user, userEntry);


  }

  fillEmptyPeriods(monthly, start, end, 'M');
  fillEmptyPeriods(weekly, start, end, 'W');
  const netSales = roundMoney(grossSales - returns);
  cost = roundMoney(cost);
  const utility = roundMoney(netSales - cost);
  const netPieces = roundMoney(piecesSold - piecesReturned);
  const finalizarDepartamento = item => {
    const netSalesDept = roundMoney(item.netSales);
    const utilityDept = roundMoney(item.utility);
    return {
      departamento:item.departamento,
      ...(item.period ? { period:item.period } : {}),
      sales:roundMoney(item.sales), returns:roundMoney(item.returns),
      netSales:netSalesDept, cost:roundMoney(item.cost), utility:utilityDept,
      margin:netSalesDept > 0 ? roundMoney(100 * utilityDept / netSalesDept) : 0,
      shareSales:netSales > 0 ? roundMoney(100 * netSalesDept / netSales) : 0,
      soldPieces:roundMoney(item.soldPieces), returnedPieces:roundMoney(item.returnedPieces),
      netPieces:roundMoney(item.netPieces), pieces:roundMoney(item.netPieces),
      tickets:item.tickets.size, averageTicket:item.tickets.size ? roundMoney(netSalesDept/item.tickets.size) : 0
    };
  };
  const departments = Array.from(departmentStats.values()).map(finalizarDepartamento)
    .sort((a, b) => b.netSales - a.netSales || a.departamento.localeCompare(b.departamento,'es'));
  const monthlyDepartments = Array.from(monthlyDepartmentStats.values()).map(finalizarDepartamento)
    .sort((a,b) => a.period.localeCompare(b.period) || b.netSales - a.netSales);
  const activeDays = Array.from(daily.values()).filter(item => Math.abs(item.sales) > 0.009 || item.tickets.size).length;
  const productList = Array.from(products.values()).map(product => {
    product.soldPieces = roundMoney(product.soldPieces);
    product.returnedPieces = roundMoney(product.returnedPieces);
    product.netPieces = roundMoney(product.netPieces);
    product.sales = roundMoney(product.sales);
    for (const k of ["physicalSales","onlineSales","physicalPieces","onlinePieces"]) product[k] = roundMoney(product[k]);
    product.returns = roundMoney(product.returns);
    product.netSales = roundMoney(product.netSales);
    product.cost = roundMoney(product.cost);
    product.utility = roundMoney(product.utility);
    product.margin = product.netSales > 0 ? roundMoney((product.utility / product.netSales) * 100) : 0;
    product.ticketCount = product.tickets.size;
    product.returnRate = product.soldPieces > 0 ? roundMoney((product.returnedPieces / product.soldPieces) * 100) : 0;
    product.avgDailyPieces = days > 0 ? product.netPieces / days : 0;
    product.daysInventory = product.avgDailyPieces > 0 ? roundMoney(product.stock / product.avgDailyPieces) : null;
    product.sparkline = product.sparkline.map(roundMoney);
    delete product.tickets;
    return product;
  });

  return {
    start,
    end,
    days,
    kpis: {
      grossSales: roundMoney(grossSales),
      returns: roundMoney(returns),
      netSales,
      tickets: saleTickets.size,
      returnTickets: returnTickets.size,
      piecesSold: roundMoney(piecesSold),
      piecesReturned: roundMoney(piecesReturned),
      netPieces,
      cost,
      utility,
      margin: netSales > 0 ? roundMoney((utility / netSales) * 100) : 0,
      averageTicket: saleTickets.size ? roundMoney(netSales / saleTickets.size) : 0,
      products: productList.filter(item => item.soldPieces > 0 || item.returnedPieces > 0).length,
      activeDays,
      averageDaily: activeDays ? roundMoney(netSales / activeDays) : 0,
      cancellations,
      canceledAmount: roundMoney(canceledAmount)
    },
    channels: Object.fromEntries(Object.entries(channels).map(([k,v])=>[k,roundMoney(v)])),
    series: compressDailySeries(daily, start, end),
    monthly: periodRows(monthly, 'M'),
    weekly: periodRows(weekly, 'W'),
    monthlyProducts: productPeriodRows(monthlyProducts, 'M'),
    weeklyProducts: productPeriodRows(weeklyProducts, 'W'),
    dayOfWeek: dayOfWeek.map(item => ({
      label: item.label,
      // `sales` mantiene el total histórico del rango para compatibilidad.
      sales: roundMoney(item.sales),
      totalSales: roundMoney(item.sales),
      averageSales: item.occurrences ? roundMoney(item.sales / item.occurrences) : 0,
      pieces: roundMoney(item.pieces),
      averagePieces: item.occurrences ? roundMoney(item.pieces / item.occurrences) : 0,
      tickets: item.tickets.size,
      occurrences: item.occurrences,
      activeDays: item.activeDates.size
    })),
    users: Array.from(userStats.values()).map(item => ({ usuario: item.usuario, sales: roundMoney(item.sales), pieces: roundMoney(item.pieces), tickets: item.tickets.size })).sort((a, b) => b.sales - a.sales),
    departments,
    monthlyDepartments,
    products: productList
  };
}

function compressDailySeries(daily, start, end) {
  const days = inclusiveDays(start, end);
  const entries = Array.from(daily.values()).sort((a, b) => a.date.localeCompare(b.date));
  if (days <= 120) {
    const full = [];
    for (let date = start; date && date <= end; date = addDays(date, 1)) {
      const item = daily.get(date) || { date, sales: 0, pieces: 0, utility: 0, tickets: new Set(), returns: 0 };
      full.push({ label: date.slice(5), date, sales: roundMoney(item.sales), pieces: roundMoney(item.pieces), utility: roundMoney(item.utility), tickets: item.tickets?.size || 0, returns: roundMoney(item.returns || 0) });
    }
    return full;
  }
  const groups = new Map();
  const monthly = days > 550;
  for (const item of entries) {
    const date = dateFromIso(item.date);
    if (!date) continue;
    let key;
    let label;
    if (monthly) {
      key = item.date.slice(0, 7);
      label = key;
    } else {
      const monday = new Date(date);
      const day = monday.getDay() || 7;
      monday.setDate(monday.getDate() - day + 1);
      key = isoFromDate(monday);
      label = key.slice(5);
    }
    const group = groups.get(key) || { label, date: key, sales: 0, pieces: 0, utility: 0, tickets: 0, returns: 0 };
    group.sales += item.sales;
    group.pieces += item.pieces;
    group.utility += item.utility;
    group.tickets += item.tickets?.size || 0;
    group.returns += item.returns || 0;
    groups.set(key, group);
  }
  return Array.from(groups.values()).map(item => ({ ...item, sales: roundMoney(item.sales), pieces: roundMoney(item.pieces), utility: roundMoney(item.utility), returns: roundMoney(item.returns) }));
}


function daysSince(iso, reference) {
  const start = dateFromIso(iso);
  const end = dateFromIso(reference);
  if (!end) return null;
  if (!start) return null;
  return Math.max(0, Math.floor((end - start) / DAY_MS));
}

function mergeProductComparisons(current, previous, inventory, lastSales, endDate, filters = {}, latestRegularCosts = new Map()) {
  const previousByKey = new Map(previous.products.map(item => [item.key, item]));
  const currentByKey = new Map(current.products.map(item => [item.key, item]));
  const days = Math.max(1, current.days || 1);
  for (const product of current.products) {
    const prev = previousByKey.get(product.key) || {};
    product.previousSales = roundMoney(prev.netSales || 0);
    product.previousPieces = roundMoney(prev.netPieces || 0);
    product.growth = percentChange(product.netSales, product.previousSales);
    const inventoryItem = inventory.byKey.get(product.key) || {};
    product.stock = roundMoney(inventoryItem.stock ?? product.stock ?? 0);
    product.departamento = product.departamento || inventoryItem.departamento || 'SIN CLASIFICACIÓN';
    product.presentacion = product.presentacion || inventoryItem.presentacion || '';
    product.lastCost = latestRegularCosts.get(normalizeText(product.codigo)) ?? (parseMoney(inventoryItem.costo) || null);
    product.avgDailyPieces = product.netPieces > 0 ? product.netPieces / days : 0;
    product.daysInventory = product.avgDailyPieces > 0 ? roundMoney(product.stock / product.avgDailyPieces) : null;
    product.lastSale = lastSales.get(normalizeText(product.codigo)) || product.lastSale || '';
    product.daysWithoutSale = product.lastSale ? daysSince(product.lastSale, endDate) : null;
    product.trend = classifyTrend(product);
  }

  const dormant = [];
  const productSearch = normalizeText(filters.productSearch);
  const department = normalizeText(filters.department);
  const supplier = normalizeText(filters.supplier);
  for (const item of inventory.byKey.values()) {
    if (item.stock <= 0 || currentByKey.has(item.key)) continue;
    if (normalizeText(filters.titular) && normalizeText(filters.titular) !== 'TODOS' && (cleanTitular(item.titular) || UNKNOWN_TITULAR) !== normalizeText(filters.titular)) continue;
    if (department && department !== 'TODOS' && normalizeText(item.departamento) !== department) continue;
    if (supplier && supplier !== 'TODOS' && normalizeText(filters.supplierByCode?.get(normalizeText(item.codigo))) !== supplier) continue;
    const haystack = normalizeText(`${item.codigo} ${item.generica} ${item.distintiva} ${item.presentacion}`);
    if (productSearch && !productSearch.split(' ').filter(Boolean).every(token => haystack.includes(token))) continue;
    const lastSale = lastSales.get(normalizeText(item.codigo)) || '';
    const daysWithoutSale = lastSale ? daysSince(lastSale, endDate) : null;
    if (daysWithoutSale !== null && daysWithoutSale < 90) continue;
    dormant.push({
      key: item.key,
      codigo: item.codigo,
      generica: item.generica,
      distintiva: item.distintiva,
      presentacion: item.presentacion,
      departamento: item.departamento,
      proveedor: filters.supplierByCode?.get(normalizeText(item.codigo)) || '',
      titular: item.titular || '',
      lastCost: latestRegularCosts.get(normalizeText(item.codigo)) ?? (parseMoney(item.costo) || null),
      stock: item.stock,
      soldPieces: 0,
      returnedPieces: 0,
      netPieces: 0,
      sales: 0,
      returns: 0,
      netSales: 0,
      cost: 0,
      utility: 0,
      margin: 0,
      ticketCount: 0,
      returnRate: 0,
      previousSales: roundMoney(previousByKey.get(item.key)?.netSales || 0),
      previousPieces: roundMoney(previousByKey.get(item.key)?.netPieces || 0),
      growth: previousByKey.get(item.key)?.netSales ? -100 : 0,
      avgDailyPieces: 0,
      daysInventory: null,
      lastSale,
      daysWithoutSale,
      trend: 'SIN MOVIMIENTO',
      sparkline: Array(12).fill(0),
      dormant: true
    });
  }
  dormant.sort((a, b) => (b.daysWithoutSale ?? 99999) - (a.daysWithoutSale ?? 99999) || b.stock - a.stock);
  current.products.push(...dormant.slice(0, 150));
}

function classifyTrend(product) {
  if (product.dormant || (product.daysWithoutSale !== null && product.daysWithoutSale >= 90)) return 'SIN MOVIMIENTO';
  if (product.previousSales <= 0 && product.netSales > 0) return 'PRODUCTO NUEVO';
  if (product.growth === null) return product.netSales > 0 ? 'PRODUCTO NUEVO' : 'SIN HISTORIAL';
  if (product.growth >= 15) return 'CRECIENTE';
  if (product.growth <= -15) return 'DECRECIENTE';
  return 'ESTABLE';
}

function buildAlerts(products) {
  const alerts = [];
  for (const product of products) {
    const name = [product.generica, product.distintiva, product.presentacion].filter(Boolean).join(' ') || product.codigo || 'PRODUCTO';
    if (product.utility < -0.01) alerts.push({ type: 'PÉRDIDA', severity: 'high', codigo: product.codigo, product: name, message: `Utilidad negativa de ${roundMoney(product.utility)} en el periodo.` });
    if (product.returnRate >= 15 && product.soldPieces > 0) alerts.push({ type: 'DEVOLUCIONES', severity: 'high', codigo: product.codigo, product: name, message: `${product.returnRate.toFixed(1)}% de las piezas vendidas fueron devueltas.` });
    if (product.trend === 'DECRECIENTE' && product.previousSales > 0) alerts.push({ type: 'VENTA EN DESCENSO', severity: 'medium', codigo: product.codigo, product: name, message: `La venta disminuyó ${Math.abs(product.growth || 0).toFixed(1)}% contra el periodo anterior.` });
    if (product.daysInventory !== null && product.daysInventory <= 7 && product.stock > 0) alerts.push({ type: 'POSIBLE DESABASTO', severity: 'high', codigo: product.codigo, product: name, message: `Existencia estimada para ${product.daysInventory.toFixed(1)} día(s).` });
    if (product.daysInventory !== null && product.daysInventory >= 180 && product.stock > 0) alerts.push({ type: 'SOBREINVENTARIO', severity: 'medium', codigo: product.codigo, product: name, message: `Existencia estimada para ${product.daysInventory.toFixed(0)} días.` });
    if (product.trend === 'SIN MOVIMIENTO' && product.stock > 0) alerts.push({ type: 'SIN MOVIMIENTO', severity: 'low', codigo: product.codigo, product: name, message: product.daysWithoutSale === null ? 'Tiene existencia y no registra ventas históricas.' : `Lleva ${product.daysWithoutSale} día(s) sin venta.` });
  }
  const priority = { high: 0, medium: 1, low: 2 };
  return alerts.sort((a, b) => priority[a.severity] - priority[b.severity] || a.type.localeCompare(b.type, 'es')).slice(0, 250);
}

function compareKpis(current, previous) {
  const keys = ['netSales','tickets','netPieces','utility','margin','averageTicket','averageDaily','returns'];
  const output = {};
  for (const key of keys) output[key] = percentChange(current.kpis[key], previous.kpis[key]);
  return output;
}

function resolvePeriods(payload = {}) {
  const end = safeIsoDate(payload.end) || isoFromDate(new Date());
  const start = safeIsoDate(payload.start) || addDays(end, -29);
  if (!start || !end || start > end) throw new Error('Rango de fechas inválido para Tendencias de ventas.');
  const days = inclusiveDays(start, end);
  if (days > 3660) throw new Error('El periodo máximo para Tendencias de ventas es de 10 años.');
  const previousEnd = safeIsoDate(payload.previousEnd) || addDays(start, -1);
  const previousStart = safeIsoDate(payload.previousStart) || addDays(previousEnd, -(days - 1));
  return { current: { start, end }, previous: { start: previousStart, end: previousEnd } };
}



function buildWebSalesTrends({kardexRows=[],inventoryRows=[],registryRows=[],payload={}}={}) {
  const began=Date.now(), periods=resolvePeriods(payload);
  const registry=new Map();
  for(const row of registryRows){const c=row.cells||[];addTitular(registry,registryKey(c[0]),cleanTitular(c[7]));}
  const inventory=loadInventory(inventoryRows,registry);
  const all=kardexRows.map((r,i)=>{
    const row=legacyRowToKardex({row_key:r.key||r.rowKey||String(i),order_index:r.orderIndex??i,cells_json:JSON.stringify(r.cells||[]),attrs_json:JSON.stringify(r.attrs||{})});
    // Some historical formats appended numeric IVA/price, not a holder.
    if(!/[A-ZÁÉÍÓÚÑ]/i.test(String(row.titularRegistroSanitario||''))) row.titularRegistroSanitario='';
    row.proveedor=(r.cells||[])[9]||'';
    return row;
  });
  const sorted=all.slice().sort((a,b)=>String(a.date_key).localeCompare(String(b.date_key)) || a.order_index-b.order_index);
  const canceled=new Set(), suppliers=new Map(), costs=new Map(), lastSales=new Map();
  for(const row of sorted){
    if(isCancellationRow(row)){
      const folio=extractOriginalSaleFolio(row);
      if(folio)canceled.add(folio);
    }
    const code=normalizeText(row.codigo),supplier=normalizeText(row.proveedor),m=normalizeText(row.movimiento);
    if(!code || !row.date_key || !(/ENTRADA|ADQUISICION/.test(m)||row.folio_prefix==='EN') || /CANCEL|DEVOL/.test(m))continue;
    if(supplier && !['MOSTRADOR','VENTA MOSTRADOR','NO APLICA','SIN PROVEEDOR','SIN PROVEEDOR IDENTIFICADO','SIN PROVEEDOR / DESTINO','-'].includes(supplier))suppliers.set(code,supplier);
    const cost=parseMoney(row.costo);if(cost>=1)costs.set(code,roundMoney(cost));
  }
  for(const row of sorted){
    const folio=normalizeText(row.folio_key||row.folio).replace(/[^A-Z0-9]+/g,'-').replace(/^-+|-+$/g,'');
    if(isSaleRow(row)&&!canceled.has(folio)&&row.date_key)lastSales.set(normalizeText(row.codigo),row.date_key);
  }
  const titulares=loadProductTitulares(inventory,registry,all);
  const min=periods.previous.start<periods.current.start?periods.previous.start:periods.current.start;
  const max=periods.previous.end>periods.current.end?periods.previous.end:periods.current.end;
  const rows=sorted.filter(r=>rowInRange(r,min,max)&&rowMatchesUser(r,normalizeText(payload.user||'TODOS')));
  const built=buildOperations(rows,canceled,inventory.byKey,suppliers,titulares);
  const filters={productSearch:payload.productSearch||'',department:payload.department||'TODOS',supplier:payload.supplier||'TODOS',titular:payload.titular||'TODOS',supplierByCode:suppliers};
  const current=summarizeOperations(built.operations,periods.current,filters), previous=summarizeOperations(built.operations,periods.previous,filters);
  const prevDeps=new Map(previous.departments.map(x=>[x.departamento,x]));
  for(const x of current.departments){
    const prev=prevDeps.get(x.departamento);x.previousSales=roundMoney(prev?.netSales||0);x.previousUtility=roundMoney(prev?.utility||0);x.growth=percentChange(x.netSales,x.previousSales);x.utilityGrowth=percentChange(x.utility,x.previousUtility);
    // Aliases for the prior HTML's export.
    x.sales=x.netSales;x.pieces=x.netPieces;
  }
  mergeProductComparisons(current,previous,inventory,lastSales,periods.current.end,filters,costs);
  current.products.sort((a,b)=>b.netSales-a.netSales||b.netPieces-a.netPieces);
  current.alerts=buildAlerts(current.products);
  const costByCode=new Map(current.products.map(p=>[normalizeText(p.codigo),p.lastCost??null]));
  for(const entries of [current.monthlyProducts,current.weeklyProducts])for(const entry of entries){
    entry.lastCost=costByCode.get(normalizeText(entry.codigo))??null;
    entry.titular=titulares.get(normalizeText(entry.codigo))||'';
  }
  const dates=sorted.filter(r=>isSaleRow(r)&&r.date_key).map(r=>r.date_key);
  return {ok:true,current,previous:{start:previous.start,end:previous.end,days:previous.days,kpis:previous.kpis,channels:previous.channels},
    comparisons:compareKpis(current,previous),filters:{titular:filters.titular,supplier:filters.supplier,user:payload.user||'TODOS',department:filters.department,productSearch:filters.productSearch},
    options:{users:[...new Set(all.map(x=>normalizeText(x.usuario)).filter(Boolean))].sort(),departments:[...inventory.departments].sort(),
      suppliers:[...new Set(suppliers.values())].sort((a,b)=>a.localeCompare(b,'es')),titulares:[UNKNOWN_TITULAR,...[...new Set(titulares.values())].filter(Boolean).sort((a,b)=>a.localeCompare(b,'es'))]},
    meta:{elapsedMs:Date.now()-began,rowsScanned:rows.length,totalKardexRows:all.length,totalSaleRows:dates.length,availableStart:dates[0]||'',availableEnd:dates.at(-1)||'',source:'Kardex + Inventario del espejo · Titular documentado'}};
}
window.MacroxelWebSalesTrends=Object.freeze({build:buildWebSalesTrends,version:'1.0.23'});

})();
