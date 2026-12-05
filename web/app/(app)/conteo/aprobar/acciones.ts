'use server';
import { revalidatePath } from 'next/cache';
import { supabaseServidor } from '@/lib/supabase/server';
import type { Resultado } from '@/lib/catalogo';

export type Decision = 'APROBAR' | 'DEVOLVER' | 'RECHAZAR';

// Las reglas (solo administración, una sola vez, motivo para devolver o rechazar) las aplica public.resolver_conteo.
export async function resolverConteo(id: string, decision: Decision, motivo?: string): Promise<Resultado & { ajustes?: number }> {
  const supabase = await supabaseServidor();
  const { data, error } = await supabase.rpc('resolver_conteo', { p: { id, decision, motivo: motivo ?? null } });
  if (error) return { ok: false, id: null, codigo: null, fatales: [error.message], bloqueos: [], avisos: [] };
  const r = data as Resultado & { ajustes?: number };
  if (r.ok) {
    revalidatePath('/conteo', 'layout');
    revalidatePath('/existencias');
    revalidatePath('/historial');
  }
  return r;
}
