-- =====================================================================================
-- SGI Di Égida · El plan de MPI parte de los conteos (Anthony, 09/12/2026)
-- Decisiones:
--   · Cada semana se cuentan las MPI y las botellas del bar (licor y vino); cada 15 días,
--     absolutamente todo lo demás. La clase ABC ya no decide cada cuánto se cuenta.
--   · Consumo de cada MPI = conteo anterior + producción y entradas − conteo actual (real).
--     Las ventas de Odoo × fichas dan el teórico: reparten el gasto entre cócteles y muestran
--     la diferencia (merma).
--   · Cuánto hay entre conteos = último conteo aprobado + lo recibido y producido después
--     (el kardex) − lo vendido según Odoo desde ese día. Los días que Odoo todavía no tiene
--     cargados los estima web/lib/plan-mpi.ts con el consumo diario.
-- Supuestos:
--   · Un conteo se hace al cierre de su fecha operativa: las ventas de ese día ya salieron.
--   · Las ventas de Odoo no generan salidas en el kardex (SALIDA_VENTA queda para un POS
--     futuro). Por eso todo lo vendido entre dos conteos aparece como faltante en el segundo.
--     Si algún día se registran salidas por venta, este cálculo debe dejar de restar Odoo.
-- =====================================================================================

insert into public.parametros (clave, valor, descripcion)
select v.clave, v.valor, v.descripcion from (values
  ('FRECUENCIA_CONTEO_MPI_DIAS', '7', 'Cada cuántos días se cuentan las MPI (las preparaciones), en bar y cocina.'),
  ('FRECUENCIA_CONTEO_GENERAL_DIAS', '15', 'Cada cuántos días se cuenta todo lo que no son MPI ni botellas del bar.')
) as v (clave, valor, descripcion)
where not exists (select 1 from public.parametros p where p.clave = v.clave);

-- ---------------------------------------------------------------- 1. frecuencia: semanal MPI y botellas, quincenal todo
create or replace function privado.dias_entre_conteos(p_clase public.clase_abc, p_categoria text, p_area public.area_app,
                                                      p_tipo public.tipo_generico)
returns integer
language sql stable security definer set search_path = ''
as $$
  select case
    when p_tipo = 'MPI' then privado.parametro_num('FRECUENCIA_CONTEO_MPI_DIAS', 7)::integer
    when p_area = 'BAR' and p_categoria = any (string_to_array(replace(coalesce(privado.parametro('CATEGORIAS_CONTEO_SEMANAL'), 'LICOR,VINO'), ' ', ''), ','))
      then privado.parametro_num('FRECUENCIA_CONTEO_BOTELLAS_DIAS', 7)::integer
    else privado.parametro_num('FRECUENCIA_CONTEO_GENERAL_DIAS', 15)::integer end
$$;
revoke execute on function privado.dias_entre_conteos(public.clase_abc, text, public.area_app, public.tipo_generico) from public;

-- La hoja de conteo usa la frecuencia nueva. Se cambia solo esa expresión (y se agrega el tipo
-- del genérico a la consulta); si el texto no aparece, la migración falla.
do $$
declare v_def text; v_nueva text;
begin
  v_def := pg_get_functiondef('public.hoja_conteo(text)'::regprocedure);
  v_nueva := replace(v_def, 'g.categoria as cat_codigo,', 'g.categoria as cat_codigo, g.tipo as tipo_g,');
  v_nueva := replace(v_nueva, 'privado.dias_entre_conteos(b.clase_abc, b.cat_codigo, v_area)',
                              'privado.dias_entre_conteos(b.clase_abc, b.cat_codigo, v_area, b.tipo_g)');
  if v_nueva = v_def or position('as tipo_g' in v_nueva) = 0 or position('v_area, b.tipo_g)' in v_nueva) = 0 then
    raise exception 'No se encontró la frecuencia de conteo en hoja_conteo.';
  end if;
  execute v_nueva;
end
$$;

-- ---------------------------------------------------------------- 2. ventas de un genérico entre dos fechas
-- Unidades vendidas del genérico con fecha en [p_desde, p_hasta]. Una carga sin detalle por día
-- se reparte por igual entre sus días (igual que privado.ventas_de).
create or replace function privado.ventas_entre(p_generico uuid, p_desde date, p_hasta date)
returns numeric
language sql stable security definer set search_path = ''
as $$
  select coalesce(sum(vl.cantidad * ep.cantidad *
           case when vl.fecha is not null then (vl.fecha between p_desde and p_hasta)::int::numeric
                else greatest(0, least(c.hasta, p_hasta) - greatest(c.desde, p_desde) + 1)::numeric / (c.hasta - c.desde + 1) end), 0)
    from public.ventas_lineas vl
    join public.ventas_cargas c on c.id = vl.carga_id
    join public.equivalencias_odoo eo on eo.clave = vl.clave and eo.tipo in ('PRODUCTO', 'COMBO')
    join public.equivalencia_partes ep on ep.clave = vl.clave
   where ep.generico_id = p_generico and p_hasta >= p_desde and c.hasta >= p_desde and c.desde <= p_hasta
