import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { perfilActual } from '@/lib/sesion';
import { supabaseServidor } from '@/lib/supabase/server';
import { areasDe, puedeOperar, type Area } from '@/lib/roles';
import HojaConteo, { type Devuelto, type ProductoHoja, type SesionMia } from './HojaConteo';
import ZonaOcupada from './ZonaOcupada';

export const metadata = { title: 'Conteo' };

type Estado = {
  sesion?: { id: string; mia: boolean; responsable: string; iniciado_en: string; actualizado_en: string; borrador: unknown };
  pendiente?: { codigo: string; responsable: string; enviado_en: string };
  devuelto?: { id: string; codigo: string; motivo: string | null; borrador: unknown };
};
const hora = (iso: string) => new Date(iso).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Bogota' });

export default async function ConteoZona({ params }: { params: Promise<{ ubicacion: string }> }) {
  const { ubicacion } = await params;
  const perfil = await perfilActual();
  const supabase = await supabaseServidor();
  const { data: zona } = await supabase.from('ubicaciones').select('codigo, nombre, area').eq('codigo', ubicacion).eq('activo', true).maybeSingle();
  if (!zona) notFound();
  const area = zona.area as Area;
  if (!puedeOperar(perfil, area) || !areasDe(perfil).includes(area)) redirect('/conteo');
  const [{ data: estadoRaw, error: e1 }, { data, error }, { data: sinVer }, { count: asignados }] = await Promise.all([
    supabase.rpc('estado_conteo_zona', { p_ubicacion: ubicacion }),
    supabase.rpc('hoja_conteo', { p_ubicacion: ubicacion }),
    supabase.rpc('contenidos_sin_verificar', { p_ubicacion: ubicacion }),
    supabase.from('ubicacion_productos').select('producto_id', { count: 'exact', head: true }).eq('ubicacion', ubicacion).eq('activo', true),
  ]);
  if (e1) throw new Error(e1.message);
  if (error) throw new Error(error.message);
  const estado = (estadoRaw ?? {}) as Estado;
  const esAdmin = perfil.rol === 'admin';
  // el conteo inicial lo hace administración o el jefe del área (igual que la base)
  const haceInicial = esAdmin || (area === 'BAR' && perfil.rol === 'jefe_bar') || (area === 'COCINA' && perfil.rol === 'chef');
  const libera = haceInicial;   // quien hace el inicial también puede liberar una zona olvidada

  const cabecera = (
    <>
      <p className="m-0 mb-1"><Link href="/conteo">← Zonas</Link></p>
      <h1>{zona.nombre}</h1>
    </>
  );

  // un conteo esperando aprobación: la zona no se vuelve a contar hasta que se resuelva
  if (estado.pendiente) {
    return (
      <>
        {cabecera}
        <div className="aviso" role="status">
          <strong>Esta zona tiene un conteo esperando aprobación: {estado.pendiente.codigo}.</strong><br />
          Lo envió {estado.pendiente.responsable} a las {hora(estado.pendiente.enviado_en)}. Cuando administración lo apruebe o lo devuelva, se puede volver a contar.
        </div>
        <div className="acciones">
          {esAdmin && <Link className="boton" href="/conteo/aprobar">Revisarlo ahora</Link>}
          <Link className={esAdmin ? 'boton secundario' : 'boton'} href="/conteo">Contar otra zona</Link>
        </div>
      </>
    );
  }

  // otra persona la está contando: se puede tomar su conteo o, si es jefe o administración, liberarla
  if (estado.sesion && !estado.sesion.mia) {
    return (
      <>
        {cabecera}
        <ZonaOcupada ubicacion={ubicacion} responsable={estado.sesion.responsable} desde={hora(estado.sesion.iniciado_en)}
                     ultimo={hora(estado.sesion.actualizado_en)} libera={libera} />
      </>
    );
  }

  const sesion: SesionMia = estado.sesion?.mia ? { id: estado.sesion.id, borrador: estado.sesion.borrador } : null;
  const devuelto: Devuelto = estado.devuelto ? { codigo: estado.devuelto.codigo, motivo: estado.devuelto.motivo, borrador: estado.devuelto.borrador } : null;
  return (
    <>
      {cabecera}
      <HojaConteo ubicacion={zona.codigo} productos={(data ?? []) as ProductoHoja[]} haceInicial={haceInicial} esAdmin={esAdmin}
                  sinVerificar={((sinVer ?? []) as { producto_id: string }[]).map((x) => x.producto_id)}
                  sesion={sesion} devuelto={devuelto} sinAsignados={!asignados} />
    </>
  );
}
