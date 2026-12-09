'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { cantidad, fechaHora, pesos, pesosU } from '@/lib/formato';
import { ENVASES } from '@/lib/catalogo';
import { confirmar, pedirTexto } from '@/components/Dialogo';
import { avisar } from '@/components/Avisos';
import { mensajesHumanos } from '@/lib/mensajes';
import { resolverConteo, type Decision } from '../acciones';

type Linea = { n: number; producto_id: string; codigo: string; nombre: string; marca: string; presentacion: string; unidad: string;
               contada: number; saldo: number; diferencia: number; costo: number | null; recontado: boolean; primer: number | null;
               no_hay: boolean; peso: number | null; unidad_compra?: string | null; contenido_base?: number | null };

const PLURAL: Record<string, string> = { botella: 'botellas', lata: 'latas', bolsa: 'bolsas', paquete: 'paquetes', caja: 'cajas',
  frasco: 'frascos', tarro: 'tarros', 'galón': 'galones', bandeja: 'bandejas', unidad: 'unidades' };

// La cantidad en envases (12.750 ml → «17 botellas»), si el producto tiene contenido fijo por envase.
function envase(l: Linea): { etiqueta: string; contenido: number } | null {
  if (!l.contenido_base || l.contenido_base <= 1 || l.unidad === 'und') return null;
  const etiqueta = (ENVASES.find((e) => e.unidad === l.unidad_compra)?.etiqueta ?? 'Unidad').toLowerCase();
  return etiqueta === 'granel' ? null : { etiqueta, contenido: l.contenido_base };
}
function enEnvases(l: Linea, q: number): string | null {
  const e = envase(l);
  if (!e) return null;
  const n = q / e.contenido;
  return `${cantidad(n, 2)} ${Math.abs(n) === 1 ? e.etiqueta : PLURAL[e.etiqueta] ?? e.etiqueta}`;
}
// Precio de una unidad: por envase si lo tiene (botella de 750 ml → costo × 750), si no por unidad base.
function precioUnitario(l: Linea): { valor: number; por: string } | null {
  if (l.costo === null) return null;
  const e = envase(l);
  return e ? { valor: l.costo * e.contenido, por: e.etiqueta } : { valor: l.costo, por: l.unidad };
}
export type DetalleConteo = {
  id: string; codigo: string; tipo: 'NORMAL' | 'INICIAL'; estado: string; ubicacion: string; zona: string; area: string; fecha: string;
  responsable: string; enviado_en: string; observaciones: string | null; motivo: string | null; conteo_id: string | null; lineas: Linea[];
};

function Envases({ t }: { t: string | null }) {
  return t ? <div className="suave texto-mini">{t}</div> : null;
}

