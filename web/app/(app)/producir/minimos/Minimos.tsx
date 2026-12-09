'use client';
import { useMemo, useState, useTransition } from 'react';
import { Insignia } from '@/components/Insignia';
import { planMpi, type Ajustes, type DatosPlan, type PlanFila, type Coctel, type DemandaCoctel } from '@/lib/plan-mpi';
import { fijarEstimacion, fijarReposicion } from './acciones';

const n = (x: number, dec = 0) => x.toLocaleString('es-CO', { maximumFractionDigits: dec });
const num = (s: string) => { const v = Number(s.replace(',', '.')); return s.trim() === '' || !Number.isFinite(v) ? null : v; };
const txt = (v: number | null) => (v === null ? '' : String(v));

type Campos = { reposicion: string; colchon: string; cobertura: string; lote: string };
const CLAVES = ['reposicion', 'colchon', 'cobertura', 'lote'] as const;

// Mínimo y máximo de cada MPI: el jefe de barra ajusta los días y ve el resultado al momento.
export default function Minimos({ datos, puedeEditar }: { datos: DatosPlan; puedeEditar: boolean }) {
  const [campos, setCampos] = useState<Record<string, Campos>>({});
  const ajustes: Ajustes = useMemo(() => Object.fromEntries(Object.entries(campos).map(([id, c]) =>
    [id, { reposicion: num(c.reposicion), colchon: num(c.colchon), cobertura: num(c.cobertura), lote: num(c.lote) }])), [campos]);
  const { filas, demandas } = useMemo(() => planMpi(datos, ajustes), [datos, ajustes]);
  const p = datos.parametros;
  const conConsumo = [...filas].sort((a, b) => b.consumoDia - a.consumoDia || a.nombre.localeCompare(b.nombre, 'es'));

  return (
    <>
      <p className="suave texto-nota">
        Consumo según las ventas de Odoo de los últimos {datos.ventas.ventana_dias} días con datos
        {datos.ventas.hasta ? ` (hasta el ${datos.ventas.hasta.split('-').reverse().join('/')})` : ''}.
        <b> Mínimo</b> = consumo × (reposición + colchón): al bajar de ahí, se produce. <b>Máximo</b> = consumo × cobertura, sin pasar de la vida útil.
        Vacío = lo general: reposición {n(p.reposicion_dias)} d, colchón {n(p.colchon_dias)} d, cobertura {n(p.cobertura_dias)} d,
        y un lote mínimo de {n(p.lote_minimo_fraccion * 100)} % de la tanda de la ficha.
      </p>

      <h2>MPI de los cócteles</h2>
      <ul className="lista">
        {conConsumo.map((f) => (
          <FilaMpi key={f.generico_id} f={f} def={p} puedeEditar={puedeEditar} mpi={datos.mpis.find((m) => m.generico_id === f.generico_id)!}
            campos={campos[f.generico_id]} cambiar={(c) => setCampos((x) => ({ ...x, [f.generico_id]: c }))}
            listo={() => setCampos((x) => { const y = { ...x }; delete y[f.generico_id]; return y; })} />
        ))}
      </ul>

      <h2>Cócteles nuevos o sin ventas</h2>
      <p className="suave texto-nota mt-0">
        Sin ventas no hay consumo. Diga cómo se vende: como otro cóctel parecido o cuántos por semana. La estimación se mezcla con las ventas reales
        y deja de contar a las {n(p.estimacion_semanas)} semanas. Mientras tanto, sus MPI se preparan para máximo {n(p.cobertura_lanzamiento_dias)} días.
        Si un cóctel ya se vende y sale aquí, puede faltar enlazarlo con su producto de Odoo (Consulta › Ventas).
      </p>
      <ul className="lista">
        {datos.cocteles.filter((c) => c.lineas.length && (!(Number(c.ventas_dia) > 0) || c.estimacion)).map((c) => (
          <FilaEstimacion key={c.generico_id} c={c} dm={demandas.get(c.generico_id)!} puedeEditar={puedeEditar}
            analogos={datos.cocteles.filter((a) => Number(a.ventas_dia) > 0 && a.generico_id !== c.generico_id)} semanas={p.estimacion_semanas} />
        ))}
      </ul>
    </>
  );
}

