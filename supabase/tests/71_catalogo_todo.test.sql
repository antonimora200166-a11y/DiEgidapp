-- Catálogo con todo: genéricos sin presentación y contadores (public.catalogo_resumen).
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);
\ir fixtures.inc

create or replace function pg_temp.n(p jsonb) returns bigint language sql as $$
  select coalesce(max(total), 0) from public.catalogo_filtrado(p, 'nombre', null, 500, 0)
$$;
create or replace function pg_temp.r(p jsonb, c text) returns bigint language sql as $$
  select coalesce((select n from public.catalogo_resumen(p) where clave = c), 0)
$$;
-- un MPe sin presentación, uno unido a otro y uno inactivo
insert into public.genericos (id, codigo, nombre, tipo, categoria, area, unidad_base, activo, unido_en) values
  ('b0000000-0000-0000-0000-000000000091', 'BAR_MPe_0091', 'Maní', 'MPe', 'INSUMO_SECO', 'BAR', 'g', true, null),
  ('b0000000-0000-0000-0000-000000000092', 'BAR_MPe_0092', 'Maní repetido', 'MPe', 'INSUMO_SECO', 'BAR', 'g', false,
   'b0000000-0000-0000-0000-000000000091'),
  ('b0000000-0000-0000-0000-000000000093', 'BAR_MPe_0093', 'Pistacho', 'MPe', 'INSUMO_SECO', 'BAR', 'g', false, null);
update public.productos set estado = 'PROVISIONAL' where id = 'c0000000-0000-0000-0000-000000000006';

select pg_temp.como('a0000000-0000-0000-0000-000000000003');  -- aux de bar

select is(pg_temp.n('{"tipos": ["BEBIDA"]}'), 1::bigint, 'el cóctel sin presentación sale en el catálogo');
select is((select id from public.catalogo_filtrado('{"q": "gin sour"}') limit 1), null::uuid, 'sale sin id de producto');
select is((select generico_id from public.catalogo_filtrado('{"q": "gin sour"}') limit 1),
          'b0000000-0000-0000-0000-000000000007'::uuid, 'pero con su genérico');
select is(pg_temp.n('{"q": "mani"}'), 1::bigint, 'el MPe sin presentación sale; el unido a otro no');
select is(pg_temp.n('{"faltas": ["presentacion"]}'), 1::bigint, 'le falta presentación: solo el MPe (el cóctel no la necesita)');
select is(pg_temp.n('{"faltas": ["factor", "costo", "tara"], "q": "gin sour"}'), 0::bigint,
          'sin presentación no cuenta como falta de factor, costo o tara');
select is(pg_temp.n('{"activos": "todos", "q": "pistacho"}'), 1::bigint, 'el inactivo sin presentación sale con «todos»');

select is(pg_temp.r('{}', 'MPe'), 5::bigint, 'resumen: 5 MPe activos (4 presentaciones y el maní)');
select is(pg_temp.r('{"tipos": ["BEBIDA"]}', 'MPe'), 5::bigint, 'el contador de tipo no mira el filtro de tipo');
select is(pg_temp.r('{}', 'PROVISIONAL'), 1::bigint, 'resumen: provisionales');
select is(pg_temp.r('{}', 'SIN_PRESENTACION'), 1::bigint, 'resumen: sin presentación');
select is(pg_temp.r('{}', 'INACTIVOS'), 1::bigint, 'resumen: inactivos');

select * from finish();
rollback;
