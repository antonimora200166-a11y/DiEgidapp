-- Contar con aprobación de administración, zona bloqueada mientras se cuenta y zonas desde la app.
begin;
create extension if not exists pgtap with schema extensions;
select plan(42);
\ir fixtures.inc

-- azúcar con 5.000 g en la bodega de bar
select privado.registrar_movimiento('ENTRADA_COMPRA', 'c0000000-0000-0000-0000-000000000002', 'BAR_BODEGA', 5000, privado.hoy() - 3, 4, 'RECEPCION', null);

create or replace function pg_temp.contar(p_resp text, p_cant numeric, p_extra jsonb default '{}') returns jsonb language sql as $$
  select public.enviar(gen_random_uuid(), 'registrar_conteo', jsonb_build_object('ubicacion', 'BAR_BODEGA', 'fecha', privado.hoy()::text,
    'responsable_id', p_resp, 'modo', 'APLICAR',
    'lineas', jsonb_build_array(jsonb_build_object('producto_id', 'c0000000-0000-0000-0000-000000000002', 'cantidad', p_cant))) || p_extra)
$$;
create or replace function pg_temp.saldo() returns numeric language sql as $$
  select cantidad from public.existencias where producto_id = 'c0000000-0000-0000-0000-000000000002' and ubicacion = 'BAR_BODEGA'
$$;
create or replace function pg_temp.trasladar(p_cant numeric) returns jsonb language sql as $$
  select public.enviar(gen_random_uuid(), 'registrar_traslado', jsonb_build_object('origen', 'BAR_BODEGA', 'destino', 'BAR_BARRA',
    'fecha', privado.hoy()::text, 'lineas', jsonb_build_array(jsonb_build_object('producto_id', 'c0000000-0000-0000-0000-000000000002', 'cantidad', p_cant))))
$$;

-- ================================================================ sesión y bloqueo
select pg_temp.como('a0000000-0000-0000-0000-000000000003');   -- auxiliar de bar
create temp table s1 as select public.guardar_borrador_conteo('{"ubicacion": "BAR_BODEGA", "borrador": {"normal": {"capturas": {}}}}') as r;
select ok((select (r ->> 'ok')::boolean and (r ->> 'nueva')::boolean from s1), 'el primer borrador abre la sesión de la zona');
select is((select contando_por from public.estado_zonas_conteo() where ubicacion = 'BAR_BODEGA'), 'Aux Bar Prueba', 'la lista de zonas dice quién cuenta');
select is((public.estado_conteo_zona('BAR_BODEGA') -> 'sesion' -> 'borrador' -> 'normal') is not null, true, 'quien cuenta recupera su borrador desde otro equipo');

select pg_temp.como('a0000000-0000-0000-0000-000000000002');   -- jefe de bar
select throws_like($$ select pg_temp.trasladar(100) $$, '%se está contando (Aux Bar Prueba%', 'no se traslada desde una zona que se está contando');
select throws_like($$ select privado.registrar_movimiento('ENTRADA_COMPRA', 'c0000000-0000-0000-0000-000000000002', 'BAR_BODEGA', 10, privado.hoy(), 4, 'RECEPCION', null) $$,
                   '%se está contando%', 'tampoco se recibe en ella');
select ok((public.guardar_borrador_conteo('{"ubicacion": "BAR_BODEGA", "borrador": {}}') -> 'ocupada') is not null, 'otra persona no pisa el borrador: la zona está ocupada');
select is((public.estado_conteo_zona('BAR_BODEGA') -> 'sesion' -> 'borrador'), 'null'::jsonb, 'y no ve el borrador ajeno');
select ok((pg_temp.contar('a0000000-0000-0000-0000-000000000002', 5000) -> 'fatales' ->> 0) like 'F12 ·%', 'ni envía un conteo de esa zona (F12)');
select ok((public.tomar_conteo('BAR_BODEGA') ->> 'ok')::boolean, 'pero puede tomar el conteo');
select is((select responsable_id from public.conteo_sesiones where estado = 'ABIERTA'), 'a0000000-0000-0000-0000-000000000002'::uuid, 'y queda a su nombre');
select ok((public.cancelar_conteo('BAR_BODEGA') ->> 'ok')::boolean, 'quien cuenta cancela');
select ok((pg_temp.trasladar(100) ->> 'ok')::boolean, 'cancelado, la zona se desbloquea');