function FilaMpi({ f, mpi, campos, cambiar, listo, puedeEditar, def }: {
  f: PlanFila; mpi: DatosPlan['mpis'][number]; campos?: Campos; cambiar: (c: Campos) => void; listo: () => void; puedeEditar: boolean; def: DatosPlan['parametros'];
}) {
  const guardados: Campos = { reposicion: txt(mpi.reposicion_dias), colchon: txt(mpi.colchon_dias), cobertura: txt(mpi.cobertura_dias), lote: txt(mpi.lote_minimo) };
  const loteDef = mpi.neto_esperado ? Math.round(Number(mpi.neto_esperado) * def.lote_minimo_fraccion) : null;
  const c = campos ?? guardados;
  const cambio = !!campos && CLAVES.some((k) => num(c[k]) !== num(guardados[k]));
  const [msg, setMsg] = useState<string | null>(null);
  const [enviando, iniciar] = useTransition();
  const u = f.unidad_base;
  const campo = (k: keyof Campos, etiqueta: string, ayuda: string, unidad: string) => (
    <label className="mt-0" style={{ flex: '1 1 90px' }}>{etiqueta}
      <input inputMode="decimal" value={c[k]} placeholder={ayuda} disabled={!puedeEditar}
        onChange={(e) => cambiar({ ...c, [k]: e.target.value })} aria-label={`${etiqueta} de ${f.nombre}, en ${unidad}`} />
    </label>
  );

  return (
    <li className="linea" style={{ display: 'block' }}>
      <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', alignItems: 'baseline' }}>
        <strong>{f.nombre}</strong>
        {f.fuente === 'estimado' && <Insignia tono="aviso">Estimado</Insignia>}
        {f.fuente === 'par' && <Insignia tono="aviso">Sin ventas: par fijo</Insignia>}
        {f.propios && <span className="etiqueta">valores propios</span>}
        {f.sinRegistro && <span className="etiqueta">sin registro</span>}
        <span className="suave texto-mini">
          {f.consumoDia > 0 ? `${n(f.consumoDia)} ${u}/día` : 'sin consumo'}
          {f.vidaUtil !== null ? ` · dura ${f.vidaUtil} d` : ' · sin vida útil'}
          {f.ficha_codigo ? ` · ficha ${f.ficha_codigo}` : ''}
        </span>
      </div>
      <div className="fila" style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', marginTop: '.4rem' }}>
        {f.fuente !== 'par' && <>
          {campo('reposicion', 'Reposición', `${def.reposicion_dias} d`, 'días')}
          {campo('colchon', 'Colchón', `${def.colchon_dias} d`, 'días')}
          {campo('cobertura', 'Cobertura', `${def.cobertura_dias} d`, 'días')}
        </>}
        {campo('lote', 'Lote mín.', loteDef !== null ? `${n(loteDef)} ${u}` : 'sin tanda', u)}
      </div>
      <p className="texto-nota mb-0" style={{ marginTop: '.4rem' }}>
        Mínimo <b>{n(f.minimo)} {u}</b> · máximo <b>{n(f.maximo)} {u}</b> · {f.sinRegistro ? 'sin registro en la app' : <>hay {n(f.hay)} {u}</>}
        {f.coberturaDias !== null && !f.sinRegistro && <> (alcanza para {n(f.coberturaDias, 1)} d)</>}
        {f.vaTarde ? <> <Insignia tono="error">Va tarde</Insignia></> : f.bajoMinimo ? <> <Insignia tono="aviso">Bajo el mínimo</Insignia></> : null}
      </p>
      {f.vidaNoAlcanza && <p className="texto-mini mb-0" style={{ color: 'var(--error)' }}>La vida útil ({f.vidaUtil} d) no alcanza ni para el mínimo: hay que producir más seguido o revisar la vida útil.</p>}
      {!f.vidaNoAlcanza && f.recortadoPorVida && <p className="texto-mini suave mb-0">El máximo quedó en el tope de la vida útil.</p>}
      {f.loteSobraVida && <p className="texto-mini mb-0" style={{ color: 'var(--aviso)' }}>El lote mínimo ({n(f.loteMinimo)} {u}) son {n(f.loteMinimo / f.consumoDia)} días de consumo y dura {f.vidaUtil} d: se perdería parte. Baje el lote mínimo.</p>}
      {f.fuente === 'par' && <p className="texto-mini suave mb-0">Solo la usan cócteles sin ventas ni estimación: se tiene lo de 10 cócteles. Estímelos abajo.</p>}
      {puedeEditar && cambio && (
        <div className="acciones mt-2">
          <button type="button" className="secundario chico" aria-busy={enviando} disabled={enviando} onClick={() => iniciar(async () => {
            const r = await fijarReposicion(f.generico_id, num(c.reposicion), num(c.colchon), num(c.cobertura), num(c.lote));
            setMsg(r.ok ? 'Guardado.' : r.error ?? 'No se pudo guardar.');
            if (r.ok) listo();
          })}>{enviando ? 'Guardando…' : 'Guardar'}</button>
          <button type="button" className="secundario chico" onClick={listo}>Deshacer</button>
        </div>
      )}
      {msg && <span role="status" className="texto-mini">{msg}</span>}
    </li>
  );
}

