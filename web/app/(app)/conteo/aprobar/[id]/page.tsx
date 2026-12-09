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
  const d = data as DetalleConteo;
  // Envase de cada producto (botella de 750 ml…) para mostrar lo contado también en envases.
  const ids = d.lineas.map((l) => l.producto_id);
  const { data: envases } = ids.length
    ? await supabase.from('productos').select('id, unidad_compra, contenido_base, contenido_variable').in('id', ids)
    : { data: [] };
  const porId = new Map((envases ?? []).map((e) => [e.id as string, e]));
  d.lineas = d.lineas.map((l) => {
    const e = porId.get(l.producto_id);
    return { ...l, unidad_compra: e?.unidad_compra ?? null,
             contenido_base: e && !e.contenido_variable && e.contenido_base ? Number(e.contenido_base) : null };
  });
  return (
    <>
      <p className="m-0 mb-1"><Link href="/conteo/aprobar">← Conteos por aprobar</Link></p>
      <DetalleAprobacion d={d} />
    </>
  );
}
