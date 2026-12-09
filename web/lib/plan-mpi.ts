// Mínimo y máximo de cada MPI según las ventas, y cuánto preparar.
// Los datos vienen de public.plan_mpi (supabase/migrations/20261209090000_plan_mpi.sql).
//   consumo diario d = Σ ventas/día de cada cóctel × lo que lleva su ficha (+ lo que piden los subprocesos)
//   mínimo  = d × (reposición + colchón)          ← punto de reorden
//   máximo  = d × cobertura, sin pasar de d × (vida útil − margen)
// Cócteles nuevos: estimación (como otro cóctel o por semana) mezclada con lo real:
//   d = w × real + (1 − w) × estimado,  w = días con ventas desde que entró a la carta ÷ (semanas × 7)
// Conteos (20261211090000_plan_por_conteos): si la MPI tiene dos conteos en la ventana, su consumo
// diario es el real (conteo anterior + producción − conteo actual) ÷ días; Odoo queda como teórico y
// la diferencia es la merma. Lo que hay = kardex (último conteo + producido) − vendido según Odoo desde
// el conteo − los días que Odoo aún no tiene × consumo diario de los cócteles.

export type Parametros = {
  reposicion_dias: number; colchon_dias: number; cobertura_dias: number; cobertura_lanzamiento_dias: number;
  margen_vida_dias: number; estimacion_semanas: number; minimo_cocteles: number; lote_minimo_fraccion: number;
  conteo_mpi_dias?: number;
};
export type LineaCoctel = { generico_id: string; nombre: string; unidad_base: string; usa: number; hay: number; kardex: boolean };
export type Estimacion = {
  analogo_id: string | null; analogo: string | null; ventas_semana: number | null; desde: string;
  vendidos: number | null; dias_datos: number;
};
export type Coctel = {
  generico_id: string; nombre: string; ficha_codigo: string | null;
  ventas_dia: number | null; vendidos_ventana: number | null; dias_ventana: number | null;
  estimacion: Estimacion | null; lineas: LineaCoctel[];
};
export type Mpi = {
  generico_id: string; nombre: string; unidad_base: string; hay: number; kardex: boolean;
  ficha_id: string | null; ficha_codigo: string | null; neto_esperado: number | null; vida_util_dias: number | null;
  reposicion_dias: number | null; colchon_dias: number | null; cobertura_dias: number | null; lote_minimo: number | null;
  lineas: { generico_id: string; base: number }[];
  // desde los conteos (opcionales: datos anteriores a 20261211090000 no los traen)
  hay_kardex?: number; conteo_fecha?: string | null; desde_fecha?: string | null;
  vendido_desde?: number; dias_sin_ventas?: number; real?: Real | null;
};
/** Consumo real entre el primer y el último conteo de la ventana; merma en el tramo con ventas cargadas. */
export type Real = {
  desde: string; hasta: string; dias: number; consumo: number;
  merma_desde: string | null; merma_hasta: string | null; faltante: number | null; vendido: number | null;
};
export type DatosPlan = {
  parametros: Parametros; hoy?: string;
  ventas: { hasta: string | null; desde: string | null; ventana_dias: number };
  cocteles: Coctel[]; mpis: Mpi[];
};

export type Fuente = 'ventas' | 'mezcla' | 'estimado' | 'sin_datos';
export type DemandaCoctel = { dia: number | null; fuente: Fuente; pesoReal: number; estimadoDia: number | null; realDia: number | null };

/** Ventas por día de un cóctel: reales, estimadas o mezcladas. */
export function demandaCoctel(c: Coctel, porId: Map<string, Coctel>, p: Parametros): DemandaCoctel {
  const real = c.ventas_dia !== null && c.ventas_dia > 0 ? Number(c.ventas_dia) : null;
  const e = c.estimacion;
  if (!e) return real !== null ? { dia: real, fuente: 'ventas', pesoReal: 1, estimadoDia: null, realDia: real } : { dia: null, fuente: 'sin_datos', pesoReal: 0, estimadoDia: null, realDia: null };

  const analogo = e.analogo_id ? porId.get(e.analogo_id) : undefined;
  const estimado = e.ventas_semana !== null ? Number(e.ventas_semana) / 7
    : analogo?.ventas_dia ? Number(analogo.ventas_dia) : null;
  const dias = Number(e.dias_datos) || 0;
  const realDesde = dias > 0 ? Number(e.vendidos ?? 0) / dias : null;
  const w = Math.min(1, dias / (p.estimacion_semanas * 7));
  if (w >= 1 && realDesde !== null) return { dia: realDesde, fuente: 'ventas', pesoReal: 1, estimadoDia: estimado, realDia: realDesde };
  if (estimado === null) return realDesde ? { dia: realDesde, fuente: 'mezcla', pesoReal: w, estimadoDia: null, realDia: realDesde } : { dia: null, fuente: 'sin_datos', pesoReal: 0, estimadoDia: null, realDia: null };
  if (w === 0 || realDesde === null) return { dia: estimado, fuente: 'estimado', pesoReal: 0, estimadoDia: estimado, realDia: null };
  return { dia: w * realDesde + (1 - w) * estimado, fuente: 'mezcla', pesoReal: w, estimadoDia: estimado, realDia: realDesde };
}

