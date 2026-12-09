import Link from 'next/link';
import { redirect } from 'next/navigation';
import { perfilActual } from '@/lib/sesion';
import { supabaseServidor } from '@/lib/supabase/server';
import { areasDe, editaArea, puedeOperar, type Area } from '@/lib/roles';
import PestanasProduccion from '@/components/PestanasProduccion';
import type { DatosPlan } from '@/lib/plan-mpi';
import Minimos from './Minimos';

export const metadata = { title: 'Mínimos de MPI' };

export default async function PaginaMinimos({ searchParams }: { searchParams: Promise<{ area?: string }> }) {
  const perfil = await perfilActual();
  const areas = areasDe(perfil).filter((a) => puedeOperar(perfil, a));
  if (!areas.length) redirect('/');
  const sp = await searchParams;
  const area: Area = sp.area && areas.includes(sp.area as Area) ? (sp.area as Area) : areas.includes('BAR') ? 'BAR' : areas[0];

  const supabase = await supabaseServidor();
  const { data, error } = await supabase.rpc('plan_mpi', { p_area: area });
  if (error) throw new Error(error.message);
  const datos = data as DatosPlan;

  return (
    <>
      <PestanasProduccion activa="producir" area={area} />
      <h1 className="pagina-ancha">Mínimos y máximos de las MPI</h1>
      <p className="mt-0"><Link href={`/producir?area=${area}#plan`}>← Volver a Producir</Link></p>
      {areas.length > 1 && (
        <nav className="segmentos mb-3">
          {areas.map((a) => (
            <Link key={a} href={`/producir/minimos?area=${a}`} aria-current={a === area ? 'true' : undefined}><span>{a === 'BAR' ? 'Bar' : 'Cocina'}</span></Link>
          ))}
        </nav>
      )}
      {!editaArea(perfil, area) && <p className="info">Puede consultar. Los días y las estimaciones los cambia el jefe del área o administración.</p>}
      {datos.cocteles.some((c) => c.lineas.length)
        ? <Minimos key={area} datos={datos} puedeEditar={editaArea(perfil, area)} />
        : <p className="suave">No hay cócteles con MPI en sus fichas en esta área.</p>}
    </>
  );
}
