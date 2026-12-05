'use client';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { cantidad } from '@/lib/formato';
import { confirmar } from '@/components/Dialogo';
import { avisar } from '@/components/Avisos';
import { asignarProductos, guardarZona } from '../acciones';

export type ProductoZona = { producto_id: string; codigo: string; generico: string; marca: string; presentacion: string; categoria: string;
                             unidad_base: string; asignado: boolean; orden: number | null; existencia: number | null };
const nombreDe = (p: ProductoZona) => [p.generico, p.marca, p.presentacion].filter(Boolean).join(' · ');
const sinTildes = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// Nombre y estado de la zona, y su lista de productos en el orden del recorrido (subir, bajar, quitar, agregar).
export default function EditorZona({ zona, productos }: { zona: { codigo: string; nombre: string; area: 'BAR' | 'COCINA'; activo: boolean }; productos: ProductoZona[] }) {
  const router = useRouter();
  const [nombre, setNombre] = useState(zona.nombre);
  const [lista, setLista] = useState<string[]>(() => productos.filter((p) => p.asignado).sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0)).map((p) => p.producto_id));
  const [buscar, setBuscar] = useState('');
  const [cambios, setCambios] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, iniciar] = useTransition();
  const porId = useMemo(() => new Map(productos.map((p) => [p.producto_id, p])), [productos]);
  const conSaldoSinAsignar = productos.filter((p) => !lista.includes(p.producto_id) && Math.abs(p.existencia ?? 0) > 0.0001);
  const candidatos = buscar.trim().length >= 2
    ? productos.filter((p) => !lista.includes(p.producto_id) && sinTildes(`${nombreDe(p)} ${p.codigo} ${p.categoria}`).includes(sinTildes(buscar.trim()))).slice(0, 12)
    : [];

  const mover = (i: number, d: -1 | 1) => setLista((l) => {
    const j = i + d; if (j < 0 || j >= l.length) return l;
    const n = [...l]; [n[i], n[j]] = [n[j], n[i]]; setCambios(true); return n;
  });
  const quitar = (id: string) => { setLista((l) => l.filter((x) => x !== id)); setCambios(true); };
  const agregar = (ids: string[]) => { setLista((l) => [...l, ...ids.filter((x) => !l.includes(x))]); setCambios(true); setBuscar(''); };

  const guardarNombre = (activo = zona.activo) => {
    setError(null);
    iniciar(async () => {
      const r = await guardarZona({ codigo: zona.codigo, nombre: nombre.trim(), activo });
      if (!r.ok) { setError(r.error ?? 'No se pudo guardar.'); return; }
      avisar({ texto: activo === zona.activo ? 'Zona guardada.' : activo ? 'Zona activada.' : 'Zona desactivada.' });
      router.refresh();
    });
  };
  const cambiarActivo = async () => {
    if (zona.activo && !(await confirmar('La zona deja de aparecer en Contar, Recibir y Trasladar. Se puede volver a activar.',
      { titulo: '¿Desactivar la zona?', aceptar: 'Desactivar', peligro: true }))) return;
    guardarNombre(!zona.activo);
  };
  const guardarLista = () => {
    setError(null);
    iniciar(async () => {
      const r = await asignarProductos(zona.codigo, lista);
      if (!r.ok) { setError(r.error ?? 'No se pudo guardar la lista.'); return; }
      setCambios(false);
      avisar({ texto: `Lista guardada · ${r.asignados} producto(s)` });
      router.refresh();
    });
  };

  return (
    <>
      <h1 className="titulo-gestion">{zona.nombre}</h1>
      <p className="suave m-0"><span className="cod">{zona.codigo}</span> · {zona.area === 'BAR' ? 'Bar' : 'Cocina'}{!zona.activo && ' · inactiva'}</p>

      <div className="tarjeta">
        <label htmlFor="zona-nombre" className="mt-0">Nombre</label>
        <input id="zona-nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={80} />
        <div className="acciones">
          <button type="button" disabled={enviando || nombre.trim() === zona.nombre || nombre.trim().length < 3} onClick={() => guardarNombre()}>Guardar nombre</button>
          <button type="button" className={zona.activo ? 'secundario peligro' : 'secundario'} disabled={enviando} onClick={cambiarActivo}>
            {zona.activo ? 'Desactivar zona' : 'Activar zona'}
          </button>
        </div>
      </div>

      <h2>Productos de la zona ({lista.length})</h2>
      <p className="suave texto-nota">En el orden en que se recorre la zona al contar: de arriba abajo, de izquierda a derecha.</p>
      {conSaldoSinAsignar.length > 0 && (
        <p className="aviso">
          {conSaldoSinAsignar.length} producto(s) tienen existencias aquí pero no están en la lista (igual salen en la hoja).{' '}
          <button type="button" className="discreto mini" onClick={() => agregar(conSaldoSinAsignar.map((p) => p.producto_id))}>Agregarlos al final</button>
        </p>
      )}
      <ol className="lista">
        {lista.map((id, i) => {
          const p = porId.get(id);
          if (!p) return null;
          return (
            <li key={id} className="linea arriba">
              <div>
                <strong>{i + 1}. {p.generico}</strong>{p.marca && ` · ${p.marca}`}
                <div className="suave texto-mini">{p.presentacion} · {p.categoria}{p.existencia ? ` · hay ${cantidad(p.existencia)} ${p.unidad_base}` : ''}</div>
              </div>
              <div style={{ display: 'flex', gap: '.3rem' }}>
                <button type="button" className="secundario mini" onClick={() => mover(i, -1)} disabled={i === 0} aria-label={`Subir ${p.generico}`}>↑</button>
                <button type="button" className="secundario mini" onClick={() => mover(i, 1)} disabled={i === lista.length - 1} aria-label={`Bajar ${p.generico}`}>↓</button>
                <button type="button" className="secundario mini" onClick={() => quitar(id)} aria-label={`Quitar ${p.generico}`}>✕</button>
              </div>
            </li>
          );
        })}
        {!lista.length && <li className="suave">Sin productos: la hoja de conteo solo traerá lo que tenga saldo en la zona.</li>}
      </ol>

      <label htmlFor="zona-buscar">Agregar productos</label>
      <input id="zona-buscar" value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder={`Buscar en ${zona.area === 'BAR' ? 'Bar' : 'Cocina'} por nombre, código o categoría…`} />
      {candidatos.length > 0 && (
        <div style={{ display: 'grid', gap: '.3rem', marginTop: '.4rem' }}>
          {candidatos.map((p) => (
            <button key={p.producto_id} type="button" className="secundario chico" style={{ justifyContent: 'flex-start', textAlign: 'left' }} onClick={() => agregar([p.producto_id])}>
              + {nombreDe(p)} <span className="suave texto-mini">· {p.categoria}</span>
            </button>
          ))}
        </div>
      )}

      {error && <p className="error" role="alert">{error}</p>}
      <div className="acciones barra-guardar">
        <button type="button" aria-busy={enviando} disabled={enviando || !cambios} onClick={guardarLista}>{enviando ? 'Guardando…' : 'Guardar lista'}</button>
        {cambios && <span className="suave texto-nota">Hay cambios sin guardar.</span>}
      </div>
    </>
  );
}
