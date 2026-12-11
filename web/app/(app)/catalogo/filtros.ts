import type { Area } from '@/lib/roles';

// Filtros del catálogo en la dirección, separados por coma: ?tipo=MPe,MPI&unidad=g&cat=LACTEOS…
// (los enlaces viejos ?estado=todos o ?falta=frio siguen sirviendo). Los usan la pantalla y la
// descarga en Excel, para que las dos traigan exactamente lo mismo.
export type Params = Record<string, string | undefined>;

export const lista = (s: string | undefined, validos?: string[]) =>
  (s ?? '').split(',').map((x) => x.trim()).filter((x) => x && (!validos || validos.includes(x)));

// Lo que se manda a public.catalogo_filtrado y public.catalogo_resumen. areas: las que puede ver quien mira.
export function filtrosDe(sp: Params, areas: Area[]) {
  const areasFiltro = lista(sp.area, areas);
  return {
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
}
export type FiltrosCatalogo = ReturnType<typeof filtrosDe>;
