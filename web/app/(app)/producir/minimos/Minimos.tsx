'use client';
import { useMemo, useState, useTransition } from 'react';
import { Insignia } from '@/components/Insignia';
import { ConsumoReal, InsigniasConteo, OrigenHay } from '../DesdeConteo';
import { planMpi, type Ajustes, type DatosPlan, type PlanFila, type Coctel, type DemandaCoctel } from '@/lib/plan-mpi';
import { fijarEstimacion, fijarReposicion } from './acciones';

const n = (x: number, dec = 0) => x.toLocaleString('es-CO', { maximumFractionDigits: dec });
const num = (s: string) => { const v = Number(s.replace(',', '.')); return s.trim() === '' || !Number.isFinite(v) ? null : v; };
const invalido = (s: string) => s.trim() !== '' && num(s) === null;
const txt = (v: number | null) => (v === null ? '' : String(v));
const dias = (x: number) => `${n(x, 1)} ${x === 1 ? 'día' : 'días'}`;

type Campos = { reposicion: string; colchon: string; cobertura: string; lote: string };
const CLAVES = ['reposicion', 'colchon', 'cobertura', 'lote'] as const;

// Mínimo y máximo de cada MPI. Lo usa el jefe de barra: cada MPI dice en palabras qué hacer y por qué,
// y las casillas solo se cambian cuando esa MPI es distinta de lo general.
export default function Minimos({ datos, puedeEditar }: { datos: DatosPlan; puedeEditar: boolean }) {
  const [campos, setCampos] = useState<Record<string, Campos>>({});
  const ajustes: Ajustes = useMemo(() => Object.fromEntries(Object.entries(campos).map(([id, c]) =>
    [id, { reposicion: num(c.reposicion), colchon: num(c.colchon), cobertura: num(c.cobertura), lote: num(c.lote) }])), [campos]);
  const { filas, demandas } = useMemo(() => planMpi(datos, ajustes), [datos, ajustes]);
  const p = datos.parametros;
  const conConsumo = [...filas].sort((a, b) => b.consumoDia - a.consumoDia || a.nombre.localeCompare(b.nombre, 'es'));
  const nuevos = datos.cocteles.filter((c) => c.lineas.length && (!(Number(c.ventas_dia) > 0) || c.estimacion));

  return (
    <>
      <section className="tarjeta" aria-labelledby="que-hacer">
        <h2 id="que-hacer" className="mt-0">Qué hacer en esta pantalla</h2>
        <p className="mt-0">Aquí se decide <b>cuánto debe haber de cada MPI</b>. Con esto, la pantalla <b>Producir</b> le dice qué preparar y cuánto.</p>
        <ol className="mb-0">
          <li>Lea la frase de cada MPI: dice <b>cuándo prepararla y hasta cuánto</b>.</li>
          <li>Si una MPI tiene un aviso <span style={{ color: 'var(--error)' }}>rojo</span> o <span style={{ color: 'var(--aviso)' }}>naranja</span>, haga lo que dice el aviso.</li>
          <li>Cambie un número <b>solo si sabe que esa MPI es distinta</b>: tarda más en hacerse, se vende más los fines de semana o se prepara en tandas más pequeñas.
            Si no está seguro, <b>déjelo vacío</b>: la app usa el valor general (el número gris).</li>
          <li>Toque <b>Guardar</b> en esa MPI.</li>
        </ol>
        <details className="mt-2">
          <summary>Qué significa cada casilla</summary>
          <dl className="texto-nota">
            <dt><b>Reposición</b> (días)</dt>
            <dd>Cuántos días pasan desde que nota que falta hasta que la MPI está lista para usar, contando reposo o maceración.
              Ej.: el sirope simple se hace el mismo día (1); algo que macera dos días, 3.</dd>
            <dt><b>Colchón</b> (días)</dt>
            <dd>Días de más por si se vende más de lo normal (fin de semana, evento). Más colchón = se prepara antes.</dd>
            <dt><b>Cobertura</b> (días)</dt>
            <dd>Para cuántos días quiere dejar cuando prepara. Más cobertura = tandas más grandes y menos seguido. Nunca pasa de lo que dura la MPI.</dd>
            <dt><b>Lote mín.</b> (g o ml)</dt>
            <dd>Lo menos que vale la pena preparar de una vez. Por defecto, {n(p.lote_minimo_fraccion * 100)} % de la tanda de la ficha.</dd>
          </dl>
        </details>
        <details>
          <summary>Cómo calcula la app</summary>
          <p className="texto-nota mb-0">
            Lo que se gasta al día sale de las ventas de Odoo de los últimos {datos.ventas.ventana_dias} días con datos
            {datos.ventas.hasta ? ` (hasta el ${datos.ventas.hasta.split('-').reverse().join('/')})` : ''} y de las fichas de los cócteles,
            incluido lo que va dentro de otras MPI. <b>Mínimo</b> = gasto diario × (reposición + colchón): al bajar de ahí, se prepara.
            <b> Máximo</b> = gasto diario × cobertura, sin pasar de lo que se gasta antes de que se dañe.
            Valores generales: reposición {n(p.reposicion_dias)} d, colchón {n(p.colchon_dias)} d, cobertura {n(p.cobertura_dias)} d.
          </p>
        </details>
      </section>

      <h2>MPI de los cócteles</h2>
      <ul className="lista">
        {conConsumo.map((f) => (
          <FilaMpi key={f.generico_id} f={f} def={p} puedeEditar={puedeEditar} mpi={datos.mpis.find((m) => m.generico_id === f.generico_id)!}
            campos={campos[f.generico_id]} cambiar={(c) => setCampos((x) => ({ ...x, [f.generico_id]: c }))}
            listo={() => setCampos((x) => { const y = { ...x }; delete y[f.generico_id]; return y; })} />
        ))}
      </ul>

      <h2>Cócteles nuevos o sin ventas</h2>
      <div className="tarjeta mb-3">
        <p className="mt-0"><b>Por qué:</b> estos cócteles no tienen ventas, así que la app no sabe cuánto se gasta de sus MPI.</p>
        <p className="mb-0"><b>Qué hacer:</b> si el cóctel acaba de entrar a la carta, elija en «Se vende como» el cóctel que crea que se venderá parecido
          (o escriba cuántos espera vender por semana), ponga la fecha en que entró y toque Guardar.
          Con las semanas, la app va usando las ventas reales y a las {n(p.estimacion_semanas)} semanas deja de usar su estimación.
          Si el cóctel <b>ya se vende</b> y aparece aquí, avísele a administración: falta enlazarlo con Odoo.</p>
      </div>
      {nuevos.length ? (
        <ul className="lista">
          {nuevos.map((c) => (
            <FilaEstimacion key={c.generico_id} c={c} dm={demandas.get(c.generico_id)!} puedeEditar={puedeEditar}
              analogos={datos.cocteles.filter((a) => Number(a.ventas_dia) > 0 && a.generico_id !== c.generico_id)} semanas={p.estimacion_semanas} />
          ))}
        </ul>
      ) : <p className="exito">Todos los cócteles tienen ventas. ✔</p>}
    </>
  );
}