function FilaEstimacion({ c, dm, analogos, puedeEditar, semanas }: { c: Coctel; dm: DemandaCoctel; analogos: Coctel[]; puedeEditar: boolean; semanas: number }) {
  const e = c.estimacion;
  const [modo, setModo] = useState<'analogo' | 'semana'>(e?.ventas_semana ? 'semana' : 'analogo');
  const [analogo, setAnalogo] = useState(e?.analogo_id ?? '');
  const [semana, setSemana] = useState(e?.ventas_semana ? String(e.ventas_semana) : '');
  const [desde, setDesde] = useState(e?.desde ?? '');
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [enviando, iniciar] = useTransition();
  const guardar = (quitar = false) => iniciar(async () => {
    const r = quitar ? await fijarEstimacion(c.generico_id, null, null, null)
      : await fijarEstimacion(c.generico_id, modo === 'analogo' ? analogo || null : null, modo === 'semana' ? num(semana) : null, desde || null);
    setMsg(r.ok ? { ok: true, t: quitar ? 'Estimación quitada.' : 'Guardado.' } : { ok: false, t: r.error ?? 'No se pudo guardar.' });
  });
  const estado = dm.fuente === 'sin_datos' ? 'Sin ventas ni estimación'
    : dm.fuente === 'estimado' ? `Estimado: ${n(dm.dia ?? 0, 1)} por día`
    : dm.fuente === 'mezcla' ? `${n(dm.pesoReal * 100)} % real (${n(dm.realDia ?? 0, 1)}/día) · ${n(dm.dia ?? 0, 1)} por día`
    : `Ya manda lo real: ${n(dm.dia ?? 0, 1)} por día`;

  return (
    <li className="linea" style={{ display: 'block' }}>
      <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', alignItems: 'baseline' }}>
        <strong>{c.nombre}</strong>
        <span className="suave texto-mini">{estado}{e ? ` · en carta desde ${e.desde.split('-').reverse().join('/')} · ${n(e.dias_datos)} de ${semanas * 7} días de ventas` : ''}</span>
      </div>
      <p className="suave texto-mini mt-0 mb-0">Lleva {c.lineas.map((l) => l.nombre).join(', ')}</p>
      {puedeEditar && (
        <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', alignItems: 'end', marginTop: '.4rem' }}>
          <label className="mt-0" style={{ flex: '0 1 auto' }}>Estimar
            <select value={modo} onChange={(ev) => setModo(ev.target.value as 'analogo' | 'semana')}>
              <option value="analogo">como otro cóctel</option>
              <option value="semana">por semana</option>
            </select>
          </label>
          {modo === 'analogo' ? (
            <label className="mt-0" style={{ flex: '1 1 200px' }}>Se vende como
              <select value={analogo} onChange={(ev) => setAnalogo(ev.target.value)}>
                <option value="">Elija un cóctel…</option>
                {analogos.map((a) => <option key={a.generico_id} value={a.generico_id}>{a.nombre} ({n(Number(a.ventas_dia), 1)}/día)</option>)}
              </select>
            </label>
          ) : (
            <label className="mt-0" style={{ flex: '0 1 140px' }}>Por semana
              <input inputMode="decimal" value={semana} onChange={(ev) => setSemana(ev.target.value)} placeholder="ej. 20" />
            </label>
          )}
          <label className="mt-0" style={{ flex: '0 1 170px' }}>En carta desde
            <input type="date" value={desde} onChange={(ev) => setDesde(ev.target.value)} />
          </label>
          <button type="button" className="secundario chico" aria-busy={enviando}
            disabled={enviando || (modo === 'analogo' ? !analogo : num(semana) === null)} onClick={() => guardar()}>
            {enviando ? 'Guardando…' : 'Guardar'}
          </button>
          {e && <button type="button" className="secundario chico peligro" disabled={enviando} onClick={() => guardar(true)}>Quitar</button>}
        </div>
      )}
      {msg && <span role="status" className="texto-mini" style={{ color: msg.ok ? 'var(--ok)' : 'var(--error)' }}>{msg.t}</span>}
    </li>
  );
}