export type DiasMpi = { reposicion: number; colchon: number; cobertura: number };
export type PlanFila = {
  generico_id: string; nombre: string; unidad_base: string; ficha_codigo: string | null; ficha_id: string | null;
  hay: number; kardex: boolean;
  sinRegistro: boolean;          // nunca ha pasado por el kardex: no se sabe cuánto hay (no es urgencia)
  consumoDia: number;            // g/ml por día (0 si no hay datos): el real de los conteos si lo hay
  consumoTeoricoDia: number;     // lo que explican las ventas de Odoo × fichas
  fuente: 'conteos' | 'ventas' | 'estimado' | 'par';   // estimado: parte del consumo viene de cócteles nuevos
  hayKardex: number;             // último conteo + lo producido y recibido después
  descontadoVentas: number;      // vendido según Odoo desde el conteo
  descontadoEstimado: number;    // días que Odoo aún no tiene × consumo diario de los cócteles
  conteoFecha: string | null; diasDesdeConteo: number | null;
  conteoVencido: boolean;        // pasó la semana sin contarla: lo que hay es cada vez más estimado
  real: Real | null;
  merma: { faltante: number; vendido: number; diferencia: number; pct: number | null } | null;
  dias: DiasMpi; propios: boolean; vidaUtil: number | null;
  minimo: number; maximo: number;
  coberturaDias: number | null;  // para cuántos días alcanza lo que hay
  bajoMinimo: boolean; vaTarde: boolean;
  loteMinimo: number;            // lo mínimo que se prepara (g/ml): el propio o una fracción de la tanda
  loteSobraVida: boolean;        // el lote mínimo dura más que la vida útil: se perdería parte
  recortadoPorVida: boolean;     // el máximo quedó en el tope de la vida útil
  vidaNoAlcanza: boolean;        // ni el mínimo cabe en la vida útil: hay que producir más seguido
  preparar: number; tandas: number | null;
  para: string[]; subprocesoDe: string[];
};

export type Ajustes = Record<string, Partial<{ reposicion: number | null; colchon: number | null; cobertura: number | null; lote: number | null }>>;

/**
 * El plan de cada MPI. `ajustes` permite probar otros días sin guardarlos (pantalla de mínimos).
 */