function FilaMpi({ f, mpi, campos, cambiar, listo, puedeEditar, def }: {
  f: PlanFila; mpi: DatosPlan['mpis'][number]; campos?: Campos; cambiar: (c: Campos) => void; listo: () => void; puedeEditar: boolean; def: DatosPlan['parametros'];
}) {
  const guardados: Campos = { reposicion: txt(mpi.reposicion_dias), colchon: txt(mpi.colchon_dias), cobertura: txt(mpi.cobertura_dias), lote: txt(mpi.lote_minimo) };
  const loteDef = mpi.neto_esperado ? Math.round(Number(mpi.neto_esperado) * def.lote_minimo_fraccion) : null;
  const c = campos ?? guardados;
  const cambio = !!campos && CLAVES.some((k) => num(c[k]) !== num(guardados[k]) || c[k] !== guardados[k]);
  const malos = CLAVES.filter((k) => invalido(c[k]));
  const [msg, setMsg] = useState<string | null>(null);
  const [enviando, iniciar] = useTransition();
  const u = f.unidad_base;
  // lote que sí se alcanza a gastar antes de que se dañe (en decenas, hacia abajo)
  const vidaUtil = f.vidaUtil !== null ? Math.max(f.vidaUtil - def.margen_vida_dias, f.vidaUtil / 2) : null;
  const loteSugerido = vidaUtil !== null && f.consumoDia > 0 ? Math.max(10, Math.floor((f.consumoDia * vidaUtil) / 10) * 10) : null;

  const campo = (k: keyof Campos, etiqueta: string, general: string, pista: string, unidad: string) => (
    <label className="mt-0" style={{ flex: '1 1 140px' }}>{etiqueta}
      <input inputMode="decimal" value={c[k]} placeholder={general} disabled={!puedeEditar} aria-invalid={invalido(c[k]) || undefined}
        style={invalido(c[k]) ? { borderColor: 'var(--error)' } : undefined}
        onChange={(e) => cambiar({ ...c, [k]: e.target.value })} aria-label={`${etiqueta} de ${f.nombre}, en ${unidad}`} />
      <span className="suave texto-mini" style={{ fontWeight: 'normal' }}>{pista}</span>
    </label>
  );

  const queHacer = f.sinRegistro ? 'Cuéntela en el próximo conteo: la app no sabe cuánto hay.'
    : f.vaTarde ? 'Prepárela hoy: lo que hay no alcanza ni para el tiempo que tarda en hacerse.'
    : f.bajoMinimo ? 'Prepárela pronto: ya bajó del mínimo.'
    : 'Nada por ahora: hay suficiente.';

  return (
    <li className="linea" style={{ display: 'block' }}>
      <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', alignItems: 'baseline' }}>
        <strong>{f.nombre}</strong>
        {f.vaTarde ? <Insignia tono="error">Va tarde</Insignia> : f.bajoMinimo && !f.sinRegistro ? <Insignia tono="aviso">Bajo el mínimo</Insignia> : null}
        {f.fuente === 'estimado' && <Insignia tono="aviso">Estimado</Insignia>}
        {f.fuente === 'conteos' && <span className="etiqueta">consumo de los conteos</span>}
        <InsigniasConteo f={f} />
        {f.propios && <span className="etiqueta">con valores propios</span>}
        <span className="suave texto-mini">
          {f.consumoDia > 0 ? `se gastan ${n(f.consumoDia)} ${u} al día` : 'sin ventas'}
          {f.vidaUtil !== null ? ` · dura ${dias(f.vidaUtil)}` : ' · sin vida útil en la ficha'}
          {f.ficha_codigo ? ` · ficha ${f.ficha_codigo}` : ''}
        </span>
      </div>

      <p className="mb-0" style={{ marginTop: '.4rem' }}>
        {f.fuente === 'par'
          ? <>Solo la usan cócteles sin ventas: se mantiene lo de {def.minimo_cocteles} cócteles (<b>{n(f.minimo)} {u}</b>). Para afinarlo, estime esos cócteles abajo.</>
          : <>Cuando queden menos de <b>{n(f.minimo)} {u}</b>, prepare hasta tener <b>{n(f.maximo)} {u}</b>.</>}
        {' '}{f.sinRegistro ? <>Hoy: <b>sin registro en la app</b>.</> : <>Hoy hay <b>{n(f.hay)} {u}</b>{f.coberturaDias !== null && <>, alcanza para {dias(f.coberturaDias)}</>}.</>}
        {!f.sinRegistro && <><br /><OrigenHay f={f} /></>}
      </p>
      <ConsumoReal f={f} />
      <p className="mb-0 texto-nota"><b>Qué hacer:</b> {queHacer}</p>

      {f.vidaNoAlcanza && (
        <p className="texto-nota mb-0" style={{ color: 'var(--error)', marginTop: '.4rem' }}>
          <b>Revise:</b> la ficha dice que dura {dias(f.vidaUtil!)}, pero entre hacerla y el colchón se necesitan {dias(f.dias.reposicion + f.dias.colchon)}.
          <br /><b>Qué hacer:</b> confirme cuánto dura de verdad y corríjalo en la ficha. Si de verdad dura eso, prepárela más seguido (baje Colchón a 1).
        </p>
      )}
      {f.loteSobraVida && (
        <p className="texto-nota mb-0" style={{ color: 'var(--aviso)', marginTop: '.4rem' }}>
          <b>Revise:</b> el lote mínimo de {n(f.loteMinimo)} {u} alcanza para {dias(f.loteMinimo / f.consumoDia)}, pero dura {dias(f.vidaUtil!)}: se botaría parte.
          {loteSugerido !== null && <>
            <br /><b>Qué hacer:</b> ponga {n(loteSugerido)} {u} en «Lote mín.» (lo que se gasta antes de que se dañe)
            {puedeEditar && <> <button type="button" className="secundario mini" onClick={() => cambiar({ ...c, lote: String(loteSugerido) })}>Usar {n(loteSugerido)} {u}</button></>}
          </>}
        </p>
      )}

      <details className="mt-2" open={!!campos || f.propios || undefined}>
        <summary className="texto-nota">Cambiar los valores de {f.nombre}</summary>
        <div className="fila" style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', marginTop: '.4rem' }}>
          {f.fuente !== 'par' && <>
            {campo('reposicion', 'Reposición', `${def.reposicion_dias} d`, 'días que tarda en estar lista', 'días')}
            {campo('colchon', 'Colchón', `${def.colchon_dias} d`, 'días de más por si se vende más', 'días')}
            {campo('cobertura', 'Cobertura', `${def.cobertura_dias} d`, 'para cuántos días preparar', 'días')}
          </>}
          {campo('lote', 'Lote mín.', loteDef !== null ? `${n(loteDef)} ${u}` : 'sin tanda', `lo menos que vale la pena hacer (${u})`, u)}
        </div>
        {malos.length > 0 && <p className="texto-mini mb-0" role="alert" style={{ color: 'var(--error)' }}>Escriba solo números, por ejemplo 2 o 1,5. Para usar el valor general, deje la casilla vacía.</p>}
        {puedeEditar && cambio && (
          <div className="acciones mt-2">
            <button type="button" className="secundario chico" aria-busy={enviando} disabled={enviando || malos.length > 0} onClick={() => iniciar(async () => {
              const r = await fijarReposicion(f.generico_id, num(c.reposicion), num(c.colchon), num(c.cobertura), num(c.lote));
              setMsg(r.ok ? 'Guardado.' : r.error ?? 'No se pudo guardar.');
              if (r.ok) listo();
            })}>{enviando ? 'Guardando…' : 'Guardar'}</button>
            <button type="button" className="secundario chico" onClick={listo}>Deshacer</button>
          </div>
        )}
        {msg && <span role="status" className="texto-mini">{msg}</span>}
      </details>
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
  const estado = dm.fuente === 'sin_datos' ? 'Falta estimarlo: sus MPI se preparan solo para 10 cócteles.'
    : dm.fuente === 'estimado' ? `Estimado en ${n(dm.dia ?? 0, 1)} por día (todavía sin ventas reales).`
    : dm.fuente === 'mezcla' ? `${n(dm.dia ?? 0, 1)} por día: ${n(dm.pesoReal * 100)} % sale ya de las ventas reales (${n(dm.realDia ?? 0, 1)}/día).`
    : `Ya se usan solo sus ventas reales: ${n(dm.dia ?? 0, 1)} por día. Puede quitar la estimación.`;

  return (
    <li className="linea" style={{ display: 'block' }}>
      <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', alignItems: 'baseline' }}>
        <strong>{c.nombre}</strong>
        {dm.fuente === 'sin_datos' && <Insignia tono="aviso">Falta estimar</Insignia>}
        <span className="suave texto-mini">lleva {c.lineas.map((l) => l.nombre).join(', ')}</span>
      </div>
      <p className="texto-nota mb-0" style={{ marginTop: '.3rem' }}>{estado}
        {e && <span className="suave"> En carta desde el {e.desde.split('-').reverse().join('/')} · {n(e.dias_datos)} de {semanas * 7} días de ventas.</span>}</p>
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
            <label className="mt-0" style={{ flex: '0 1 140px' }}>Cuántos por semana
              <input inputMode="decimal" value={semana} onChange={(ev) => setSemana(ev.target.value)} placeholder="ej. 20"
                aria-invalid={invalido(semana) || undefined} style={invalido(semana) ? { borderColor: 'var(--error)' } : undefined} />
            </label>
          )}
          <label className="mt-0" style={{ flex: '0 1 170px' }}>Entró a la carta el
            <input type="date" value={desde} onChange={(ev) => setDesde(ev.target.value)} />
          </label>
          <button type="button" className="secundario chico" aria-busy={enviando}
            disabled={enviando || (modo === 'analogo' ? !analogo : num(semana) === null)} onClick={() => guardar()}>
            {enviando ? 'Guardando…' : 'Guardar'}
          </button>
          {e && <button type="button" className="secundario chico peligro" disabled={enviando} onClick={() => guardar(true)}>Quitar</button>}
        </div>
      )}
      {modo === 'semana' && invalido(semana) && <p className="texto-mini mb-0" role="alert" style={{ color: 'var(--error)' }}>Escriba solo números, por ejemplo 20.</p>}
      {msg && <span role="status" className="texto-mini" style={{ color: msg.ok ? 'var(--ok)' : 'var(--error)' }}>{msg.t}</span>}
    </li>
  );
}
