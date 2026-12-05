import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { perfilActual } from '@/lib/sesion';
import { supabaseServidor } from '@/lib/supabase/server';
import EditorZona, { type ProductoZona } from './EditorZona';

export const metadata = { title: 'Zona' };

export default async function EditarZona({ params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params;
  const perfil = await perfilActual();
  if (perfil.rol !== 'admin') redirect('/');
  const supabase = await supabaseServidor();
  const { data: zona } = await supabase.from('ubicaciones').select('codigo, nombre, area, activo').eq('codigo', codigo).maybeSingle();
  if (!zona) notFound();
  const { data, error } = await supabase.rpc('productos_zona', { p_ubicacion: codigo });
  if (error) throw new Error(error.message);
  return (
    <>
      <p className="m-0 mb-1"><Link href="/admin/zonas">← Zonas</Link></p>
      <EditorZona zona={zona as { codigo: string; nombre: string; area: 'BAR' | 'COCINA'; activo: boolean }} productos={(data ?? []) as ProductoZona[]} />
    </>
  );
}
