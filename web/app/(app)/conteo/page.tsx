import Link from 'next/link';
import { redirect } from 'next/navigation';
import { perfilActual } from '@/lib/sesion';
import { supabaseServidor } from '@/lib/supabase/server';
import { areasDe, puedeOperar, type Area } from '@/lib/roles';
import { fecha as fmtFecha } from '@/lib/formato';
import { Insignia } from '@/components/Insignia';
import Ayuda from '@/components/Ayuda';

export const metadata = { title: 'Contar' };

type EstadoZona = { ubicacion: string; contando_por: string | null; contando_desde: string | null; contando_mia: boolean;
                    pendiente: string | null; devuelto: string | null };
const hora = (iso: string) => new Date(iso).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Bogota' });

export default async function Conteo() {
  const perfil = await perfilActual();
  const areas = areasDe(perfil).filter((a) => puedeOperar(perfil, a));
  if (!areas.length) redirect('/');
  const esAdmin = perfil.rol === 'admin';
  const supabase = await supabaseServidor();
  const [{ data: zonas }, { data: asignados }, { data: conteos }, { data: programa }, { data: estados }, { count: porAprobar }] = await Promise.all([
    supabase.from('ubicaciones').select('codigo, nombre, area').eq('activo', true).in('area', areas).order('area').order('nombre'),
    supabase.from('ubicacion_productos').select('ubicacion').eq('activo', true),
    supabase.from('conteos').select('ubicacion, fecha, tipo, codigo').order('registrado_en', { ascending: false }).limit(300),
    supabase.rpc('conteos_programados'),
    supabase.rpc('estado_zonas_conteo'),
    esAdmin ? supabase.from('conteos_por_aprobar').select('id', { count: 'exact', head: true }).eq('estado', 'PENDIENTE')
            : Promise.resolve({ count: 0 }),
  ]);
  type Programa = { ubicacion: string; tocan: number; tocan_a: number; tocan_b: number; tocan_c: number };
  const toca = (u: string) => ((programa ?? []) as Programa[]).find((p) => p.ubicacion === u);
  const totalToca = ((programa ?? []) as Programa[]).reduce((t, p) => t + p.tocan, 0);
  const nAsignados = (u: string) => (asignados ?? []).filter((x) => x.ubicacion === u).length;
  const ultimo = (u: string) => (conteos ?? []).find((c) => c.ubicacion === u);
  const estado = (u: string) => ((estados ?? []) as EstadoZona[]).find((e) => e.ubicacion === u);
  const porArea = (a: Area) => (zonas ?? []).filter((z) => z.area === a);
  const devueltas = ((estados ?? []) as EstadoZona[]).filter((e) => e.devuelto && areas.some((a) => porArea(a).some((z) => z.codigo === e.ubicacion)));

  return (
    <>
      <h1>Contar</h1>
      <p className="suave">Elija la zona que va a recorrer. Cuente lo que ve; lo que no cuente no cambia.</p>
      {esAdmin && !!porAprobar && (
        <p className="aviso" role="status">
          <strong>{porAprobar} conteo(s) esperan su aprobación.</strong> <Link href="/conteo/aprobar">Revisarlos</Link>
        </p>
      )}
      {devueltas.length > 0 && (
        <p className="aviso" role="status">
          Administración devolvió {devueltas.length === 1 ? 'un conteo' : `${devueltas.length} conteos`} para recontar. Ábralo en la zona marcada «Devuelto».
        </p>
      )}
      <p className="suave texto-nota m-0">{totalToca > 0 ? <>Hoy toca contar <strong>{totalToca}</strong> producto(s).</> : 'Hoy no toca contar ninguno.'}</p>
      <Ayuda titulo="¿Cómo funciona el conteo?">
        Clase A se cuenta cada semana, B cada 15 días y C cada mes, desde el último conteo de cada producto en su zona.
        Mientras alguien cuenta una zona, nadie puede recibir, trasladar ni reportar pérdidas en ella.
        {esAdmin ? ' Su conteo se aplica de una vez.' : ' Al enviarlo, el conteo espera la aprobación de administración antes de cambiar el kardex.'}
      </Ayuda>
      {areas.map((a) => (
        <section key={a}>
          {areas.length > 1 && <h2>{a === 'BAR' ? 'Bar' : 'Cocina'}</h2>}
          {/* de lo urgente a lo demás: devueltas, las que se están contando, las que toca hoy y las que llevan más sin contarse */}
          <ul className="zonas-conteo">
            {porArea(a).map((z) => ({ z, u: ultimo(z.codigo), n: nAsignados(z.codigo), t: toca(z.codigo)?.tocan ?? 0, d: toca(z.codigo), e: estado(z.codigo) }))
              .sort((x, y) => (Number(!!y.e?.devuelto) - Number(!!x.e?.devuelto)) || (Number(!!y.e?.contando_mia) - Number(!!x.e?.contando_mia))
                || (y.t - x.t) || (x.u?.fecha ?? '').localeCompare(y.u?.fecha ?? '') || x.z.nombre.localeCompare(y.z.nombre, 'es'))
              .map(({ z, u, n, t, d, e }) => (
                <li key={z.codigo}>
                  <Link href={`/conteo/${z.codigo}`} className={t > 0 || e?.devuelto || e?.contando_mia ? 'toca' : undefined}>
                    <span className="zc-nombre">
                      <strong>{z.nombre}</strong>
                      <small>
                        {u ? `Último: ${fmtFecha(u.fecha)}${u.tipo === 'INICIAL' ? ' (inicial)' : ''}` : 'Sin contar todavía'}
                        {n ? ` · ${n} ${n === 1 ? 'producto' : 'productos'}` : ' · sin productos asignados'}
                        {e?.contando_por && ` · ${e.contando_mia ? 'usted la está contando' : `la cuenta ${e.contando_por}`} desde las ${hora(e.contando_desde!)}`}
                      </small>
                    </span>
                    {e?.pendiente ? <Insignia tono="gris" titulo={e.pendiente}>Por aprobar</Insignia>
                      : e?.devuelto ? <Insignia tono="error" titulo={e.devuelto}>Devuelto</Insignia>
                      : e?.contando_por ? <Insignia tono={e.contando_mia ? 'ok' : 'aviso'}>{e.contando_mia ? 'Siga contando' : 'Bloqueada'}</Insignia>
                      : t > 0 && d && (
                        <Insignia tono="aviso" titulo={[d.tocan_a && `A ${d.tocan_a}`, d.tocan_b && `B ${d.tocan_b}`, d.tocan_c && `C ${d.tocan_c}`].filter(Boolean).join(' · ')}>
                          Toca hoy: {t}
                        </Insignia>
                      )}
                    <span aria-hidden className="zc-flecha">›</span>
                  </Link>
                </li>
              ))}
          </ul>
        </section>
      ))}
      {esAdmin && <p className="suave texto-nota">Las zonas y sus productos se cambian en <Link href="/admin/zonas">Zonas</Link>.</p>}
    </>
  );
}
