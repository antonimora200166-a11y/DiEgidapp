// Una fila de public.catalogo_filtrado, más si quien mira puede corregirla.
// id null: genérico sin ninguna presentación (bebidas y platos de la carta, o un MPe/MPI incompleto).
export type ProductoCatalogo = {
  id: string | null; codigo: string; generico_id: string; generico: string; marca: string; presentacion: string; area: 'BAR' | 'COCINA';
  tipo: 'MPe' | 'MPI' | 'SIN_COSTO' | 'BEBIDA' | 'PLATO'; categoria: string | null; categoria_nombre: string | null;
  unidad_base: 'g' | 'ml' | 'und'; unidad_compra: string; contenido_base: number | null; contenido_variable: boolean;
  conservacion: string | null; temp_max_llegada: number | null; estado: 'PROVISIONAL' | 'VALIDADO'; activo: boolean;
  clase_abc: string | null; costo_promedio: number | null; costo_referencia: number | null; saldo: number | null;
  con_kardex: boolean; sin_tara: boolean; creado_por: string | null; creado_en: string;
  grupo: string | null; total_grupo: number; total: number;
  edita: boolean;
};

export const NOMBRE_TIPO: Record<string, string> = { MPe: 'MPe · se compra', MPI: 'MPI · se produce', SIN_COSTO: 'Sin costo', BEBIDA: 'Cóctel o bebida', PLATO: 'Plato' };

// Lo que se compra, produce o gasta necesita presentación; bebidas y platos se venden y no la llevan.
export const necesitaPresentacion = (p: Pick<ProductoCatalogo, 'tipo'>) => ['MPe', 'MPI', 'SIN_COSTO'].includes(p.tipo);
// Clave de la fila: el producto, o el genérico si no tiene presentación.
export const claveFila = (p: Pick<ProductoCatalogo, 'id' | 'generico_id'>) => p.id ?? `g-${p.generico_id}`;
// Adónde lleva la fila sin presentación: a su ficha (MPI, bebida, plato) o a crear el producto (MPe, sin costo).
export const enlaceSinPresentacion = (p: Pick<ProductoCatalogo, 'tipo' | 'generico_id'>) =>
  ['MPI', 'BEBIDA', 'PLATO'].includes(p.tipo) ? { href: `/fichas/${p.generico_id}`, texto: 'Ficha' } : { href: '/catalogo/nuevo', texto: 'Crear presentación' };

// Lo que le falta a un producto para la operación
// vePesos: el costo solo lo revisa administración (a los demás la base no les manda costos)
export function faltasDe(p: ProductoCatalogo, vePesos = true): string[] {
  if (!p.id) return necesitaPresentacion(p) ? ['presentación'] : [];
  return [
    !p.categoria && 'categoría',
    !p.conservacion && 'conservación',
    (p.contenido_variable || !p.contenido_base) && 'factor de compra',
    vePesos && p.costo_promedio === null && p.costo_referencia === null && p.tipo === 'MPe' && 'costo',
    p.sin_tara && 'tara',
  ].filter(Boolean) as string[];
}
export type ProductoConId = ProductoCatalogo & { id: string };
export const tieneId = (p: ProductoCatalogo): p is ProductoConId => p.id !== null;
