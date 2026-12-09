'use server';
import { revalidatePath } from 'next/cache';
import { supabaseServidor } from '@/lib/supabase/server';

type R = { ok: boolean; error?: string };

function listo(): void {
  revalidatePath('/producir', 'layout');
  revalidatePath('/');
}

// Días de reposición, colchón y cobertura y lote mínimo de una MPI (todos vacíos: vuelve a los parámetros).
// public.fijar_reposicion_mpi revisa que quien guarda edite el área.
export async function fijarReposicion(id: string, reposicion: number | null, colchon: number | null, cobertura: number | null, lote: number | null): Promise<R> {
  const supabase = await supabaseServidor();
  const { data, error } = await supabase.rpc('fijar_reposicion_mpi', { p_generico: id, p_reposicion: reposicion, p_colchon: colchon, p_cobertura: cobertura, p_lote_minimo: lote });
  if (error) return { ok: false, error: error.message };
  if ((data as R).ok) listo();
  return data as R;
}

// Estimación de ventas de un cóctel nuevo: cóctel parecido o ventas por semana (los dos vacíos: la quita).
export async function fijarEstimacion(id: string, analogo: string | null, ventasSemana: number | null, desde: string | null): Promise<R> {
  const supabase = await supabaseServidor();
  const { data, error } = await supabase.rpc('fijar_estimacion_coctel', { p_generico: id, p_analogo: analogo, p_ventas_semana: ventasSemana, p_desde: desde });
  if (error) return { ok: false, error: error.message };
  if ((data as R).ok) listo();
  return data as R;
}
