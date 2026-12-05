// Mensajes de la base para el personal: sin el código técnico (F6, B7…) ni el número de línea.
// «F6 · Línea 3 (Ginebra Tanqueray): pesa menos que la botella vacía (420 g).»
//   → «Ginebra Tanqueray: pesa menos que la botella vacía (420 g).»
// El código sigue en la bitácora para quien revisa.
export function mensajeHumano(m: string): string {
  let t = m.trim().replace(/^[FB]\d+\s*·\s*/, '');
  t = t.replace(/^Línea \d+ \((.+?)\):\s*/, '$1: ');
  t = t.replace(/^Línea \d+:\s*/, '');
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : m;
}

export const mensajesHumanos = (lista: string[]) => [...new Set(lista.map(mensajeHumano))];
