import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { perfilActual } from '@/lib/sesion';
import { supabaseServidor } from '@/lib/supabase/server';
import DetalleAprobacion, { type DetalleConteo } from './DetalleAprobacion';

export const metadata = { title: 'Revisar conteo' };

export default async function RevisarConteo({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const perfil = await perfilActual();
  if (perfil.rol !== 'admin') redirect('/conteo');
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await supabaseServidor();
  const { data, error } = await supabase.rpc('detalle_conteo_por_aprobar', { p_id: id });
  if (error) { if (/No existe/.test(error.message)) notFound(); throw new Error(error.message); }
  return (
    <>
      <p className="m-0 mb-1"><Link href="/conteo/aprobar">← Conteos por aprobar</Link></p>
      <DetalleAprobacion d={data as DetalleConteo} />
    </>
  );
}
