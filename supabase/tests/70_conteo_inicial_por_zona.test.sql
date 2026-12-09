-- El conteo inicial se abre por zona: que el producto ya tenga kardex en la bodega no impide
-- abrir su saldo en la barra (caso real del 08/12/2026: bodega de bar aprobada antes que los exhibidores).
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);
\ir fixtures.inc

insert into public.costos_referencia (producto_id, costo_unitario_base, fuente)
values ('c0000000-0000-0000-0000-000000000001', 200, 'PRUEBA');   -- Tanqueray: $200 por ml

create or replace function pg_temp.inicial(p_ubic text, p_ml numeric, p_modo text) returns jsonb language sql as $$
  select public.registrar_conteo(jsonb_build_object('ubicacion', p_ubic, 'fecha', privado.hoy()::text,
    'responsable_id', 'a0000000-0000-0000-0000-000000000002', 'inicial', true, 'modo', p_modo,
    'lineas', jsonb_build_array(jsonb_build_object('producto_id', 'c0000000-0000-0000-0000-000000000001', 'cantidad', p_ml))))
$$;
create or replace function pg_temp.saldo(p_ubic text) returns numeric language sql as $$
  select cantidad from public.existencias where producto_id = 'c0000000-0000-0000-0000-000000000001' and ubicacion = p_ubic
$$;

-- 1 · el jefe de bar envía el inicial de la barra: queda por aprobar
select pg_temp.como('a0000000-0000-0000-0000-000000000002');
create temp table pen as select pg_temp.inicial('BAR_BARRA', 1400, 'POR_APROBAR') as r;
select ok((select (r ->> 'por_aprobar')::boolean from pen), 'el inicial de la barra queda por aprobar');

-- 2 · antes de aprobarlo, administración abre la bodega con el mismo producto y entra una compra a $300
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
select ok((pg_temp.inicial('BAR_BODEGA', 700, 'APLICAR') ->> 'ok')::boolean, 'la bodega abre el kardex de la Tanqueray');
select privado.registrar_movimiento('ENTRADA_COMPRA', 'c0000000-0000-0000-0000-000000000001', 'BAR_BODEGA', 700, privado.hoy(), 300, 'PRUEBA');
-- promedio: (700 × 200 + 700 × 300) / 1.400 = 250

-- 3 · la hoja de la barra la sigue mostrando sin kardex (va en su inicial); la de la bodega, con kardex
select is((select tiene_kardex from public.hoja_conteo('BAR_BARRA') where producto_id = 'c0000000-0000-0000-0000-000000000001'), false,
          'en la barra no tiene historia: entra en el conteo inicial de la barra');
select is((select tiene_kardex from public.hoja_conteo('BAR_BODEGA') where producto_id = 'c0000000-0000-0000-0000-000000000001'), true,
          'en la bodega ya tiene kardex');

-- 4 · aprobar el inicial de la barra ya no da F9
create temp table ap as select public.resolver_conteo(jsonb_build_object('id', (select (r ->> 'id')::uuid from pen), 'decision', 'APROBAR')) as r;
select ok((select (r ->> 'ok')::boolean from ap), 'se aprueba aunque el producto tenga kardex en otra zona');
select is(pg_temp.saldo('BAR_BARRA'), 1400::numeric, 'la barra abre con lo contado');
select is(pg_temp.saldo('BAR_BODEGA'), 1400::numeric, 'la bodega no cambia');
select is((select round(costo_promedio, 4) from public.costos_producto where producto_id = 'c0000000-0000-0000-0000-000000000001'), 250::numeric,
          'el saldo inicial entra al promedio vigente: el promedio no se mueve');

-- 5 · un segundo inicial en una zona que ya tiene historia sí se rechaza, al enviar y al aprobar
select ok((pg_temp.inicial('BAR_BARRA', 700, 'APLICAR') -> 'fatales' ->> 0) like 'F9 ·%ya tiene kardex en esta zona%',
          'F9 al enviar: la barra ya tiene kardex de ese producto');
select pg_temp.como('a0000000-0000-0000-0000-000000000002');
create temp table pen2 as select pg_temp.inicial('BAR_BODEGA', 700, 'POR_APROBAR') as r;
-- (no llega a quedar por aprobar: F9 al enviar también en la bodega)
select ok((select r -> 'fatales' ->> 0 from pen2) like 'F9 ·%ya tiene kardex en esta zona%', 'F9 al enviar en la bodega');

select * from finish();
rollback;