// Diferencias del conteo con su valor, para decidir: aprobar (se aplica al kardex), devolver o rechazar.
export default function DetalleAprobacion({ d }: { d: DetalleConteo }) {
  const router = useRouter();
  const inicial = d.tipo === 'INICIAL';
  const [soloDif, setSoloDif] = useState(!inicial);
  const [errores, setErrores] = useState<string[]>([]);
  const [enviando, iniciar] = useTransition();
  const valor = (l: Linea) => (l.costo === null ? null : l.diferencia * l.costo);
  const conDif = d.lineas.filter((l) => Math.abs(l.diferencia) > 0.0001);
  const visibles = useMemo(() => (soloDif ? conDif : d.lineas).slice().sort((a, b) => Math.abs(valor(b) ?? 0) - Math.abs(valor(a) ?? 0)),
    [soloDif, conDif, d.lineas]);
  const sobra = conDif.filter((l) => l.diferencia > 0).reduce((t, l) => t + (valor(l) ?? 0), 0);
  const falta = conDif.filter((l) => l.diferencia < 0).reduce((t, l) => t + (valor(l) ?? 0), 0);
  const sinCosto = conDif.filter((l) => l.costo === null).length;
  const pendiente = d.estado === 'PENDIENTE';

  async function decidir(decision: Decision) {
    let motivo: string | undefined;
    if (decision === 'APROBAR') {
      const texto = inicial
        ? `Se abre el kardex de ${d.lineas.length} producto(s) en ${d.zona}, por ${pesos(sobra)}.`
        : `Se aplican ${conDif.length} diferencia(s) en ${d.zona}: sobrante ${pesos(sobra)} y faltante ${pesos(falta)}.`;
      if (!(await confirmar(`${texto} Después solo se corrige anulando el conteo.`, { titulo: '¿Aprobar el conteo?', aceptar: 'Aprobar' }))) return;
    } else {
      const m = await pedirTexto(decision === 'DEVOLVER'
        ? '¿Qué hay que recontar? Lo verá quien contó, con lo que había escrito.'
        : '¿Por qué se rechaza? El conteo se descarta y la zona se puede volver a contar.',
        { titulo: decision === 'DEVOLVER' ? 'Devolver para recontar' : 'Rechazar el conteo', min: 15,
          aceptar: decision === 'DEVOLVER' ? 'Devolver' : 'Rechazar', peligro: decision === 'RECHAZAR',
          placeholder: decision === 'DEVOLVER' ? 'Ej.: recuente las ginebras de la nevera 2, el faltante es muy alto' : 'Ej.: se contó la zona equivocada' });
      if (m === null) return;
      motivo = m;
    }
    iniciar(async () => {
      const r = await resolverConteo(d.id, decision, motivo);
      if (!r.ok) { setErrores(mensajesHumanos([...r.fatales, ...r.bloqueos])); return; }
      avisar({ texto: decision === 'APROBAR' ? `Conteo aprobado · ${r.codigo}` : decision === 'DEVOLVER' ? 'Conteo devuelto para recontar' : 'Conteo rechazado',
               ver: decision === 'APROBAR' ? { href: '/existencias', t: 'Ver existencias' } : undefined });
      router.push('/conteo/aprobar');
      router.refresh();
    });
  }

  return (
    <>
      <h1 className="titulo-gestion">{d.zona}</h1>
      <p className="suave m-0">
        {inicial ? 'Conteo inicial' : 'Conteo normal'} · {d.responsable} · enviado {fechaHora(d.enviado_en)} · <span className="cod">{d.codigo}</span>
      </p>
      {!pendiente && <p className="aviso">Este conteo ya se resolvió ({d.estado.toLowerCase()}){d.motivo && `: «${d.motivo}»`}.</p>}
      {d.observaciones && <p className="tarjeta"><strong>Observaciones de quien contó:</strong> {d.observaciones}</p>}

      <div className="tarjeta">
        {inicial ? (
          <p className="m-0"><strong>{d.lineas.length}</strong> producto(s) abren su kardex por <strong>{pesos(sobra)}</strong>.</p>
        ) : (
          <p className="m-0">
            <strong>{conDif.length}</strong> de {d.lineas.length} producto(s) con diferencia ·
            sobrante <strong>{pesos(sobra)}</strong> · faltante <strong>{pesos(falta)}</strong> · neto <strong>{pesos(sobra + falta)}</strong>
          </p>
        )}
        {sinCosto > 0 && <p className="suave texto-nota m-0">{sinCosto} producto(s) sin costo: su diferencia no suma valor.</p>}
        <p className="suave texto-mini m-0">La diferencia es contra lo que decía el kardex cuando se envió el conteo.</p>
      </div>

      {!inicial && (
        <label className="m-0" style={{ fontWeight: 400, display: 'flex', gap: '.4rem', alignItems: 'center' }}>
          <input type="checkbox" checked={soloDif} onChange={(e) => setSoloDif(e.target.checked)} />
          Solo los que tienen diferencia ({conDif.length})
        </label>
      )}
      <div className="desborde">
        <table className="tabla">
          <thead><tr><th>Producto</th><th className="cifra">Contado</th>{!inicial && <th className="cifra">Kardex</th>}
            <th className="cifra">{inicial ? 'Abre con' : 'Diferencia'}</th><th className="cifra">Precio unitario</th><th className="cifra">Valor</th></tr></thead>
          <tbody>
            {visibles.map((l) => (
              <tr key={l.producto_id}>
                <td>
                  {l.nombre}{l.marca && ` · ${l.marca}`}
                  <div className="suave texto-mini">
                    {l.presentacion}
                    {l.no_hay && ' · marcado «No hay»'}
                    {l.peso !== null && ` · botella pesada (${cantidad(l.peso, 0)} g)`}
                    {l.recontado && ` · recontado (primer conteo ${l.primer === null ? '—' : `${cantidad(l.primer)} ${l.unidad}`})`}
                  </div>
                </td>
                <td className="cifra">{cantidad(l.contada)} {l.unidad}<Envases t={enEnvases(l, l.contada)} /></td>
                {!inicial && <td className="cifra">{cantidad(l.saldo)}<Envases t={enEnvases(l, l.saldo)} /></td>}
                <td className="cifra">
                  <strong>{l.diferencia > 0 && !inicial ? '+' : ''}{cantidad(l.diferencia)}</strong>
                  <Envases t={enEnvases(l, l.diferencia) && `${l.diferencia > 0 && !inicial ? '+' : ''}${enEnvases(l, l.diferencia)}`} />
                </td>
                <td className="cifra">
                  {precioUnitario(l) ? <>{pesosU(precioUnitario(l)!.valor)}<Envases t={`por ${precioUnitario(l)!.por}`} /></> : '—'}
                </td>
                <td className="cifra">{valor(l) === null ? '—' : pesos(valor(l))}</td>
              </tr>
            ))}
            {!visibles.length && <tr><td colSpan={6} className="suave">Ningún producto tiene diferencia: el conteo coincide con el kardex.</td></tr>}
          </tbody>
        </table>
      </div>

      {errores.length > 0 && <div className="error" role="alert"><strong>No se pudo:</strong><ul>{errores.map((m) => <li key={m}>{m}</li>)}</ul></div>}
      {pendiente ? (
        <div className="acciones">
          <button type="button" aria-busy={enviando} disabled={enviando} onClick={() => decidir('APROBAR')}>Aprobar y aplicar</button>
          <button type="button" className="secundario" disabled={enviando} onClick={() => decidir('DEVOLVER')}>Devolver para recontar</button>
          <button type="button" className="secundario peligro" disabled={enviando} onClick={() => decidir('RECHAZAR')}>Rechazar</button>
        </div>
      ) : d.conteo_id && <p><Link href={`/historial/CONTEO/${d.conteo_id}`}>Ver el conteo aplicado en Historial</Link></p>}
    </>
  );
}
