// npm --prefix web test — el cálculo de public.plan_mpi (supabase/tests/70_plan_mpi).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demandaCoctel, disponibles, planMpi, type Coctel, type DatosPlan, type Mpi } from './plan-mpi.ts';

const P = { reposicion_dias: 1, colchon_dias: 2, cobertura_dias: 7, cobertura_lanzamiento_dias: 5, margen_vida_dias: 1, estimacion_semanas: 4, minimo_cocteles: 10, lote_minimo_fraccion: 0.25 };
const linea = (generico_id: string, nombre: string, usa: number, hay: number, kardex = true) => ({ generico_id, nombre, unidad_base: 'g', usa, hay, kardex });
const coctel = (generico_id: string, nombre: string, ventas_dia: number | null, lineas: Coctel['lineas'], estimacion: Coctel['estimacion'] = null): Coctel =>
  ({ generico_id, nombre, ficha_codigo: null, ventas_dia, vendidos_ventana: null, dias_ventana: 56, estimacion, lineas });
const mpi = (generico_id: string, nombre: string, hay: number, o: Partial<Mpi> = {}): Mpi => ({
  generico_id, nombre, unidad_base: 'g', hay, kardex: true, ficha_id: 'f-' + generico_id, ficha_codigo: '#' + generico_id,
  neto_esperado: 1000, vida_util_dias: null, reposicion_dias: null, colchon_dias: null, cobertura_dias: null, lote_minimo: null, lineas: [], ...o,
});
const datos = (cocteles: Coctel[], mpis: Mpi[]): DatosPlan => ({ parametros: P, ventas: { hasta: '2026-11-06', desde: '2026-09-12', ventana_dias: 56 }, cocteles, mpis });
const fila = (d: DatosPlan, nombre: string) => planMpi(d).filas.find((f) => f.nombre === nombre)!;

test('mínimo = consumo × (reposición + colchón); máximo = consumo × cobertura', () => {
  // 10 cócteles/día × 10 g = 100 g/día → mínimo 300, máximo 700
  const f = fila(datos([coctel('k', 'Mojito', 10, [linea('s', 'Sirope', 10, 250)])], [mpi('s', 'Sirope', 250)]), 'Sirope');
  assert.equal(f.consumoDia, 100);
  assert.equal(f.minimo, 300);
  assert.equal(f.maximo, 700);
  assert.equal(f.bajoMinimo, true);
  assert.equal(f.preparar, 450);       // hasta el máximo
  assert.equal(f.tandas, 0.45);
  assert.equal(f.coberturaDias, 2.5);
  assert.equal(f.vaTarde, false);      // alcanza para 2,5 días y reponer toma 1
});

test('una MPI compartida suma el consumo de todos los cócteles', () => {
  const d = datos([coctel('a', 'A', 4, [linea('s', 'Sirope', 30, 0)]), coctel('b', 'B', 2, [linea('s', 'Sirope', 60, 0)])], [mpi('s', 'Sirope', 0)]);
  assert.equal(fila(d, 'Sirope').consumoDia, 240);
});

test('días propios de la MPI: el súper limón tarda más en reponerse', () => {
  const d = datos([coctel('k', 'Margarita', 10, [linea('l', 'Súper limón', 25, 2000)])], [mpi('l', 'Súper limón', 2000, { reposicion_dias: 3, colchon_dias: 2, cobertura_dias: 15 })]);
  const f = fila(d, 'Súper limón');
  assert.equal(f.minimo, 1250);
  assert.equal(f.maximo, 3750);
  assert.equal(f.bajoMinimo, false);
  assert.equal(f.preparar, 0);
});

test('el máximo no pasa de la vida útil menos el margen', () => {
  const d = datos([coctel('k', 'Margarita', 10, [linea('l', 'Limón', 25, 0)])], [mpi('l', 'Limón', 0, { vida_util_dias: 3, cobertura_dias: 15 })]);
  const f = fila(d, 'Limón');
  assert.equal(f.maximo, 500);         // 250 g/día × (3 − 1)
  assert.equal(f.recortadoPorVida, true);
  assert.equal(f.minimo, 500);         // 250 × 3 no cabe: queda en el tope
  assert.equal(f.vidaNoAlcanza, true);
  assert.equal(f.vaTarde, true);
});

test('los ajustes sin guardar cambian el cálculo', () => {
  const d = datos([coctel('k', 'Mojito', 10, [linea('s', 'Sirope', 10, 250)])], [mpi('s', 'Sirope', 250)]);
  assert.equal(planMpi(d, { s: { cobertura: 3 } }).filas[0].maximo, 300);
});

test('subproceso: lo que se gasta de una MPI gasta las de su ficha', () => {
  // mango: 100 g/día; su tanda de 1.000 g lleva 200 g de sirope simple → 20 g/día de simple
  const d = datos([coctel('k', 'Stella', 10, [linea('m', 'Sirope mango', 10, 0)])],
    [mpi('m', 'Sirope mango', 0, { lineas: [{ generico_id: 's', base: 200 }] }), mpi('s', 'Sirope simple', 0)]);
  const s = fila(d, 'Sirope simple');
  assert.equal(s.consumoDia, 20);
  // preparar 700 g de mango pide 140 g de simple, más su propio máximo (140) → 280
  assert.equal(fila(d, 'Sirope mango').preparar, 700);
  assert.equal(s.preparar, 280);
  assert.deepEqual(s.subprocesoDe, ['Sirope mango']);
});