-- la sesión vencida ya no bloquea
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
select public.guardar_borrador_conteo('{"ubicacion": "BAR_BODEGA", "borrador": {}}');
update public.conteo_sesiones set actualizado_en = now() - interval '7 hours' where estado = 'ABIERTA';
select pg_temp.como('a0000000-0000-0000-0000-000000000002');
select ok((pg_temp.trasladar(100) ->> 'ok')::boolean, 'una sesión sin cambios por más de 6 horas deja de bloquear');
select ok((public.guardar_borrador_conteo('{"ubicacion": "BAR_BODEGA", "borrador": {}}') ->> 'nueva')::boolean, 'y otra persona puede abrir la zona');
select ok((public.cancelar_conteo('BAR_BODEGA') ->> 'ok')::boolean, 'cancela');
-- saldo: 5.000 − 100 − 100 = 4.800

-- ================================================================ conteo por aprobar
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
select public.guardar_borrador_conteo('{"ubicacion": "BAR_BODEGA", "borrador": {"normal": {"capturas": {"x": 1}}}}');
create temp table c1 as select pg_temp.contar('a0000000-0000-0000-0000-000000000003', 4700, '{"lineas": [{"producto_id": "c0000000-0000-0000-0000-000000000002", "cantidad": 4700, "no_hay": false}]}') as r;
select ok((select (r ->> 'ok')::boolean and (r ->> 'por_aprobar')::boolean from c1), 'el conteo del auxiliar queda por aprobar (aunque pida APLICAR)');
select ok((select r ->> 'codigo' from c1) like 'PEN-BAR_BODEGA-%', 'con código PEN-');
select is(pg_temp.saldo(), 4800::numeric, 'el kardex no cambia todavía');
select is((select count(*) from public.conteos), 0::bigint, 'ni hay conteo aplicado');
select is((select estado from public.conteo_sesiones order by iniciado_en desc, actualizado_en desc limit 1), 'CERRADA', 'enviar libera la zona');
select is((select borrador -> 'normal' -> 'capturas' ->> 'x' from public.conteos_por_aprobar), '1', 'guarda el borrador para poder devolverlo');
select ok((pg_temp.contar('a0000000-0000-0000-0000-000000000003', 4700) -> 'fatales' ->> 0) like 'F11 ·%', 'otro conteo de la zona espera al pendiente (F11)');
select ok((public.guardar_borrador_conteo('{"ubicacion": "BAR_BODEGA", "borrador": {}}') ->> 'pendiente') is not null, 'ni se puede abrir la hoja');
select throws_like($$ select public.resolver_conteo(jsonb_build_object('id', (select id from public.conteos_por_aprobar), 'decision', 'APROBAR')) $$,
                   '%Solo administración%', 'el auxiliar no aprueba');

-- después de enviar entra una compra: es real y se respeta
select privado.registrar_movimiento('ENTRADA_COMPRA', 'c0000000-0000-0000-0000-000000000002', 'BAR_BODEGA', 1000, privado.hoy(), 4, 'RECEPCION', null);

select pg_temp.como('a0000000-0000-0000-0000-000000000001');   -- administración
select is((select array[productos, con_diferencia] from public.conteos_por_aprobar_lista()), array[1, 1], 'la bandeja muestra el conteo y cuántas diferencias trae');
select is((public.detalle_conteo_por_aprobar((select id from public.conteos_por_aprobar)) -> 'lineas' -> 0 ->> 'diferencia')::numeric, -100::numeric,
          'la diferencia es contra el kardex al enviar (4.700 − 4.800)');
