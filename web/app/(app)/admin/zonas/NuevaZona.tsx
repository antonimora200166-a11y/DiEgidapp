'use client';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { avisar } from '@/components/Avisos';
import { guardarZona } from './acciones';

export default function NuevaZona() {
  const router = useRouter();
  const [nombre, setNombre] = useState('');
  const [area, setArea] = useState<'BAR' | 'COCINA' | ''>('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, iniciar] = useTransition();

  const crear = () => {
    setError(null);
    if (nombre.trim().length < 3) { setError('Escriba el nombre de la zona (mínimo 3 letras).'); return; }
    if (!area) { setError('Elija el área: Bar o Cocina.'); return; }
    iniciar(async () => {
      const r = await guardarZona({ nombre: nombre.trim(), area });
      if (!r.ok) { setError(r.error ?? 'No se pudo crear la zona.'); return; }
      avisar({ texto: `Zona creada · ${r.codigo}` });
      setNombre(''); setArea('');
      router.push(`/admin/zonas/${r.codigo}`);
    });
  };

  return (
    <details className="tarjeta">
      <summary><strong>Crear una zona</strong></summary>
      <label htmlFor="zona-nombre">Nombre <span className="ayuda">como la llama el equipo: Nevera de vinos, Bodega 2…</span></label>
      <input id="zona-nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={80} />
      <div className="segmentos mt-1" role="radiogroup" aria-label="Área">
        <label><input type="radio" checked={area === 'BAR'} onChange={() => setArea('BAR')} /><span>Bar</span></label>
        <label><input type="radio" checked={area === 'COCINA'} onChange={() => setArea('COCINA')} /><span>Cocina</span></label>
      </div>
      <p className="suave texto-mini">El código se arma solo con las iniciales (Nevera de vinos → BAR_NDV) y no cambia después.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="acciones"><button type="button" aria-busy={enviando} disabled={enviando} onClick={crear}>{enviando ? 'Creando…' : 'Crear zona'}</button></div>
    </details>
  );
}
