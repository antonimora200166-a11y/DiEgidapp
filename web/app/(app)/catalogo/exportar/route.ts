// Descarga en Excel del catálogo: todo lo que trae la lista con los filtros, la búsqueda y el
// orden de la dirección (no solo la página que se ve). Sale de public.catalogo_filtrado, con sus
// mismos permisos: los costos solo le llegan a administración. Hoja «Catálogo» y hoja «Filtros».
import { NextResponse, type NextRequest } from 'next/server';
import { perfilActual } from '@/lib/sesion';
import { supabaseServidor } from '@/lib/supabase/server';
import { areasDe, type Area } from '@/lib/roles';
import { crearXlsx, type Celda } from '@/lib/xlsx-escribir';
import { filtrosDe, type Params } from '../filtros';
import { faltasDe, necesitaPresentacion, NOMBRE_TIPO, type ProductoCatalogo } from '../tipos';

const POR_LLAMADA = 500;   // lo más que entrega public.catalogo_filtrado de una vez
const TOPE = 20000;        // red de seguridad: el catálogo entero son unas 1.600 filas

const num = (v: unknown): Celda => (v === null || v === undefined || v === '' ? null : Number(v));
const estado = (p: ProductoCatalogo) =>
  !p.activo ? 'Inactivo' : !p.id ? (necesitaPresentacion(p) ? 'Sin presentación' : 'Carta')
  : p.estado === 'PROVISIONAL' ? 'Provisional' : 'Validado';

type Col = { t: string; v: (p: ProductoCatalogo) => Celda; solo?: 'admin' | 'datos' };
const COLUMNAS: Col[] = [
  { t: 'Código', v: (p) => p.codigo },
  { t: 'Genérico', v: (p) => p.generico },
  { t: 'Marca', v: (p) => p.marca || null },
  { t: 'Presentación', v: (p) => p.presentacion || null },
  { t: 'Área', v: (p) => (p.area === 'BAR' ? 'Bar' : 'Cocina') },
  { t: 'Tipo', v: (p) => NOMBRE_TIPO[p.tipo] ?? p.tipo },
  { t: 'Categoría', v: (p) => p.categoria_nombre ?? 'Sin categoría' },
  { t: 'Unidad base', v: (p) => p.unidad_base },
  { t: 'Unidad de compra', v: (p) => p.unidad_compra || null },
  { t: 'Contenido (unidad base)', v: (p) => (p.contenido_variable ? null : num(p.contenido_base)) },
  { t: 'Contenido variable', v: (p) => (p.id ? (p.contenido_variable ? 'sí' : 'no') : null) },
  { t: 'Conservación', v: (p) => p.conservacion ?? null },
  { t: 'Temp. máx. llegada (°C)', v: (p) => num(p.temp_max_llegada), solo: 'datos' },
  { t: 'Estado', v: estado },
  { t: 'Clase ABC', v: (p) => p.clase_abc ?? null, solo: 'datos' },
  { t: 'Costo de partida (por unidad base)', v: (p) => num(p.costo_referencia), solo: 'admin' },
  { t: 'Costo promedio (por unidad base)', v: (p) => num(p.costo_promedio), solo: 'admin' },
  { t: 'Saldo (unidad base)', v: (p) => (p.id ? num(p.saldo) : null), solo: 'datos' },
  { t: 'Con kardex', v: (p) => (p.id ? (p.con_kardex ? 'sí' : 'no') : null) },
  { t: 'Creado por', v: (p) => (p.id ? p.creado_por ?? 'migración' : null) },
  { t: 'Creado', v: (p) => (p.creado_en ? p.creado_en.slice(0, 10) : null) },
];

// la hoja «Filtros»: lo que había puesto quien descargó, en palabras
const NOMBRE_FILTRO: Record<string, string> = {
  area: 'Área', estado: 'Estado', activos: 'Activos', tipo: 'Tipo', unidad: 'Unidad base', cat: 'Categoría (código)',
  cons: 'Conservación', abc: 'Clase ABC', falta: 'Le falta', kardex: 'Kardex', variable: 'Contenido variable',
  q: 'Búsqueda', orden: 'Orden', agrupar: 'Agrupado por',
};

export async function GET(req: NextRequest) {
  const perfil = await perfilActual();
  if (perfil.rol === 'servicio') return NextResponse.json({ error: 'Sin acceso al catálogo.' }, { status: 403 });
  const sp: Params = Object.fromEntries(req.nextUrl.searchParams);
  const areas: Area[] = areasDe(perfil).length ? areasDe(perfil) : ['BAR', 'COCINA'];   // auditoría ve todo
  const filtros = filtrosDe(sp, areas);
  const esAdmin = perfil.rol === 'admin';
  const supabase = await supabaseServidor();

  const filas: ProductoCatalogo[] = [];
  for (let desde = 0; desde < TOPE; desde += POR_LLAMADA) {
    const { data, error } = await supabase.rpc('catalogo_filtrado', {
      p_filtros: filtros, p_orden: sp.orden ?? 'nombre', p_agrupar: sp.agrupar ?? null, p_limite: POR_LLAMADA, p_desde: desde,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: error.code === '42501' ? 403 : 400 });
    const lote = (data ?? []) as ProductoCatalogo[];
    filas.push(...lote);
    if (lote.length < POR_LLAMADA || filas.length >= Number(lote[0]?.total ?? 0)) break;
  }

  // costos solo para administración; las columnas de datos que vienen todas vacías no salen
  const cols = [
    ...(sp.agrupar && filas.some((p) => p.grupo) ? [{ t: 'Grupo', v: (p: ProductoCatalogo) => p.grupo } as Col] : []),
    ...COLUMNAS.filter((c) => (c.solo === 'admin' ? esAdmin : true))
      .filter((c) => !c.solo || filas.some((p) => c.v(p) !== null && c.v(p) !== undefined)),
    { t: 'Le falta', v: (p: ProductoCatalogo) => faltasDe(p, esAdmin).join(', ') || null } as Col,
  ];

  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });   // AAAA-MM-DD
  const usados = Object.entries(sp).filter(([k, v]) => v && NOMBRE_FILTRO[k]);
  const resumen: Celda[][] = [
    ['Dato', 'Valor'],
    ['Productos en la descarga', filas.length],
    ['Áreas', filtros.areas.map((a) => (a === 'BAR' ? 'Bar' : 'Cocina')).join(', ')],
    ...(sp.activos ? [] : [['Activos', 'Solo activos (sin inactivos)']] as Celda[][]),
    ...usados.map(([k, v]) => [NOMBRE_FILTRO[k], v === 'todos' && k === 'activos' ? 'Activos e inactivos' : v] as Celda[]),
    ...(usados.length ? [] : [['Filtros', 'Ninguno']] as Celda[][]),
    ['Descargado por', perfil.nombre],
    ['Descargado', new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota' })],
  ];

  const buf = crearXlsx([
    { nombre: 'Catálogo', filas: [cols.map((c) => c.t), ...filas.map((p) => cols.map((c) => c.v(p)))] },
    { nombre: 'Filtros', filas: resumen },
  ]);
  const nombre = `Catálogo Di Égida ${hoy}`;
  return new NextResponse(new Uint8Array(buf), { headers: {
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="catalogo-${hoy}.xlsx"; filename*=UTF-8''${encodeURIComponent(nombre)}.xlsx`,
    'Cache-Control': 'no-store',
  } });
}
