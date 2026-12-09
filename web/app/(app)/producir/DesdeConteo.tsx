import { Insignia } from '@/components/Insignia';
import type { PlanFila } from '@/lib/plan-mpi';

const n = (x: number, dec = 0) => x.toLocaleString('es-CO', { maximumFractionDigits: dec });
const fecha = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });

// De dónde sale lo que hay de una MPI: último conteo + producido (kardex) − vendido según Odoo − días sin cargar.
export function OrigenHay({ f }: { f: PlanFila }) {
  if (f.sinRegistro) return null;
  const u = f.unidad_base;
  return (
    <span className="suave texto-mini">
      {f.conteoFecha ? <>Contada el {fecha(f.conteoFecha)}</> : <>Nunca contada</>}
      {' '}· conteo y producción: {n(f.hayKardex)} {u}
      {f.descontadoVentas > 0 && <> − vendido según Odoo {n(f.descontadoVentas)}</>}
      {f.descontadoEstimado > 0 && <> − estimado de días sin cargar {n(f.descontadoEstimado)}</>}
    </span>
  );
}

// Avisos de conteo y de consumo: sin contar esta semana, consumo de los conteos y merma frente a Odoo.
export function InsigniasConteo({ f }: { f: PlanFila }) {
  return (
    <>
      {f.conteoVencido && <> <Insignia tono="aviso">{f.conteoFecha ? 'Sin contar esta semana' : 'Sin contar'}</Insignia></>}
      {f.merma && f.merma.pct !== null && f.merma.pct > 0.05 && <> <Insignia tono="aviso">Merma {n(f.merma.pct * 100)} %</Insignia></>}
    </>
  );
}

// Una línea con el consumo real frente al teórico, para la pantalla de mínimos.
export function ConsumoReal({ f }: { f: PlanFila }) {
  if (!f.real) return null;
  const u = f.unidad_base;
  return (
    <p className="texto-nota mb-0" style={{ marginTop: '.4rem' }}>
      Entre conteos ({fecha(f.real.desde)} al {fecha(f.real.hasta)}) se gastaron <b>{n(f.real.consumo)} {u}</b>
      {f.fuente === 'conteos' && <> ({n(f.consumoDia)} {u} al día; es lo que usa el mínimo)</>}.
      {f.merma && <> Las ventas de Odoo explican {n(f.merma.vendido)} {u} de los {n(f.merma.faltante)} que faltaron en el conteo
        {f.merma.diferencia > 0
          ? <>: <b>{n(f.merma.diferencia)} {u} sin explicar</b>{f.merma.pct !== null && <> ({n(f.merma.pct * 100)} %)</>} — merma, porciones grandes o ventas sin enlazar.</>
          : <>; no hay merma.</>}</>}
    </p>
  );
}
