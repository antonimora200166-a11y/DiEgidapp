'use server';
import { revalidatePath } from 'next/cache';
import { perfilActual } from '@/lib/sesion';
import { supabaseServidor } from '@/lib/supabase/server';
import { enviar } from '@/lib/enviar';
import type { Resultado } from '@/lib/catalogo';

export type LineaConteo = {
  producto_id: string; cantidad?: number; unidades_compra?: number; peso_bruto_g?: number;
  recontado?: boolean; primer_conteo?: number; no_hay?: boolean;
};
export type ResultadoConteo = Resultado & {
  ajustes?: number; sin_costo?: number; recontar?: { producto_id: string; contada: number }[];
  por_aprobar?: boolean; productos?: number;
};

// Fecha operativa en Cali (la base vuelve a validarla: no se cuenta en el futuro).
const hoyCali = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());

// Tara de una presentación, para pesar la botella abierta. Las reglas las aplica public.registrar_tara.
export async function registrarTara(productoId: string, modo: 'LLENA' | 'VACIA', pesoG: number):
  Promise<{ ok: boolean; error?: string; mensaje?: string; tara_g?: number }> {
  const supabase = await supabaseServidor();
  const { data, error } = await supabase.rpc('registrar_tara', { p: { producto_id: productoId, modo, peso_g: pesoG } });
  if (error) return { ok: false, error: error.message };
  return data as { ok: boolean; error?: string; mensaje?: string; tara_g?: number };
}

// Todas las reglas (permiso, inicial solo para jefes, taras, duplicados, aprobación) las aplica la base.
// Quien no es administración deja el conteo por aprobar: lo decide public.enviar, no la app.
export async function registrarConteo(ubicacion: string, inicial: boolean, lineas: LineaConteo[], observaciones: string,
                                      clave?: string, confirmados: string[] = []): Promise<ResultadoConteo> {
  const perfil = await perfilActual();
  const data = await enviar<ResultadoConteo>('registrar_conteo',
    { ubicacion, fecha: hoyCali(), responsable_id: perfil.id, inicial, observaciones, lineas, confirmados }, clave);
  if (data.ok) {
    revalidatePath('/conteo', 'layout');
    revalidatePath('/existencias');
  }
  return data;
}

// ---------------------------------------------------------------- sesión de conteo (borrador en la app)
export type Borrador = Record<string, unknown>;
export type RespuestaBorrador = {
  ok: boolean; sesion_id?: string; version?: number; nueva?: boolean; error?: string;
  ocupada?: { responsable: string; iniciado_en: string; actualizado_en: string };
  cerrada?: 'LIBERADA' | 'ENVIADA'; por?: string | null; pendiente?: string;
};

export async function guardarBorrador(ubicacion: string, sesionId: string | null, borrador: Borrador): Promise<RespuestaBorrador> {
  const supabase = await supabaseServidor();
  const { data, error } = await supabase.rpc('guardar_borrador_conteo', { p: { ubicacion, sesion_id: sesionId, borrador } });
  if (error) return { ok: false, error: error.message };
  const r = data as RespuestaBorrador;
  if (r.nueva) revalidatePath('/conteo');
  return r;
}

export async function tomarConteo(ubicacion: string): Promise<{ ok: boolean; error?: string }> {
  const supabase = await supabaseServidor();
  const { data, error } = await supabase.rpc('tomar_conteo', { p_ubicacion: ubicacion });
  if (error) return { ok: false, error: error.message };
  revalidatePath('/conteo', 'layout');
  return data as { ok: boolean; error?: string };
}

// Cancelar el propio conteo, o liberar la zona (administración o el jefe del área).
export async function cancelarConteo(ubicacion: string, motivo?: string): Promise<{ ok: boolean; error?: string }> {
  const supabase = await supabaseServidor();
  const { data, error } = await supabase.rpc('cancelar_conteo', { p_ubicacion: ubicacion, p_motivo: motivo ?? null });
  if (error) return { ok: false, error: error.message };
  revalidatePath('/conteo', 'layout');
  return data as { ok: boolean; error?: string };
}