export function planMpi(d: DatosPlan, ajustes: Ajustes = {}): { filas: PlanFila[]; demandas: Map<string, DemandaCoctel> } {
  const p = d.parametros;
  const porId = new Map(d.cocteles.map((c) => [c.generico_id, c]));
  const mpi = new Map(d.mpis.map((m) => [m.generico_id, m]));
  const demandas = new Map(d.cocteles.map((c) => [c.generico_id, demandaCoctel(c, porId, p)]));

  // consumo directo de los cócteles, y si viene de estimaciones o de cócteles sin datos
  const directo = new Map<string, number>();
  const estimada = new Set<string>();
  const par = new Map<string, number>();
  const para = new Map<string, string[]>();
  for (const c of d.cocteles) {
    const dm = demandas.get(c.generico_id)!;
    for (const l of c.lineas) {
      para.set(l.generico_id, [...(para.get(l.generico_id) ?? []), c.nombre]);
      if (dm.dia !== null) {
        directo.set(l.generico_id, (directo.get(l.generico_id) ?? 0) + dm.dia * Number(l.usa));
        if (dm.fuente !== 'ventas') estimada.add(l.generico_id);
      } else {
        par.set(l.generico_id, Math.max(par.get(l.generico_id) ?? 0, Number(l.usa) * p.minimo_cocteles));
      }
    }
  }

  // real de los conteos (si hubo gasto medido); sin gasto medido se usa Odoo
  const realDia = new Map<string, number>();
  for (const m of d.mpis) if (m.real && Number(m.real.dias) > 0 && Number(m.real.consumo) > 0) realDia.set(m.generico_id, Number(m.real.consumo) / Number(m.real.dias));

  // subprocesos: lo que se gasta de una MPI también gasta las MPI de su ficha (lineal, punto fijo).
  // Con conteos, la MPI usa su real (ya incluye lo que se le sacó para otras preparaciones).
  const propagar = (fijo: Map<string, number>, marcar: boolean) => {
    let consumo = new Map([...directo, ...fijo]);
    for (let vuelta = 0; vuelta < 25; vuelta++) {
      const nuevo = new Map(directo);
      for (const [id, dia] of consumo) {
        const m = mpi.get(id);
        if (!m?.neto_esperado || dia <= 0) continue;
        for (const l of m.lineas) {
          if (l.generico_id === id) continue;
          nuevo.set(l.generico_id, (nuevo.get(l.generico_id) ?? 0) + (dia / Number(m.neto_esperado)) * Number(l.base));
          if (marcar && estimada.has(id)) estimada.add(l.generico_id);
        }
      }
      for (const [k, v] of fijo) nuevo.set(k, v);
      const igual = [...nuevo].every(([k, v]) => Math.abs((consumo.get(k) ?? 0) - v) < 1e-9) && nuevo.size === consumo.size;
      consumo = nuevo;
      if (igual) break;
    }
    return consumo;
  };
  const teorico = propagar(new Map(), true);
  const consumo = propagar(realDia, false);
  const hoy = d.hoy ? Date.parse(d.hoy) : null;

  // mínimo y máximo
  const base = new Map<string, Omit<PlanFila, 'preparar' | 'tandas' | 'subprocesoDe'>>();
  for (const m of d.mpis) {
    const dia = consumo.get(m.generico_id) ?? 0;
    const parFijo = dia > 0 ? 0 : (par.get(m.generico_id) ?? 0);
    const a = ajustes[m.generico_id] ?? {};
    const elegido = (k: 'reposicion' | 'colchon' | 'cobertura', guardado: number | null, def: number) => {
      const v = k in a ? a[k] : guardado;
      return v === null || v === undefined ? def : Number(v);
    };
    const dias: DiasMpi = {
      reposicion: elegido('reposicion', m.reposicion_dias, p.reposicion_dias),
      colchon: elegido('colchon', m.colchon_dias, p.colchon_dias),
      cobertura: elegido('cobertura', m.cobertura_dias, p.cobertura_dias),
    };
    const propios = (['reposicion', 'colchon', 'cobertura', 'lote'] as const).some((k) => {
      const v = k in a ? a[k] : k === 'lote' ? m.lote_minimo : m[`${k}_dias`];
      return v !== null && v !== undefined;
    });
    const loteGuardado = 'lote' in a ? a.lote : m.lote_minimo;
    const loteMinimo = loteGuardado !== null && loteGuardado !== undefined ? Number(loteGuardado)
      : m.neto_esperado ? Number(m.neto_esperado) * p.lote_minimo_fraccion : 0;
    const conReal = realDia.has(m.generico_id);
    const esEstimada = dia > 0 && !conReal && estimada.has(m.generico_id);
    const cobertura = esEstimada ? Math.min(dias.cobertura, p.cobertura_lanzamiento_dias) : dias.cobertura;
    const vida = m.vida_util_dias !== null ? Number(m.vida_util_dias) : null;
    // lo que hay: el kardex menos lo vendido desde el conteo (Odoo) y lo estimado de los días sin cargar
    const hayKardex = Number(m.hay_kardex ?? m.hay);
    const descontadoVentas = Math.max(0, Number(m.vendido_desde ?? 0));
    const descontadoEstimado = Math.max(0, Number(m.dias_sin_ventas ?? 0)) * (directo.get(m.generico_id) ?? 0);
    const hay = Math.max(0, hayKardex - descontadoVentas - descontadoEstimado);
    const conteoFecha = m.conteo_fecha ?? null;
    const diasDesdeConteo = conteoFecha && hoy !== null ? Math.round((hoy - Date.parse(conteoFecha)) / 86400000) : null;
    const r = m.real ?? null;
    const merma = r && r.faltante !== null && r.vendido !== null
      ? { faltante: Number(r.faltante), vendido: Number(r.vendido), diferencia: Number(r.faltante) - Number(r.vendido),
          pct: Number(r.vendido) > 0 ? (Number(r.faltante) - Number(r.vendido)) / Number(r.vendido) : null }
      : null;

    let minimo = 0, maximo = 0, recortadoPorVida = false, vidaNoAlcanza = false;
    if (dia > 0) {
      minimo = dia * (dias.reposicion + dias.colchon);
      maximo = Math.max(minimo, dia * cobertura);
      if (vida !== null) {
        const tope = dia * Math.max(vida - p.margen_vida_dias, vida / 2);
        if (maximo > tope) { maximo = tope; recortadoPorVida = true; }
        if (minimo > tope) { minimo = tope; vidaNoAlcanza = true; }
      }
    } else if (parFijo > 0) {
      minimo = maximo = parFijo;
    }
    base.set(m.generico_id, {
      generico_id: m.generico_id, nombre: m.nombre, unidad_base: m.unidad_base, ficha_codigo: m.ficha_codigo, ficha_id: m.ficha_id,
      hay, kardex: m.kardex, sinRegistro: !m.kardex, consumoDia: dia, consumoTeoricoDia: teorico.get(m.generico_id) ?? 0,
      fuente: dia > 0 ? (conReal ? 'conteos' : esEstimada ? 'estimado' : 'ventas') : 'par',
      hayKardex, descontadoVentas, descontadoEstimado, conteoFecha, diasDesdeConteo,
      // con kardex y sin conteo en la última semana (o nunca contada): lo que hay es cada vez más estimado
      conteoVencido: m.kardex && m.conteo_fecha !== undefined && (diasDesdeConteo === null || diasDesdeConteo > (p.conteo_mpi_dias ?? 7)),
      real: r, merma,
      dias: { ...dias, cobertura }, propios, vidaUtil: vida, minimo, maximo,
      coberturaDias: dia > 0 ? hay / dia : null,
      bajoMinimo: maximo > 0 && hay < minimo,
      // sin registro no es urgencia: no se sabe cuánto hay
      vaTarde: !m.kardex ? false : dia > 0 ? hay / dia < dias.reposicion : parFijo > 0 && hay === 0,
      loteMinimo, loteSobraVida: dia > 0 && vida !== null && loteMinimo > dia * Math.max(vida - p.margen_vida_dias, vida / 2),
      recortadoPorVida, vidaNoAlcanza, para: para.get(m.generico_id) ?? [],
    });
  }

  // cuánto preparar: si lo que queda (tras lo que piden los subprocesos) está bajo el mínimo, hasta el máximo
  const preparar = new Map<string, number>();
  for (let vuelta = 0; vuelta < 25; vuelta++) {
    const pide = new Map<string, number>();
    for (const [id, cant] of preparar) {
      const m = mpi.get(id);
      if (!m?.neto_esperado || cant <= 0) continue;
      for (const l of m.lineas) if (l.generico_id !== id) pide.set(l.generico_id, (pide.get(l.generico_id) ?? 0) + (cant / Number(m.neto_esperado)) * Number(l.base));
    }
    let cambio = false;
    for (const [id, b] of base) {
      const tirado = pide.get(id) ?? 0;
      const queda = b.hay - tirado;
      const falta = b.maximo > 0 && queda < b.minimo ? b.maximo - queda : tirado > b.hay ? tirado - b.hay : 0;
      const prep = falta > 0 ? Math.max(falta, b.loteMinimo) : 0;   // nunca menos del lote mínimo
      if (Math.abs((preparar.get(id) ?? 0) - prep) > 1e-6) cambio = true;
      preparar.set(id, prep);
    }
    if (!cambio) break;
  }

  const filas: PlanFila[] = [];
  for (const [id, b] of base) {
    const prep = Math.ceil(preparar.get(id) ?? 0);
    if (b.maximo <= 0 && prep <= 0 && !b.para.length) continue;   // no la usa nada
    const m = mpi.get(id)!;
    filas.push({
      ...b, preparar: prep,
      tandas: prep > 0 && m.neto_esperado ? Math.ceil((prep / Number(m.neto_esperado)) * 100) / 100 : null,
      subprocesoDe: d.mpis.filter((x) => x.generico_id !== id && (preparar.get(x.generico_id) ?? 0) > 0 && x.lineas.some((l) => l.generico_id === id)).map((x) => x.nombre),
    });
  }
  // primero lo que va tarde, luego lo que hay que preparar, luego lo que no tiene registro;
  // dentro de cada grupo, lo que más se gasta
  const orden = (f: PlanFila) => (f.vaTarde ? 0 : f.sinRegistro ? (f.preparar > 0 ? 2 : 3) : f.bajoMinimo || f.preparar > 0 ? 1 : 3);
  filas.sort((a, b) => orden(a) - orden(b) || b.consumoDia - a.consumoDia || a.nombre.localeCompare(b.nombre, 'es'));
  return { filas, demandas };
}

/**
 * Cócteles que salen con lo que hay de cada MPI (indicador para el turno). Null: ninguna MPI con dato.
 * `hay`: lo que hay de cada MPI según el plan (desde el conteo); sin él, el saldo del kardex de la línea.
 */
export function disponibles(c: Coctel, hay?: Map<string, number>): { cantidad: number | null; limita: string | null; sinDato: string[] } {
  const conDato = c.lineas.filter((l) => l.kardex);
  if (!conDato.length) return { cantidad: null, limita: null, sinDato: c.lineas.map((l) => l.nombre) };
  const h = (l: LineaCoctel) => Number(hay?.get(l.generico_id) ?? l.hay);
  const peor = conDato.reduce((a, l) => (Math.floor(h(l) / l.usa) < Math.floor(h(a) / a.usa) ? l : a));
  return { cantidad: Math.floor(h(peor) / Number(peor.usa)), limita: peor.nombre, sinDato: c.lineas.filter((l) => !l.kardex).map((l) => l.nombre) };
}