$$;
revoke execute on function privado.ventas_entre(uuid, date, date) from public;

-- Lo que una MPI gastó directamente en cócteles vendidos entre dos fechas (g/ml), según las fichas.
-- Cuenta también los cócteles que hoy están en el baúl: se vendieron en su momento.
create or replace function privado.teorico_mpi(p_mpi uuid, p_desde date, p_hasta date)
returns numeric
language sql stable security definer set search_path = ''
as $$
  select coalesce(sum(privado.ventas_entre(u.coctel, p_desde, p_hasta) * u.usa), 0)
    from (select c.id as coctel, sum(privado.a_base(l.generico_id, l.cantidad, l.unidad)) as usa
            from public.genericos c
            join public.ficha_lineas l on l.ficha_id = privado.ficha_vigente(c.id)
           where c.tipo = 'BEBIDA' and coalesce(c.forma_venta, 'PREPARADA') = 'PREPARADA'
             and l.generico_id = p_mpi and l.cantidad is not null
           group by c.id) u
   where p_hasta >= p_desde and u.usa > 0
$$;
revoke execute on function privado.teorico_mpi(uuid, date, date) from public;

-- ---------------------------------------------------------------- 3. consumo real entre conteos
-- Entre el primer y el último conteo de la ventana, lo que salió de verdad:
--   real     = −(salidas a producción + bajas + ajustes de conteo, y sus reversas)
--            = conteo inicial + producción y entradas − conteo final (los traslados se anulan)
--   faltante = −ajustes de conteo hasta el último conteo con ventas cargadas
--   merma    = faltante − lo vendido según Odoo × fichas en ese mismo tramo
create or replace function privado.consumo_por_conteos(p_mpi uuid, p_desde date, p_ventas_hasta date)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_c1 date; v_cn date; v_cm date; v_real numeric; v_falta numeric; v_vend numeric;
begin
  select min(co.fecha), max(co.fecha), max(co.fecha) filter (where co.fecha <= p_ventas_hasta)
    into v_c1, v_cn, v_cm
    from public.conteos co
    join public.conteo_lineas cl on cl.conteo_id = co.id
    join public.productos p on p.id = cl.producto_id
   where p.generico_id = p_mpi and co.fecha >= p_desde;
  if v_c1 is null or v_cn <= v_c1 then return null; end if;

  select -coalesce(sum(m.cantidad), 0) into v_real
    from public.movimientos m
    join public.productos p on p.id = m.producto_id
    left join public.movimientos o on o.id = m.reversa_de
   where p.generico_id = p_mpi and m.fecha > v_c1 and m.fecha <= v_cn
     and privado.es_consumo(case when m.tipo = 'REVERSA' then o.tipo else m.tipo end);

  if v_cm is not null and v_cm > v_c1 then
    select -coalesce(sum(m.cantidad), 0) into v_falta
      from public.movimientos m
      join public.productos p on p.id = m.producto_id
      left join public.movimientos o on o.id = m.reversa_de
     where p.generico_id = p_mpi and m.fecha > v_c1 and m.fecha <= v_cm
       and (case when m.tipo = 'REVERSA' then o.tipo else m.tipo end) in ('AJUSTE_CONTEO_NEGATIVO', 'AJUSTE_CONTEO_POSITIVO');
    v_vend := privado.teorico_mpi(p_mpi, v_c1 + 1, v_cm);
  end if;

  return jsonb_build_object('desde', v_c1, 'hasta', v_cn, 'dias', v_cn - v_c1, 'consumo', round(greatest(v_real, 0), 1),
                            'merma_desde', case when v_vend is not null then v_c1 end, 'merma_hasta', case when v_vend is not null then v_cm end,
                            'faltante', round(v_falta, 1), 'vendido', round(v_vend, 1));
end
$$;
revoke execute on function privado.consumo_por_conteos(uuid, date, date) from public;

