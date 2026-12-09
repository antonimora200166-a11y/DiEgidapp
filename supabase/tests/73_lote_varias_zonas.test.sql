-- Un lote repartido en varias zonas: cada parte entra al kardex en su zona, con su conservación y
-- su vencimiento; las partes deben sumar el neto; sin destinos[] todo sigue como antes.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);
\ir fixtures.inc

select privado.registrar_movimiento('SALDO_INICIAL', 'c0000000-0000-0000-0000-000000000003', 'BAR_BODEGA', 40000, privado.hoy(), 5, 'CONTEO', null);

insert into public.fichas (id, codigo, generico_id, neto_esperado) values ('e0000000-0000-0000-0000-000000000801', '#1', 'b0000000-0000-0000-0000-000000000008', 5000);
insert into public.ficha_lineas (ficha_id, linea, generico_id, cantidad, unidad) values
  ('e0000000-0000-0000-0000-000000000801', 1, 'b0000000-0000-0000-0000-000000000003', 10000, 'g');
insert into public.ficha_almacenamientos (ficha_id, conservacion, vida_util_dias) values
  ('e0000000-0000-0000-0000-000000000801', 'Refrigerado', 3), ('e0000000-0000-0000-0000-000000000801', 'Congelado', 90);

select pg_temp.como('a0000000-0000-0000-0000-000000000003');  -- aux de bar
create or replace function pg_temp.lote(p_extra jsonb) returns jsonb language sql as $$
  select public.registrar_lote(jsonb_build_object(
    'area', 'BAR', 'fecha', privado.hoy()::text, 'producto_id', 'c0000000-0000-0000-0000-000000000008',
    'ficha_id', 'e0000000-0000-0000-0000-000000000801', 'responsable_id', 'a0000000-0000-0000-0000-000000000002',
    'neto_g', 5000,
    'consumos', jsonb_build_array(jsonb_build_object('producto_id', 'c0000000-0000-0000-0000-000000000003', 'gramos', 9000, 'ubicacion', 'BAR_BODEGA'))) || p_extra)
$$;

-- validaciones del reparto
select ok((pg_temp.lote('{"destinos": [{"ubicacion": "BAR_BARRA", "neto_g": 1000, "conservacion": "Refrigerado"},
                                       {"ubicacion": "BAR_BODEGA", "neto_g": 3000, "conservacion": "Congelado"}]}') -> 'fatales')::text
          like '%Las partes suman 4.000 g y el neto es 5.000 g%', 'las partes deben sumar el neto');
select ok((pg_temp.lote('{"destinos": [{"ubicacion": "BAR_BARRA", "neto_g": 1000}, {"ubicacion": "BAR_BARRA", "neto_g": 4000}]}') -> 'fatales')::text
          like '%está dos veces en el reparto%', 'una zona no se repite');
select ok((pg_temp.lote('{"destinos": [{"ubicacion": "BAR_BARRA", "neto_g": 5000}, {"ubicacion": "BAR_BODEGA"}]}') -> 'fatales')::text
          like '%Parte 2 (Bodega de bar): escriba cuántos gramos%', 'cada parte lleva su peso');
select ok((pg_temp.lote('{"destinos": [{"ubicacion": "BAR_BARRA", "neto_g": 1000}, {"ubicacion": "COC_BODEGA", "neto_g": 4000}]}') -> 'fatales')::text
          like '%«COC_BODEGA»%no existe en BAR%', 'las zonas son del área del lote');

-- 1.000 g refrigerados en la barra y 4.000 g congelados en la bodega
create temp table l as select pg_temp.lote('{"destinos": [{"ubicacion": "BAR_BARRA", "neto_g": 1000, "conservacion": "Refrigerado"},
                                                          {"ubicacion": "BAR_BODEGA", "neto_g": 4000, "conservacion": "Congelado"}]}') as r;
select is((select (r ->> 'ok')::boolean from l), true, 'lote repartido guardado');
select is((select array_agg((m.ubicacion, m.cantidad)::text order by m.id) from public.movimientos m
            where m.documento_id = (select (r ->> 'id')::uuid from l) and m.cantidad > 0),
          array['(BAR_BARRA,1000)', '(BAR_BODEGA,4000)'], 'una entrada al kardex por zona');
select is((select cantidad from public.existencias where producto_id = 'c0000000-0000-0000-0000-000000000008' and ubicacion = 'BAR_BARRA'),
          1000::numeric, 'la barra tiene 1.000 g');
select is((select cantidad from public.existencias where producto_id = 'c0000000-0000-0000-0000-000000000008' and ubicacion = 'BAR_BODEGA'),
          4000::numeric, 'la bodega tiene 4.000 g');
select is((select (ubicacion, conservacion, vence)::text from public.lotes_produccion where id = (select (r ->> 'id')::uuid from l)),
          ('BAR_BARRA', 'Refrigerado', privado.hoy() + 3)::text, 'el lote: primera zona y el vencimiento más próximo');
select is((select array_agg((d.ubicacion, d.conservacion, d.vence)::text order by d.linea) from public.lote_destinos d where d.lote_id = (select (r ->> 'id')::uuid from l)),
          array[('BAR_BARRA', 'Refrigerado', privado.hoy() + 3)::text, ('BAR_BODEGA', 'Congelado', privado.hoy() + 90)::text], 'cada parte con su vencimiento');
select is((select array_agg((p.ubicacion, p.vence)::text order by p.movimiento_id) from public.partidas p where p.origen_tipo = 'LOTE' and p.origen_doc = (select (r ->> 'id')::uuid from l)),
          array[('BAR_BARRA', privado.hoy() + 3)::text, ('BAR_BODEGA', privado.hoy() + 90)::text], 'la trazabilidad vence por zona');
select is((select jsonb_array_length(r -> 'destinos') from l), 2, 'el resultado trae las dos partes');

-- reparto en tercios: la última parte se lleva el redondeo y el total cuadra exacto
create temp table l3 as select pg_temp.lote('{"neto_g": 3000, "destinos": [{"ubicacion": "BAR_BARRA", "neto_g": 1000}, {"ubicacion": "BAR_BODEGA", "neto_g": 2000}]}') as r;
select is((select sum(m.cantidad) from public.movimientos m where m.documento_id = (select (r ->> 'id')::uuid from l3) and m.cantidad > 0),
          3000::numeric, 'las entradas suman el neto');

-- sin destinos[]: como antes, una sola parte
create temp table l1 as select pg_temp.lote('{"ubicacion_destino": "BAR_BARRA", "conservacion": "Congelado"}') as r;
select is((select array_agg((d.ubicacion, d.cantidad_base, d.vence)::text) from public.lote_destinos d where d.lote_id = (select (r ->> 'id')::uuid from l1)),
          array[('BAR_BARRA', 5000::numeric, privado.hoy() + 90)::text], 'sin reparto: una parte con todo');

select * from finish();
rollback;
