-- El plan de MPI parte de los conteos: frecuencia, consumo real, merma y existencia desde el conteo.
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);
\ir fixtures.inc

-- frecuencia: MPI y botellas del bar cada semana, todo lo demás cada 15 días (la clase ABC ya no manda)
select is(privado.dias_entre_conteos(null, 'MPI', 'BAR', 'MPI'), 7, 'las MPI se cuentan cada semana');
select is(privado.dias_entre_conteos('C', 'MPI', 'COCINA', 'MPI'), 7, 'también las de cocina');
select is(privado.dias_entre_conteos('C', 'LICOR', 'BAR', 'MPe'), 7, 'las botellas del bar cada semana');
select is(privado.dias_entre_conteos('A', 'FRUVER', 'BAR', 'MPe'), 15, 'lo demás cada 15 días, aunque sea clase A');
select is(privado.dias_entre_conteos('C', 'INSUMO_SECO', 'COCINA', 'MPe'), 15, 'y la clase C ya no espera 30');

-- Gin Sour lleva 60 g de Sirope Simple
insert into public.fichas (id, codigo, generico_id, neto_esperado, vigente_desde) values
  ('f7200000-0000-0000-0000-000000000001', 'C99', 'b0000000-0000-0000-0000-000000000007', 1, privado.hoy() - 60);
insert into public.ficha_lineas (ficha_id, linea, generico_id, cantidad, unidad) values
  ('f7200000-0000-0000-0000-000000000001', 1, 'b0000000-0000-0000-0000-000000000004', 60, 'g');

-- Historia del sirope:
--   hoy−14 conteo inicial 1.000 g · hoy−10 se producen 500 g · hoy−7 conteo: 600 g (faltan 900)
--   hoy−5  se producen 400 g
-- Ventas por día (Odoo cargado hasta hoy−3): 2 Gin Sour diarios de hoy−13 a hoy−3
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
select privado.aplicar_conteo(true, 'BAR_BARRA', privado.hoy() - 14, 'a0000000-0000-0000-0000-000000000001', null,
  jsonb_build_array(jsonb_build_object('n', 1, 'producto_id', 'c0000000-0000-0000-0000-000000000004', 'contada', 1000, 'saldo', 0)), null);
select privado.registrar_movimiento('ENTRADA_PRODUCCION', 'c0000000-0000-0000-0000-000000000004', 'BAR_BARRA', 500, privado.hoy() - 10, 1, 'LOTE', null);
select privado.aplicar_conteo(false, 'BAR_BARRA', privado.hoy() - 7, 'a0000000-0000-0000-0000-000000000001', null,
  jsonb_build_array(jsonb_build_object('n', 1, 'producto_id', 'c0000000-0000-0000-0000-000000000004', 'contada', 600, 'saldo', 1500)), null);
select privado.registrar_movimiento('ENTRADA_PRODUCCION', 'c0000000-0000-0000-0000-000000000004', 'BAR_BARRA', 400, privado.hoy() - 5, 1, 'LOTE', null);

insert into public.ventas_cargas (id, formato, huella, desde, hasta, por_dia, lineas, unidades, total_odoo)
values ('e7200000-0000-0000-0000-000000000001', 'TABLA_DINAMICA', 'h-prueba-72', privado.hoy() - 13, privado.hoy() - 3, true, 11, 22, 550000);
insert into public.equivalencias_odoo (clave, nombre_odoo, tipo) values ('N:gin sour', 'GIN SOUR', 'PRODUCTO');
insert into public.equivalencia_partes (clave, generico_id) values ('N:gin sour', 'b0000000-0000-0000-0000-000000000007');
insert into public.ventas_lineas (carga_id, fecha, nombre_odoo, clave, cantidad, valor_neto)
select 'e7200000-0000-0000-0000-000000000001', d::date, 'GIN SOUR', 'N:gin sour', 2, 50000
  from generate_series(privado.hoy() - 13, privado.hoy() - 3, interval '1 day') d;

select is(privado.ventas_entre('b0000000-0000-0000-0000-000000000007', privado.hoy() - 6, privado.hoy() - 3), 8::numeric,
          'ventas entre dos fechas: 4 días × 2');
select is(privado.teorico_mpi('b0000000-0000-0000-0000-000000000004', privado.hoy() - 6, privado.hoy() - 3), 480::numeric,
          'lo que gastaron esas ventas según la ficha: 8 × 60 g');

select pg_temp.como('a0000000-0000-0000-0000-000000000003');   -- auxiliar de bar
create temp table s as select x from jsonb_array_elements(public.plan_mpi('BAR') -> 'mpis') x where x ->> 'nombre' = 'Sirope Simple';

select is((select x ->> 'conteo_fecha' from s), (privado.hoy() - 7)::text, 'trae la fecha del último conteo');
select is((select (x ->> 'hay_kardex')::numeric from s), 1000::numeric, 'el kardex: lo contado + lo producido después');
select is((select (x ->> 'vendido_desde')::numeric from s), 480::numeric, 'lo vendido según Odoo después del conteo');
select is((select (x ->> 'dias_sin_ventas')::int from s), 2, 'y los días hasta ayer que Odoo aún no tiene');
select is((select (x -> 'real' ->> 'consumo')::numeric from s), 900::numeric, 'consumo real entre conteos: 1.000 + 500 − 600');
select is((select (x -> 'real' ->> 'dias')::int from s), 7, 'en 7 días');
select is((select (x -> 'real' ->> 'vendido')::numeric from s), 840::numeric, 'Odoo explica 840 g en ese tramo (14 × 60)');
select is((select (x -> 'real' ->> 'faltante')::numeric from s), 900::numeric, 'y el conteo encontró 900 de menos: 60 g de merma');

select * from finish();
rollback;
