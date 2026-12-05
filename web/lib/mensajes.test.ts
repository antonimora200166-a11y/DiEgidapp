import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mensajeHumano, mensajesHumanos } from './mensajes.ts';

test('quita el código y el número de línea, deja el producto', () => {
  assert.equal(mensajeHumano('F6 · Línea 3 (Ginebra Tanqueray): pesa menos que la botella vacía (420 g).'),
    'Ginebra Tanqueray: pesa menos que la botella vacía (420 g).');
  assert.equal(mensajeHumano('F5 · Línea 2: producto inexistente o que no se inventaría.'), 'Producto inexistente o que no se inventaría.');
  assert.equal(mensajeHumano('F11 · Esta zona ya tiene un conteo esperando aprobación (PEN-BAR_BODEGA-20261205-001).'),
    'Esta zona ya tiene un conteo esperando aprobación (PEN-BAR_BODEGA-20261205-001).');
});

test('respeta los paréntesis dentro del nombre y los mensajes sin código', () => {
  assert.equal(mensajeHumano('F8 · Línea 1 (Ron (añejo)): no tiene tara registrada.'), 'Ron (añejo): no tiene tara registrada.');
  assert.equal(mensajeHumano('Fecha de hace 70 días.'), 'Fecha de hace 70 días.');
});

test('no repite mensajes iguales', () => {
  assert.deepEqual(mensajesHumanos(['F1 · Falta el responsable.', 'F1 · Falta el responsable.']), ['Falta el responsable.']);
});