test('cóctel nuevo sin datos: su MPI exclusiva queda con par fijo de 10', () => {
  const d = datos([coctel('k', 'Sour Café', 0, [linea('e', 'Espuma de café', 20, 0, false)])], [mpi('e', 'Espuma de café', 0, { kardex: false })]);
  const f = fila(d, 'Espuma de café');
  assert.equal(f.fuente, 'par');
  assert.equal(f.minimo, 200);
  assert.equal(f.preparar, 250);       // ¼ de la tanda de 1.000 g: no se prepara menos
  assert.equal(f.sinRegistro, true);
  assert.equal(f.vaTarde, false);      // sin registro no es urgencia
});

test('lote mínimo: no se prepara menos de ¼ de tanda, o del propio', () => {
  // 1 cóctel/día × 5 g: mínimo 15, máximo 35 → faltan 35, pero el lote mínimo es 250
  const d = datos([coctel('k', 'Jamaitini', 1, [linea('j', 'Sirope Jamaica', 5, 0)])], [mpi('j', 'Sirope Jamaica', 0, { vida_util_dias: 14 })]);
  const f = fila(d, 'Sirope Jamaica');
  assert.equal(f.preparar, 250);
  assert.equal(f.loteSobraVida, true); // 250 g son 50 días de consumo y dura 14
  assert.equal(planMpi(d, { j: { lote: 40 } }).filas[0].preparar, 40);
  assert.equal(planMpi(d, { j: { lote: 40 } }).filas[0].propios, true);
});

test('una MPI registrada en cero sí va tarde', () => {
  const f = fila(datos([coctel('k', 'Mojito', 10, [linea('s', 'Sirope', 10, 0)])], [mpi('s', 'Sirope', 0)]), 'Sirope');
  assert.equal(f.vaTarde, true);
  assert.equal(f.sinRegistro, false);
});

test('cóctel sin datos que comparte MPI no cambia el consumo de los demás', () => {
  const d = datos([coctel('a', 'Mojito', 10, [linea('s', 'Sirope', 10, 0)]), coctel('b', 'Nuevo', 0, [linea('s', 'Sirope', 50, 0)])], [mpi('s', 'Sirope', 0)]);
  const f = fila(d, 'Sirope');
  assert.equal(f.fuente, 'ventas');
  assert.equal(f.consumoDia, 100);
});

test('estimación como otro cóctel, sin ventas reales todavía', () => {
  const analogo = coctel('a', 'Stella Di Mango', 8, []);
  const nuevo = coctel('n', 'Stella Nueva', 0, [], { analogo_id: 'a', analogo: 'Stella Di Mango', ventas_semana: null, desde: '2026-12-01', vendidos: 0, dias_datos: 0 });
  const dm = demandaCoctel(nuevo, new Map([['a', analogo], ['n', nuevo]]), P);
  assert.equal(dm.fuente, 'estimado');
  assert.equal(dm.dia, 8);
});

test('la estimación se mezcla con lo real: 2 de 4 semanas pesa la mitad', () => {
  // estimado 70/semana = 10/día; real 14 días con 56 vendidos = 4/día → 0,5 × 4 + 0,5 × 10 = 7
  const c = coctel('n', 'Nuevo', 0, [], { analogo_id: null, analogo: null, ventas_semana: 70, desde: '2026-11-01', vendidos: 56, dias_datos: 14 });
  const dm = demandaCoctel(c, new Map(), P);
  assert.equal(dm.fuente, 'mezcla');
  assert.equal(dm.pesoReal, 0.5);
  assert.equal(dm.dia, 7);
});

test('después de 4 semanas manda lo real', () => {
  const c = coctel('n', 'Nuevo', 3, [], { analogo_id: null, analogo: null, ventas_semana: 70, desde: '2026-10-01', vendidos: 84, dias_datos: 28 });
  const dm = demandaCoctel(c, new Map(), P);
  assert.equal(dm.fuente, 'ventas');
  assert.equal(dm.dia, 3);
});

test('mientras es estimada, la cobertura se acorta a la de lanzamiento', () => {
  const c = coctel('n', 'Nuevo', 0, [linea('s', 'Sirope', 10, 0)], { analogo_id: null, analogo: null, ventas_semana: 70, desde: '2026-12-01', vendidos: 0, dias_datos: 0 });
  const f = fila(datos([c], [mpi('s', 'Sirope', 0)]), 'Sirope');
  assert.equal(f.fuente, 'estimado');
  assert.equal(f.dias.cobertura, 5);
  assert.equal(f.maximo, 500);
});

test('cócteles disponibles con lo que hay', () => {
  const c = coctel('k', 'Mocktail', 1, [linea('m', 'Sirope mango', 60, 60), linea('l', 'Limón', 30, 900), linea('e', 'Espuma', 5, 0, false)]);
  assert.deepEqual(disponibles(c), { cantidad: 1, limita: 'Sirope mango', sinDato: ['Espuma'] });
});