-- ---------------------------------------------------------------- 4. lo que necesita el cálculo
-- Igual que 20261209090000_plan_mpi, y cada MPI trae además:
--   hay_kardex       lo que dice el kardex: último conteo + lo recibido y producido después
--   conteo_fecha     fecha de su último conteo aprobado (null: nunca contada)
--   desde_fecha      desde cuándo se descuentan ventas: el último conteo o, si nunca se contó, su primer movimiento
--   vendido_desde    lo vendido según Odoo × fichas después de desde_fecha, hasta la última venta cargada
--   dias_sin_ventas  días hasta ayer que Odoo todavía no tiene cargados (se estiman en la app)
--   real             consumo real entre conteos (privado.consumo_por_conteos) o null
create or replace function public.plan_mpi(p_area public.area_app)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v jsonb; v_fin date; v_ventana int := privado.parametro_num('VENTAS_VENTANA_DIAS', 56)::int; v_ini date; v_dias int;
        v_hoy date := privado.hoy();
begin
  if not (privado.puede_operar(p_area) or privado.tiene_rol('admin', 'auditor')) then
    raise exception 'Sin permiso para ver el plan de MPI de %.', p_area using errcode = '42501';
  end if;
  select max(c.hasta) into v_fin from public.ventas_cargas c;
  v_ini := coalesce(v_fin - v_ventana + 1, v_hoy);
  select count(distinct d)::int into v_dias
    from public.ventas_cargas c, generate_series(greatest(c.desde, v_ini), c.hasta, interval '1 day') d where c.hasta >= v_ini;

  with base as (
    select g.id, g.nombre, g.unidad_base, privado.ficha_vigente(g.id) as ficha_id, g.vida_util_dias,
           coalesce((select sum(e.cantidad) from public.existencias e join public.productos p on p.id = e.producto_id
                      where p.generico_id = g.id), 0) as hay_kardex,
           (select max(co.fecha) from public.conteos co join public.conteo_lineas cl on cl.conteo_id = co.id
              join public.productos p on p.id = cl.producto_id where p.generico_id = g.id) as conteo_fecha,
           (select min(m.fecha) - 1 from public.movimientos m join public.productos p on p.id = m.producto_id where p.generico_id = g.id) as primer_mov
      from public.genericos g
     where g.area = p_area and g.tipo = 'MPI' and g.activo
  ), saldo as (
    select b.*, coalesce(b.conteo_fecha, b.primer_mov) as desde_fecha, b.primer_mov is not null as kardex,
           case when coalesce(b.conteo_fecha, b.primer_mov) is not null and v_fin is not null
                then privado.teorico_mpi(b.id, coalesce(b.conteo_fecha, b.primer_mov) + 1, v_fin) else 0 end as vendido_desde,
           case when coalesce(b.conteo_fecha, b.primer_mov) is null then 0
                else greatest(0, (v_hoy - 1) - greatest(coalesce(b.conteo_fecha, b.primer_mov), coalesce(v_fin, coalesce(b.conteo_fecha, b.primer_mov)))) end as dias_sin_ventas,
           privado.consumo_por_conteos(b.id, v_hoy - v_ventana, coalesce(v_fin, v_hoy - v_ventana - 1)) as real
      from base b
  ), coct as (
    -- cócteles preparados (las botellas, tragos, copas y reventa no llevan MPI)
    select c.id, c.nombre, f.codigo as ficha_codigo, f.id as ficha_id
      from public.genericos c join public.fichas f on f.id = privado.ficha_vigente(c.id)
     where c.area = p_area and c.tipo = 'BEBIDA' and c.activo and not c.en_baul and coalesce(c.forma_venta, 'PREPARADA') = 'PREPARADA'
  ), vw as (
    -- unidades vendidas en la ventana (mismo reparto que privado.ventas_de, de una sola vez)
    select ep.generico_id, sum(vl.cantidad * ep.cantidad *
             case when vl.fecha is not null then (vl.fecha >= v_ini)::int::numeric
                  else greatest(0, c.hasta - greatest(c.desde, v_ini) + 1)::numeric / (c.hasta - c.desde + 1) end) as unidades
      from public.ventas_lineas vl
      join public.ventas_cargas c on c.id = vl.carga_id
      join public.equivalencias_odoo eo on eo.clave = vl.clave and eo.tipo in ('PRODUCTO', 'COMBO')
      join public.equivalencia_partes ep on ep.clave = vl.clave
     where c.hasta >= v_ini
     group by ep.generico_id
  )
  select jsonb_build_object(
    'parametros', jsonb_build_object(
      'reposicion_dias', privado.parametro_num('MPI_REPOSICION_DIAS', 1),
      'colchon_dias', privado.parametro_num('MPI_COLCHON_DIAS', 2),
      'cobertura_dias', privado.parametro_num('MPI_COBERTURA_DIAS', 7),
      'cobertura_lanzamiento_dias', privado.parametro_num('MPI_COBERTURA_LANZAMIENTO_DIAS', 5),
      'margen_vida_dias', privado.parametro_num('MPI_MARGEN_VIDA_DIAS', 1),
      'lote_minimo_fraccion', privado.parametro_num('MPI_LOTE_MINIMO_FRACCION', 0.25),
      'estimacion_semanas', privado.parametro_num('ESTIMACION_SEMANAS', 4),
      'minimo_cocteles', privado.parametro_num('CARTA_DISPONIBLES_MIN', 10),
      'conteo_mpi_dias', privado.parametro_num('FRECUENCIA_CONTEO_MPI_DIAS', 7)),
    'hoy', v_hoy,
    'ventas', jsonb_build_object('hasta', v_fin, 'desde', v_ini, 'ventana_dias', v_ventana),
    'cocteles', coalesce((select jsonb_agg(jsonb_build_object(
        'generico_id', c.id, 'nombre', c.nombre, 'ficha_codigo', c.ficha_codigo,
        'ventas_dia', case when v_dias > 0 then round(coalesce(vw.unidades, 0) / v_dias, 3) end,
        'vendidos_ventana', round(coalesce(vw.unidades, 0), 1), 'dias_ventana', v_dias,
        'estimacion', case when ce.generico_id is not null then jsonb_build_object(
            'analogo_id', ce.analogo_id, 'analogo', (select a.nombre from public.genericos a where a.id = ce.analogo_id),
            'ventas_semana', ce.ventas_semana, 'desde', ce.desde,
            'vendidos', round(vd.unidades, 1), 'dias_datos', coalesce(vd.dias, 0)) end,
        'lineas', coalesce((select jsonb_agg(jsonb_build_object('generico_id', s.id, 'nombre', s.nombre, 'unidad_base', s.unidad_base,
                                'usa', round(x.usa, 2), 'hay', round(greatest(s.hay_kardex, 0), 1), 'kardex', s.kardex) order by s.nombre)
                              from (select l.generico_id, sum(privado.a_base(l.generico_id, l.cantidad, l.unidad)) as usa
                                      from public.ficha_lineas l
                                     where l.ficha_id = c.ficha_id and l.cantidad is not null
                                     group by l.generico_id) x
                              join saldo s on s.id = x.generico_id
                             where x.usa > 0), '[]'))
      order by c.nombre)
      from coct c
      left join vw on vw.generico_id = c.id
      left join public.coctel_estimacion ce on ce.generico_id = c.id
      left join lateral (select * from privado.ventas_de(c.id, ce.desde)) vd on ce.generico_id is not null), '[]'),
    'mpis', coalesce((select jsonb_agg(jsonb_build_object(
        'generico_id', s.id, 'nombre', s.nombre, 'unidad_base', s.unidad_base,
        'hay', round(greatest(s.hay_kardex, 0), 1), 'hay_kardex', round(s.hay_kardex, 1), 'kardex', s.kardex,
        'conteo_fecha', s.conteo_fecha, 'desde_fecha', s.desde_fecha,
        'vendido_desde', round(s.vendido_desde, 1), 'dias_sin_ventas', s.dias_sin_ventas, 'real', s.real,
        'ficha_id', s.ficha_id, 'ficha_codigo', f.codigo, 'neto_esperado', f.neto_esperado,
        -- la vida útil de la ficha (la mejor forma de guardarla) y si no, la del genérico
        'vida_util_dias', coalesce((select max(fa.vida_util_dias) from public.ficha_almacenamientos fa where fa.ficha_id = s.ficha_id), s.vida_util_dias),
        'reposicion_dias', r.reposicion_dias, 'colchon_dias', r.colchon_dias, 'cobertura_dias', r.cobertura_dias, 'lote_minimo', r.lote_minimo,
        'lineas', coalesce((select jsonb_agg(jsonb_build_object('generico_id', l.generico_id,
                               'base', round(privado.a_base(l.generico_id, l.cantidad, l.unidad), 2)))
                              from public.ficha_lineas l join public.genericos g2 on g2.id = l.generico_id
                             where l.ficha_id = s.ficha_id and g2.tipo = 'MPI' and l.cantidad is not null
                               and privado.a_base(l.generico_id, l.cantidad, l.unidad) > 0), '[]'))
      order by s.nombre)
      from saldo s left join public.fichas f on f.id = s.ficha_id left join public.mpi_reposicion r on r.generico_id = s.id), '[]'))
  into v;
  return v;
end
$$;
revoke execute on function public.plan_mpi(public.area_app) from public, anon;
grant execute on function public.plan_mpi(public.area_app) to authenticated;
