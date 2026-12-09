-- Mínimo y máximo de cada MPI según las ventas; estimación de cócteles nuevos.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);
\ir fixtures.inc

-- Gin Sour: 60 g de Sirope Simple + 30 g de Limonada base + ginebra (MPe: no cuenta)
-- Limonada base (tanda de 1.000 g): lleva 200 g de Sirope Simple (subproceso)
-- Mojito Nuevo: 30 g de Sirope Simple, sin ventas
insert into public.genericos (id, codigo, nombre, tipo, categoria, area, unidad_base) values
  ('b7000000-0000-0000-0000-000000000001', 'BAR_COC_C98', 'Mojito Nuevo', 'BEBIDA', 'COCTEL', 'BAR', 'und');
insert into public.fichas (id, codigo, generico_id, neto_esperado, vigente_desde) values
  ('f7000000-0000-0000-0000-000000000001', 'C99', 'b0000000-0000-0000-0000-000000000007', 1, privado.hoy() - 1),
  ('f7000000-0000-0000-0000-000000000002', '#99', 'b0000000-0000-0000-0000-000000000008', 1000, privado.hoy() - 1),
  ('f7000000-0000-0000-0000-000000000003', 'C98', 'b7000000-0000-0000-0000-000000000001', 1, privado.hoy() - 1);
insert into public.ficha_lineas (ficha_id, linea, generico_id, cantidad, unidad) values
  ('f7000000-0000-0000-0000-000000000001', 1, 'b0000000-0000-0000-0000-000000000001', 45, 'ml'),
  ('f7000000-0000-0000-0000-000000000001', 2, 'b0000000-0000-0000-0000-000000000004', 60, 'g'),
  ('f7000000-0000-0000-0000-000000000001', 3, 'b0000000-0000-0000-0000-000000000008', 30, 'g'),
  ('f7000000-0000-0000-0000-000000000002', 1, 'b0000000-0000-0000-0000-000000000004', 200, 'g'),
  ('f7000000-0000-0000-0000-000000000003', 1, 'b0000000-0000-0000-0000-000000000004', 30, 'g');
insert into public.ficha_almacenamientos (ficha_id, conservacion, vida_util_dias) values
  ('f7000000-0000-0000-0000-000000000002', 'Refrigerado', 3);

-- 150 g de sirope en la barra; la limonada base nunca ha pasado por el kardex
select privado.registrar_movimiento('ENTRADA_COMPRA', 'c0000000-0000-0000-0000-000000000004', 'BAR_BARRA', 150, privado.hoy() - 1, 1, 'RECEPCION', null);

-- ventas: un PDF de 10 días con 40 Gin Sour (4 por día), sin detalle por día
insert into public.ventas_cargas (id, formato, huella, desde, hasta, por_dia, lineas, unidades, total_odoo)
values ('e7000000-0000-0000-0000-000000000001', 'DETALLE_PDF', 'h-prueba-70', privado.hoy() - 10, privado.hoy() - 1, false, 1, 40, 1000000);
insert into public.equivalencias_odoo (clave, nombre_odoo, tipo) values ('N:gin sour', 'GIN SOUR', 'PRODUCTO');
insert into public.equivalencia_partes (clave, generico_id) values ('N:gin sour', 'b0000000-0000-0000-0000-000000000007');
insert into public.ventas_lineas (carga_id, nombre_odoo, clave, cantidad, valor_neto)
values ('e7000000-0000-0000-0000-000000000001', 'GIN SOUR', 'N:gin sour', 40, 1000000);

select is((select unidades from privado.ventas_de('b0000000-0000-0000-0000-000000000007', privado.hoy() - 5)), 20::numeric,
          'una carga sin detalle por día se reparte: 5 de 10 días = 20 de 40');
select is((select dias from privado.ventas_de('b0000000-0000-0000-0000-000000000007', privado.hoy() - 5)), 5, 'y cuenta los días con datos');

select pg_temp.como('a0000000-0000-0000-0000-000000000003');   -- auxiliar de bar: lo ve
create temp table d as select public.plan_mpi('BAR') as r;
create temp table c as select x from d, jsonb_array_elements(r -> 'cocteles') x;
create temp table m as select x from d, jsonb_array_elements(r -> 'mpis') x;

