import Link from 'next/link';
import { redirect } from 'next/navigation';
import { perfilActual } from '@/lib/sesion';
import { supabaseServidor } from '@/lib/supabase/server';
import { fechaHora, pesos } from '@/lib/formato';
import { Insignia } from '@/components/Insignia';
import Ayuda from '@/components/Ayuda';

export const metadata = { title: 'Aprobar conteos' };

type Fila = { id: string; codigo: string; tipo: 'NORMAL' | 'INICIAL'; ubicacion: string; zona: string; area: 'BAR' | 'COCINA'; fecha: string;
              responsable: string; enviado_en: string; productos: number; con_diferencia: number; valor_neto: number | null };

export default async function AprobarConteos() {
  const perfil = await perfilActual();
  if (perfil.rol !== 'admin') redirect('/conteo');
  const supabase = await supabaseServidor();
  const { data, error } = await supabase.rpc('conteos_por_aprobar_lista');
  if (error) throw new Error(error.message);
  const filas = (data ?? []) as Fila[];

  return (
    <>
      <h1 className="titulo-gestion">Aprobar conteos</h1>
      <p className="suave">Los conteos de barra y cocina esperan aquí. El kardex no cambia hasta que usted los apruebe.</p>
      <Ayuda titulo="¿Qué pasa al aprobar, devolver o rechazar?">
        Aprobar aplica las diferencias al kardex, calculadas contra lo que decía el kardex cuando se envió el conteo (lo que se
        recibió o trasladó después se respeta). Devolver manda el conteo de vuelta a la zona, con su motivo, para que se recuente.
        Rechazar lo descarta. Mientras un conteo espera, esa zona no se vuelve a contar.
      </Ayuda>
      {!filas.length ? (
        <p className="exito">No hay conteos esperando aprobación.</p>
      ) : (
        <ul className="lista">
          {filas.map((f) => (
            <li key={f.id}>
              <Link href={`/conteo/aprobar/${f.id}`} className="linea arriba" style={{ textDecoration: 'none', color: 'inherit' }}>
                <div>
                  <strong>{f.zona}</strong> <span className="suave">· {f.area === 'BAR' ? 'Bar' : 'Cocina'}</span>
                  <div className="suave texto-nota">
                    {f.tipo === 'INICIAL' ? 'Conteo inicial' : 'Conteo normal'} · {f.responsable} · enviado {fechaHora(f.enviado_en)} · <span className="cod">{f.codigo}</span>
                  </div>
                  <div className="texto-nota">
                    {f.productos} producto(s){f.tipo === 'NORMAL' && <> · {f.con_diferencia} con diferencia</>}
                    {f.valor_neto !== null && <> · {f.tipo === 'INICIAL' ? 'valor' : 'neto'} <strong>{pesos(f.valor_neto)}</strong></>}
                  </div>
                </div>
                <Insignia tono={f.tipo === 'NORMAL' && f.con_diferencia > 0 ? 'aviso' : 'ok'}>Revisar ›</Insignia>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
