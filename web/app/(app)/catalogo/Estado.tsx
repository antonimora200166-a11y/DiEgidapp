import { necesitaPresentacion, type ProductoCatalogo } from './tipos';

// Etiqueta de estado de una fila del catálogo. Sin presentación: «CARTA» si es bebida o plato
// (se vende, no se compra) o «SIN PRESENTACIÓN» si es algo que se compra, produce o gasta.
export default function Estado({ p }: { p: ProductoCatalogo }) {
  if (!p.activo) return <span className="etiqueta inactivo">INACTIVO</span>;
  if (!p.id) {
    return necesitaPresentacion(p)
      ? <span className="etiqueta provisional" title="No tiene presentación: no se puede recibir ni contar">SIN PRESENTACIÓN</span>
      : <span className="etiqueta validado" title="Se vende en la carta; no lleva presentación">CARTA</span>;
  }
  return <span className={`etiqueta ${p.estado.toLowerCase()}`}>{p.estado}</span>;
}
