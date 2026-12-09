import Link from 'next/link';
import { redirect } from 'next/navigation';
import { perfilActual } from '@/lib/sesion';
import { supabaseServidor } from '@/lib/supabase/server';
import { areasDe, editaArea, puedeOperar, type Area } from '@/lib/roles';
import BarraFiltros from './BarraFiltros';
import ListaCatalogo from './ListaCatalogo';
import TablaCatalogo from './TablaCatalogo';
import type { ProductoCatalogo } from './tipos';

export const metadata = { title: 'Catálogo' };
const TAMANOS = [80, 200, 500];
const TIPOS: [string, string][] = [['MPe', 'MPe · se compra'], ['MPI', 'MPI · se produce'], ['SIN_COSTO', 'Sin costo'], ['BEBIDA', 'Bebidas'], ['PLATO', 'Platos']];
const DE_VISTA = ['vista', 'por', 'orden', 'agrupar', 'pag'];   // cambian cómo se ve, no qué sale

// Filtros en la dirección, separados por coma: ?tipo=MPe,MPI&unidad=g&cat=LACTEOS…
// (los enlaces viejos ?estado=todos o ?falta=frio siguen sirviendo)
type Params = Record<string, string | undefined>;
const lista = (s: string | undefined, validos?: string[]) =>
  (s ?? '').split(',').map((x) => x.trim()).filter((x) => x && (!validos || validos.includes(x)));

