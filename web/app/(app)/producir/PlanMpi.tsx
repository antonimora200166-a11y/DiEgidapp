import Link from 'next/link';
import { Insignia } from '@/components/Insignia';
import { disponibles, planMpi, type DatosPlan, type PlanFila } from '@/lib/plan-mpi';
import { InsigniasConteo, OrigenHay } from './DesdeConteo';

const n = (x: number, dec = 0) => x.toLocaleString('es-CO', { maximumFractionDigits: dec });
const lista = (xs: string[], max = 4) => xs.slice(0, max).join(', ') + (xs.length > max ? ` y ${xs.length - max} más` : '');

// Producir · qué MPI preparar y cuánto, según su mínimo y máximo (consumo de las ventas, días de
// reposición, colchón, cobertura, vida útil y lote mínimo). Debajo, cuántos cócteles salen hoy.
export default function PlanMpi({ datos, area }: { datos: DatosPlan; area: string }) {
  if (!datos.cocteles.some((c) => c.lineas.length)) return null;
  const { filas } = planMpi(datos);
  const aPreparar = filas.filter((f) => f.preparar > 0 && !f.sinRegistro);
  const sinRegistro = filas.filter((f) => f.preparar > 0 && f.sinRegistro);
  const tarde = aPreparar.filter((f) => f.vaTarde).length;
  const sinContar = filas.filter((f) => f.conteoVencido).length;
  const hay = new Map(filas.map((f) => [f.generico_id, f.hay]));
  const cocteles = datos.cocteles.filter((c) => c.lineas.length).map((c) => ({ c, d: disponibles(c, hay) }))
    .sort((a, b) => (a.d.cantidad ?? -1) - (b.d.cantidad ?? -1) || a.c.nombre.localeCompare(b.c.nombre, 'es'));

  return (
    <section id="plan" className="tarjeta mb-3" aria-labelledby="plan-tit">
      <h2 id="plan-tit" className="mt-0">Qué preparar</h2>
      {aPreparar.length ? (
        <>
          <p className="suave texto-nota mt-0">
            {aPreparar.length} {aPreparar.length === 1 ? 'MPI está' : 'MPI están'} bajo su mínimo{tarde ? `; ${tarde} ya ${tarde === 1 ? 'va' : 'van'} tarde` : ''}.
            Prepare hasta el máximo, de arriba hacia abajo:
          </p>
          <ul className="lista">{aPreparar.map((f) => <Fila key={f.generico_id} f={f} area={area} />)}</ul>
        </>
      ) : <p className="exito mt-0">Las MPI registradas están sobre su mínimo. ✔</p>}
      <p className="suave texto-mini">
        Lo que hay sale del último conteo, más lo producido después, menos lo vendido según Odoo desde ese día.
        {sinContar > 0 && <> {sinContar} {sinContar === 1 ? 'MPI no se ha contado' : 'MPI no se han contado'} esta semana: cuéntelas para que el cálculo no dependa de estimaciones.</>}
      </p>

      {sinRegistro.length > 0 && (
        <>
          <h3 className="mt-2">Sin registro en la app ({sinRegistro.length})</h3>
          <p className="suave texto-nota mt-0">La app no sabe cuánto hay de estas MPI: nunca se han contado ni producido aquí.
            Cuéntelas en el próximo conteo o registre el lote al producirlas. Si no hay, esto es lo que se prepararía:</p>
          <ul className="lista">{sinRegistro.map((f) => <Fila key={f.generico_id} f={f} area={area} />)}</ul>
        </>
      )}
      <p className="texto-nota mb-0"><Link href={`/producir/minimos?area=${area}`}>Mínimos, máximos, lote mínimo y cócteles nuevos →</Link></p>

      <details className="mt-2">
        <summary>Cócteles que salen con lo que hay ({cocteles.length})</summary>
        <ul className="lista">
          {cocteles.map(({ c, d }) => (
            <li key={c.generico_id} className="linea">
              <span className="min-0">
                {c.nombre}<br />
                <span className="suave texto-mini">
                  {d.limita ? `limita ${d.limita}` : ''}
                  {d.sinDato.length > 0 && <>{d.limita ? ' · ' : ''}sin registro: {d.sinDato.join(', ')}</>}
                </span>
              </span>
              <span className="der">{d.cantidad === null ? <span className="suave">sin dato</span> : <b>{n(d.cantidad)}</b>}</span>
            </li>
          ))}
        </ul>
        <p className="suave texto-mini mb-0">Solo las MPI de la ficha; los licores e insumos comprados van por el pedido sugerido.</p>
      </details>
    </section>
  );
}

function Fila({ f, area }: { f: PlanFila; area: string }) {
  const esLote = f.loteMinimo > 0 && f.preparar === Math.ceil(f.loteMinimo);
  return (
    <li className="linea" style={{ alignItems: 'center', gap: '.8rem', flexWrap: 'wrap' }}>
      <span className="min-0" style={{ flex: '1 1 240px' }}>
        <strong>{f.nombre}</strong>
        {f.vaTarde && <> <Insignia tono="error">Va tarde</Insignia></>}
        {f.fuente === 'estimado' && <> <Insignia tono="aviso">Estimado</Insignia></>}
        {f.fuente === 'par' && <> <Insignia tono="aviso">Sin ventas</Insignia></>}
        <InsigniasConteo f={f} /><br />
        <span className="texto-nota">Prepare <b>{n(f.preparar)} {f.unidad_base}</b>
          {f.tandas !== null && <> · {n(f.tandas, 2)} {f.tandas === 1 ? 'tanda' : 'tandas'} de la ficha {f.ficha_codigo}</>}
          {esLote && <> · lote mínimo</>}</span><br />
        <span className="suave texto-mini">
          {f.sinRegistro ? 'Sin registro' : <>Hay {n(f.hay)} {f.unidad_base}{f.coberturaDias !== null && <> · alcanza para {n(f.coberturaDias, 1)} d</>}</>}
          {' '}· mínimo {n(f.minimo)} · máximo {n(f.maximo)}
          {f.para.length > 0 && <> · para {lista(f.para)}</>}
          {f.subprocesoDe.length > 0 && <> · lo lleva {lista(f.subprocesoDe)}</>}
        </span>
        {!f.sinRegistro && <><br /><OrigenHay f={f} /></>}
        {f.vidaNoAlcanza && <><br /><span className="texto-mini" style={{ color: 'var(--error)' }}>Dura {f.vidaUtil} d: no alcanza para el mínimo, produzca más seguido.</span></>}
        {f.loteSobraVida && <><br /><span className="texto-mini" style={{ color: 'var(--aviso)' }}>
          El lote mínimo dura más que su vida útil ({f.vidaUtil} d): se perdería parte. Ajústelo en Mínimos.</span></>}
      </span>
      {f.ficha_id
        ? <Link className="boton secundario mini" href={`/producir?area=${area}&generico=${f.generico_id}`}>Producir</Link>
        : <span className="suave texto-mini">Sin ficha vigente</span>}
    </li>
  );
}
