-- Tara de un producto que se cuenta en gramos (un tarro de azúcar, Tajín, canela…): se registra sin
-- densidad y el conteo resta el tarro al peso.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);
\ir fixtures.inc

select pg_temp.como('a0000000-0000-0000-0000-000000000003');  -- aux de bar
create temp table t1 as select public.registrar_tara(jsonb_build_object(
  'producto_id', 'c0000000-0000-0000-0000-000000000002', 'modo', 'VACIA', 'peso_g', 120)) as r;
select ok((select (r ->> 'ok')::boolean from t1), 'registra la tara de un producto en gramos');
select is((select array[tara_g::text, coalesce(densidad_g_ml::text, 'sin densidad'), densidad_estimada::text]
             from public.taras where producto_id = 'c0000000-0000-0000-0000-000000000002'),
          array['120', 'sin densidad', 'false'], 'tara 120 g, sin densidad y sin marca de estimada');

-- con la tara, el tarro se pesa en el conteo: 520 g − 120 g = 400 g
create temp table c1 as select public.registrar_conteo(jsonb_build_object('ubicacion', 'BAR_BODEGA', 'fecha', privado.hoy()::text,
  'responsable_id', 'a0000000-0000-0000-0000-000000000003', 'inicial', false,
  'lineas', jsonb_build_array(jsonb_build_object('producto_id', 'c0000000-0000-0000-0000-000000000002',
                                                 'peso_bruto_g', 520, 'recontado', true)))) as r;
select ok((select (r ->> 'ok')::boolean from c1), 'el conteo con peso se acepta');
select is((select cl.cantidad_contada from public.conteo_lineas cl where cl.conteo_id = (select (r ->> 'id')::uuid from c1)),
          400::numeric, 'el conteo resta el tarro: 400 g');

select * from finish();
rollback;