export default async function Catalogo({ searchParams }: { searchParams: Promise<Params> }) {
  const perfil = await perfilActual();
  if (perfil.rol === 'servicio') redirect('/');
  const sp = await searchParams;
  const supabase = await supabaseServidor();
  const areas: Area[] = areasDe(perfil).length ? areasDe(perfil) : ['BAR', 'COCINA'];   // auditoría ve todo
  const valida = areas.filter((a) => editaArea(perfil, a));

  const areasFiltro = lista(sp.area, areas);
  const filtros = {
    areas: areasFiltro.length ? areasFiltro : areas,
    estados: lista(sp.estado, ['PROVISIONAL', 'VALIDADO']),
    activos: ['inactivos', 'todos'].includes(sp.activos ?? '') ? sp.activos : 'activos',
    tipos: lista(sp.tipo, ['MPe', 'MPI', 'SIN_COSTO', 'BEBIDA', 'PLATO']),
    unidades: lista(sp.unidad, ['g', 'ml', 'und']),
    categorias: lista(sp.cat),
    conservacion: lista(sp.cons, ['Ambiente', 'Refrigerado', 'Congelado', 'SIN']),
    abc: lista(sp.abc, ['A', 'B', 'C', 'SIN']),
    faltas: lista(sp.falta, ['categoria', 'frio', 'factor', 'costo', 'tara', 'presentacion']),
    kardex: ['con', 'sin'].includes(sp.kardex ?? '') ? sp.kardex : null,
    variable: ['true', 'false'].includes(sp.variable ?? '') ? sp.variable : null,
    q: (sp.q ?? '').trim(),
  };
  const por = TAMANOS.includes(Number(sp.por)) ? Number(sp.por) : TAMANOS[0];
  const pag = Math.max(1, Number(sp.pag) || 1);
  const vista = sp.vista === 'tarjetas' ? 'tarjetas' : 'lista';

  const [{ data, error }, { data: categorias }, { data: resumen }] = await Promise.all([
    supabase.rpc('catalogo_filtrado', { p_filtros: filtros, p_orden: sp.orden ?? 'nombre', p_agrupar: sp.agrupar ?? null,
                                        p_limite: por, p_desde: (pag - 1) * por }),
    supabase.from('categorias').select('codigo, nombre, area').in('area', areas).eq('activo', true).order('area').order('nombre'),
    supabase.rpc('catalogo_resumen', { p_filtros: filtros }),
  ]);
  if (error) throw new Error(error.message);
  const filas: ProductoCatalogo[] = ((data ?? []) as Omit<ProductoCatalogo, 'edita'>[])
    .map((p) => ({ ...p, edita: !!p.id && valida.includes(p.area) }));   // sin presentación no hay producto que corregir aquí
  const cuenta = new Map(((resumen ?? []) as { clave: string; n: number }[]).map((r) => [r.clave, Number(r.n)]));
  const total = filas.length ? Number(filas[0].total) : 0;
  const paginas = Math.max(1, Math.ceil(total / por));
  const enlace = (cambios: Params) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...sp, ...cambios })) if (v) p.set(k, v);
    return `/catalogo${p.size ? `?${p}` : ''}`;
  };
  const desde = total ? (pag - 1) * por + 1 : 0;
  // un contador prende o apaga su valor dentro del filtro (tipo, estado o «le falta»)
  const contador = (clave: string, valor: string, texto: string, aviso = false) => {
    const v = lista(sp[clave]);
    const n = cuenta.get(valor === 'presentacion' ? 'SIN_PRESENTACION' : valor) ?? 0;
    const href = enlace({ [clave]: (v.includes(valor) ? v.filter((x) => x !== valor) : [...v, valor]).join(',') || undefined, pag: undefined });
    return (
      <Link key={valor} href={href} aria-current={v.includes(valor) ? 'true' : undefined} className={aviso && n > 0 ? 'aviso' : undefined}>
        {texto} {resumen && <b>{n.toLocaleString('es-CO')}</b>}
      </Link>
    );
  };
  // «Ver todo»: sin filtros y con activos e inactivos (se queda la forma de ver: lista o tarjetas, por página)
  const conFiltros = Object.entries(sp).some(([k, v]) => v && !DE_VISTA.includes(k) && k !== 'activos');
  const viendoTodo = sp.activos === 'todos' && !conFiltros;
  const verTodo = `/catalogo?${new URLSearchParams({ activos: 'todos', ...(sp.vista ? { vista: sp.vista } : {}), ...(sp.por ? { por: sp.por } : {}) })}`;
  const inactivos = cuenta.get('INACTIVOS') ?? 0;

  return (
    <>
      <h1 className="pagina-ancha">Catálogo</h1>
      <p style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', margin: '0 0 .4rem' }}>
        {areas.some((a) => puedeOperar(perfil, a)) && <Link href="/catalogo/nuevo">¿No está? Crear producto →</Link>}
        {(valida.length > 0 || perfil.rol === 'auditor') && <Link href="/catalogo/calidad"><strong>Calidad del catálogo: verificar, duplicados, unidades y clases →</strong></Link>}
        <Link href="/fichas">Fichas técnicas →</Link>
      </p>
      <BarraFiltros areas={areas} categorias={categorias ?? []} />

      <nav className="contadores" aria-label="Cuántos hay de cada cosa">
        {TIPOS.map(([v, t]) => contador('tipo', v, t))}
        <span className="separa" aria-hidden />
        {contador('estado', 'PROVISIONAL', 'Provisionales', true)}
        {contador('falta', 'presentacion', 'Sin presentación', true)}
        <span className="separa" aria-hidden />
        {viendoTodo
          ? <span className="suave texto-nota">Viendo todo, activos e inactivos</span>
          : <Link href={verTodo} title="Quita los filtros y trae activos e inactivos">
              Ver todo{sp.activos !== 'todos' && inactivos > 0 && <span className="suave">(+{inactivos.toLocaleString('es-CO')} inactivos)</span>}
            </Link>}
      </nav>

      <div className="linea" style={{ flexWrap: 'wrap', margin: '0 0 .6rem' }}>
        <span className="suave">{total ? `${desde}-${Math.min(pag * por, total)} de ${total} producto(s)` : '0 productos'}</span>
        <span style={{ display: 'flex', gap: '.4rem', alignItems: 'center' }}>
          <span className="suave texto-nota">Por página:</span>
          {TAMANOS.map((t) => (
            <Link key={t} href={enlace({ por: t === TAMANOS[0] ? undefined : String(t), pag: undefined })}
                  className={`boton secundario`} style={{ minHeight: 32, padding: '.1rem .55rem', ...(t === por ? { background: 'var(--marca)', color: 'var(--marca-texto)' } : {}) }}>{t}</Link>
          ))}
          {pag > 1 && <Link className="boton secundario mini" href={enlace({ pag: String(pag - 1) })} aria-label="Página anterior">‹</Link>}
          {pag < paginas && <Link className="boton secundario mini" href={enlace({ pag: String(pag + 1) })} aria-label="Página siguiente">›</Link>}
        </span>
      </div>

      {filas.length ? (
        vista === 'lista'
          ? <TablaCatalogo filas={filas} categorias={categorias ?? []} esAdmin={perfil.rol === 'admin'} />
          : <ListaCatalogo filas={filas} categorias={categorias ?? []} esAdmin={perfil.rol === 'admin'} />
      ) : <p className="tarjeta">No hay productos con estos filtros.</p>}

      {paginas > 1 && (
        <div className="acciones">
          {pag > 1 && <Link className="boton secundario" href={enlace({ pag: String(pag - 1) })}>← Anterior</Link>}
          <span className="suave" style={{ alignSelf: 'center' }}>Página {pag} de {paginas}</span>
          {pag < paginas && <Link className="boton secundario" href={enlace({ pag: String(pag + 1) })}>Siguiente →</Link>}
        </div>
      )}
    </>
  );
}
