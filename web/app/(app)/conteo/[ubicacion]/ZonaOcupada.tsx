'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { confirmar, pedirTexto } from '@/components/Dialogo';
import { avisar } from '@/components/Avisos';
import { cancelarConteo, tomarConteo } from '../acciones';

// La zona la está contando otra persona. Se puede seguir su conteo (cambió de equipo, terminó el turno)
// o, si es jefe del área o administración, liberarla para que se vuelva a recibir y trasladar.
export default function ZonaOcupada({ ubicacion, responsable, desde, ultimo, libera }: {
  ubicacion: string; responsable: string; desde: string; ultimo: string; libera: boolean;
}) {
  const router = useRouter();
  const [enviando, iniciar] = useTransition();

  const tomar = async () => {
    if (!(await confirmar(`Va a seguir el conteo de ${responsable}, con lo que lleva contado. Desde ahora queda a su nombre.`,
      { titulo: '¿Tomar el conteo?', aceptar: 'Tomar el conteo' }))) return;
    iniciar(async () => {
      const r = await tomarConteo(ubicacion);
      if (!r.ok) { avisar({ texto: r.error ?? 'No se pudo tomar el conteo.', tono: 'error' }); return; }
      try { localStorage.removeItem(`sgi-conteo:${ubicacion}`); } catch { /* nada */ }
      router.refresh();
    });
  };
  const liberar = async () => {
    const motivo = await pedirTexto(`Lo que lleva contado ${responsable} se descarta y la zona vuelve a aceptar movimientos.`,
      { titulo: '¿Liberar la zona?', aceptar: 'Liberar', peligro: true, min: 5, placeholder: 'Ej.: quedó abierta desde el turno de la noche' });
    if (motivo === null || motivo === undefined) return;
    iniciar(async () => {
      const r = await cancelarConteo(ubicacion, String(motivo));
      if (!r.ok) { avisar({ texto: r.error ?? 'No se pudo liberar.', tono: 'error' }); return; }
      avisar({ texto: 'Zona liberada.' });
      router.refresh();
    });
  };

  return (
    <>
      <div className="aviso" role="status">
        <strong>Esta zona la está contando {responsable}</strong> desde las {desde} (último cambio a las {ultimo}).<br />
        Mientras tanto nadie puede recibir, trasladar ni reportar pérdidas en ella.
      </div>
      <div className="acciones">
        <button type="button" onClick={tomar} disabled={enviando}>Tomar el conteo</button>
        {libera && <button type="button" className="secundario peligro" onClick={liberar} disabled={enviando}>Liberar la zona</button>}
        <Link className="boton secundario" href="/conteo">Volver a las zonas</Link>
      </div>
      <p className="suave texto-mini">Si nadie lo toca, el conteo se libera solo a las 6 horas del último cambio.</p>
    </>
  );
}
