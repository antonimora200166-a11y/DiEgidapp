import Link from 'next/link';
import { redirect } from 'next/navigation';
import { perfilActual } from '@/lib/sesion';
import { supabaseServidor } from '@/lib/supabase/server';
import { Insignia } from '@/components/Insignia';
import Ayuda from '@/components/Ayuda';
import NuevaZona from './NuevaZona';

export const metadata = { title: 'Zonas' };

type Zona = { codigo: string; nombre: string; area: 'BAR' | 'COCINA'; activo: boolean; asignados: number; con_existencias: number;
              contando: boolean; pendiente: boolean };

export default async function Zonas() {
  const perfil = await perfilActual();
  if (perfil.rol !== 'admin') redirect('/');
  const supabase = await supabaseServidor();
  const { data, error } = await supabase.rpc('zonas_resumen');
  if (error) throw new Error(error.message);
  const zonas = (data ?? []) as Zona[];

  return (
    <>
      <h1 className="titulo-gestion">Zonas</h1>
      <p className="suave">Dónde se guarda la mercancía y qué se cuenta en cada lugar. Solo administración las cambia.</p>
      <Ayuda titulo="¿Para qué sirven los productos de una zona?">
        Son la lista de la hoja de conteo, en el orden en que se recorre la zona. La hoja también trae lo que tenga saldo ahí;
        lo demás, quien cuenta lo puede agregar a mano para ese conteo. Una zona con existencias no se desactiva: primero se trasladan.
      </Ayuda>
      <NuevaZona />
      {(['BAR', 'COCINA'] as const).map((a) => (
        <section key={a}>
          <h2>{a === 'BAR' ? 'Bar' : 'Cocina'}</h2>
          <ul className="zonas-conteo">
            {zonas.filter((z) => z.area === a).map((z) => (
              <li key={z.codigo}>
                <Link href={`/admin/zonas/${z.codigo}`} className={z.activo ? undefined : 'suave'}>
                  <span className="zc-nombre">
                    <strong>{z.nombre}</strong>
                    <small>
                      <span className="cod">{z.codigo}</span> · {z.asignados ? `${z.asignados} producto(s) asignados` : 'sin productos asignados'}
                      {z.con_existencias > 0 && ` · ${z.con_existencias} con existencias`}
                    </small>
                  </span>
                  {!z.activo ? <Insignia tono="gris">Inactiva</Insignia>
                    : z.contando ? <Insignia tono="aviso">Contándose</Insignia>
                    : z.pendiente ? <Insignia tono="gris">Conteo por aprobar</Insignia>
                    : !z.asignados && <Insignia tono="aviso">Sin productos</Insignia>}
                  <span aria-hidden className="zc-flecha">›</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