select ok((public.resolver_conteo(jsonb_build_object('id', (select id from public.conteos_por_aprobar), 'decision', 'RECHAZAR', 'motivo', 'corto')) -> 'fatales' ->> 0) like 'F1 ·%',
          'rechazar pide un motivo de 15 caracteres');
create temp table a1 as select public.resolver_conteo(jsonb_build_object('id', (select id from public.conteos_por_aprobar), 'decision', 'APROBAR')) as r;
select ok((select (r ->> 'ok')::boolean from a1), 'administración aprueba');
select is(pg_temp.saldo(), 5700::numeric, 'se aplica solo la diferencia: 4.800 + 1.000 de la compra − 100 = 5.700');
select is((select array[cantidad_contada, saldo_teorico] from public.conteo_lineas), array[4700, 4800]::numeric[], 'el conteo queda con lo contado y el kardex al enviar');
select is((select estado from public.conteos_por_aprobar), 'APROBADO', 'y el pendiente queda aprobado');
select ok((public.resolver_conteo(jsonb_build_object('id', (select id from public.conteos_por_aprobar), 'decision', 'APROBAR')) -> 'fatales' ->> 0) like 'F2 ·%',
          'no se aprueba dos veces');

-- ================================================================ devolver
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
select public.guardar_borrador_conteo('{"ubicacion": "BAR_BODEGA", "borrador": {"normal": {"capturas": {"y": 2}}}}');
create temp table c2 as select pg_temp.contar('a0000000-0000-0000-0000-000000000003', 5600) as r;
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
select ok((public.resolver_conteo(jsonb_build_object('id', (select (r ->> 'id')::uuid from c2), 'decision', 'DEVOLVER',
           'motivo', 'Recuente la bodega de arriba, faltó un estante')) ->> 'ok')::boolean, 'administración devuelve el conteo');
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
select is((public.estado_conteo_zona('BAR_BODEGA') -> 'devuelto' -> 'borrador' -> 'normal' -> 'capturas' ->> 'y'), '2', 'la hoja recibe el borrador devuelto y el motivo');
select is(pg_temp.saldo(), 5700::numeric, 'devolver no toca el kardex');

-- ================================================================ administración aplica de una vez
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
select ok((pg_temp.contar('a0000000-0000-0000-0000-000000000001', 5650) ->> 'por_aprobar') is null, 'el conteo de administración se aplica sin pasar por la bandeja');

-- ================================================================ zonas
select pg_temp.como('a0000000-0000-0000-0000-000000000002');
select throws_like($$ select public.guardar_zona('{"nombre": "Nevera de vinos", "area": "BAR"}') $$, '%Solo administración%', 'el jefe no crea zonas');
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
select is((public.guardar_zona('{"nombre": "Nevera de vinos", "area": "BAR"}') ->> 'codigo'), 'BAR_NDV', 'administración crea la zona con código de iniciales');
select ok((public.asignar_productos_zona('BAR_NDV', array['c0000000-0000-0000-0000-000000000003', 'c0000000-0000-0000-0000-000000000001']::uuid[]) ->> 'ok')::boolean,
          'y le asigna productos');
select is((select array_agg(producto_id::text order by orden) from public.ubicacion_productos where ubicacion = 'BAR_NDV' and activo),
          array['c0000000-0000-0000-0000-000000000003', 'c0000000-0000-0000-0000-000000000001'], 'en el orden del recorrido');
select ok((public.asignar_productos_zona('BAR_NDV', array['c0000000-0000-0000-0000-000000000007']::uuid[]) ->> 'ok') is null
          or not (public.asignar_productos_zona('BAR_NDV', array['c0000000-0000-0000-0000-000000000005']::uuid[]) ->> 'ok')::boolean,
          'lo que no se inventaría no se asigna');
select ok((public.guardar_zona('{"codigo": "BAR_BODEGA", "nombre": "Bodega de bar", "activo": false}') ->> 'error') like 'La zona tiene existencias%',
          'una zona con existencias no se desactiva');

select * from finish();
rollback;