select is((select (r -> 'parametros' ->> 'cobertura_dias')::numeric from d), 7::numeric, 'trae los parámetros');
select is((select (x ->> 'ventas_dia')::numeric from c where x ->> 'nombre' = 'Gin Sour'), 4::numeric, 'Gin Sour vende 4 por día');
select is((select x ->> 'ventas_dia' from c where x ->> 'nombre' = 'Mojito Nuevo'), '0.000', 'el cóctel nuevo no tiene ventas');
select is((select jsonb_array_length(x -> 'lineas') from c where x ->> 'nombre' = 'Gin Sour'), 2, 'solo cuentan las MPI de la ficha');
select is((select (x ->> 'hay')::numeric from m where x ->> 'nombre' = 'Sirope Simple'), 150::numeric, 'trae el saldo de cada MPI');
select is((select x ->> 'kardex' from m where x ->> 'nombre' = 'Limonada base'), 'false', 'y si alguna vez pasó por el kardex');
select is((select (x ->> 'vida_util_dias')::int from m where x ->> 'nombre' = 'Limonada base'), 3, 'la vida útil sale de la ficha');
select is((select x -> 'lineas' -> 0 ->> 'base' from m where x ->> 'nombre' = 'Limonada base'), '200.00', 'y los subprocesos por tanda');

-- el auxiliar no cambia nada
select throws_like($$ select public.fijar_reposicion_mpi('b0000000-0000-0000-0000-000000000004', 2, 1, 10) $$, '%Sin permiso%', 'el auxiliar no cambia los días');

select pg_temp.como('a0000000-0000-0000-0000-000000000002');   -- jefe de bar
select is((public.fijar_reposicion_mpi('b0000000-0000-0000-0000-000000000004', 2, 1, 10) ->> 'ok'), 'true', 'el jefe de bar fija los días de una MPI');
select is((select (y ->> 'cobertura_dias')::numeric from jsonb_array_elements(public.plan_mpi('BAR') -> 'mpis') y
            where y ->> 'nombre' = 'Sirope Simple'), 10::numeric, 'y salen en el plan');
select is((public.fijar_reposicion_mpi('b0000000-0000-0000-0000-000000000004', 0, 1, 10) ->> 'ok'), 'false', 'la reposición debe ser mayor que cero');
select is((public.fijar_reposicion_mpi('b0000000-0000-0000-0000-000000000001', 1, 1, 10) ->> 'ok'), 'false', 'solo las MPI tienen días');
select is((public.fijar_reposicion_mpi('b0000000-0000-0000-0000-000000000004', null, null, null, 250) ->> 'ok'), 'true', 'el lote mínimo se guarda solo');
select is((select lote_minimo from public.mpi_reposicion), 250::numeric, 'en la unidad base');
select is((public.fijar_reposicion_mpi('b0000000-0000-0000-0000-000000000004', null, null, null) ->> 'ok'), 'true', 'vacío vuelve a los parámetros');
select is((select count(*)::int from public.mpi_reposicion), 0, 'y borra la fila');

select is((public.fijar_estimacion_coctel('b7000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000007', null, privado.hoy() - 3) ->> 'ok'), 'true',
          'el cóctel nuevo se estima como otro');
select is((select x -> 'estimacion' ->> 'analogo' from jsonb_array_elements(public.plan_mpi('BAR') -> 'cocteles') x where x ->> 'nombre' = 'Mojito Nuevo'),
          'Gin Sour', 'la estimación sale en el plan con el cóctel parecido');
select is((select (x -> 'estimacion' ->> 'dias_datos')::int from jsonb_array_elements(public.plan_mpi('BAR') -> 'cocteles') x where x ->> 'nombre' = 'Mojito Nuevo'),
          3, 'y los días de ventas reales desde que entró a la carta');
select is((public.fijar_estimacion_coctel('b7000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000007', 5) ->> 'ok'), 'false',
          'cóctel parecido o ventas por semana, no los dos');

select pg_temp.como('a0000000-0000-0000-0000-000000000005');   -- chef: no opera el bar
select throws_like($$ select public.plan_mpi('BAR') $$, '%Sin permiso%', 'quien no opera el área no lo ve');

select * from finish();
rollback;
