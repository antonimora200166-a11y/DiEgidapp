'use server';
import { revalidatePath } from 'next/cache';
import { supabaseServidor } from '@/lib/supabase/server';

type Respuesta = { ok: boolean; error?: string; codigo?: string; nueva?: boolean; asignados?: number };

// Solo administración: lo vuelve a revisar public.guardar_zona.
export async function guardarZona(z: { codigo?: string; nombre: string; area?: 'BAR' | 'COCINA'; activo?: boolean }): Promise<Respuesta> {
  const supabase = await supabaseServidor();
  const { data, error } = await supabase.rpc('guardar_zona', { p: z });
  if (error) return { ok: false, error: error.message };
  const r = data as Respuesta;
  if (r.ok) { revalidatePath('/admin/zonas', 'layout'); revalidatePath('/conteo', 'layout'); }
  return r;
}

// Reemplaza los productos de la zona, en el orden del recorrido de la hoja de conteo.
export async function asignarProductos(ubicacion: string, productos: string[]): Promise<Respuesta> {
  const supabase = await supabaseServidor();
  const { data, error } = await supabase.rpc('asignar_productos_zona', { p_ubicacion: ubicacion, p_productos: productos });
  if (error) return { ok: false, error: error.message };
  const r = data as Respuesta;
  if (r.ok) { revalidatePath('/admin/zonas', 'layout'); revalidatePath('/conteo', 'layout'); }
  return r;
}
