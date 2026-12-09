-- =====================================================================================
-- SGI Di Égida · Mínimo y máximo de cada MPI según las ventas (Anthony, 08/12/2026)
-- Cada MPI tiene su punto de reorden y su máximo, como en planeación de inventarios:
--   consumo diario  d = ventas de Odoo de cada cóctel × lo que lleva su ficha (y lo que piden
--                       los subprocesos: una MPI dentro de la ficha de otra)
--   mínimo          = d × (días de reposición + días de colchón)
--   máximo          = d × días de cobertura, sin pasar de d × (vida útil − margen)
-- Cócteles nuevos, sin ventas: se estiman «como otro cóctel» o con ventas por semana, y la
-- estimación se mezcla con las ventas reales hasta que hay 4 semanas de datos. Mientras la
-- demanda es estimada, la cobertura se acorta (lanzamiento). Una MPI que solo usan cócteles
-- sin ventas ni estimación queda con un par fijo: lo que alcanza para CARTA_DISPONIBLES_MIN.
-- La base entrega los datos crudos (public.plan_mpi); el cálculo está en web/lib/plan-mpi.ts.
--   · public.mpi_reposicion: días de reposición, colchón y cobertura de cada MPI (vacío = parámetro)
--   · public.coctel_estimacion: cóctel parecido o ventas por semana de un cóctel nuevo
--   · public.fijar_reposicion_mpi / public.fijar_estimacion_coctel: los cambia quien edita el área
-- Lote mínimo: no se prepara menos de lo que tiene sentido hacer (por defecto, una fracción de la tanda
-- de la ficha; cada MPI puede tener el suyo en g/ml).
-- Solo cuentan las MPI: licores e insumos comprados siguen en el pedido sugerido.
-- No trae pesos: unidades vendidas y gramos/ml.
-- =====================================================================================

insert into public.parametros (clave, valor, descripcion)
select v.clave, v.valor, v.descripcion from (values
  ('MPI_REPOSICION_DIAS', '1', 'Días que tarda en reponerse una MPI (preparación + reposo + espera del turno) si no tiene los suyos.'),
  ('MPI_COLCHON_DIAS', '2', 'Días de colchón (stock de seguridad) sobre la reposición, si la MPI no tiene los suyos.'),
  ('MPI_COBERTURA_DIAS', '7', 'Días de consumo que se busca tener al producir (máximo), si la MPI no tiene los suyos.'),
  ('MPI_COBERTURA_LANZAMIENTO_DIAS', '5', 'Tope de días de cobertura mientras la demanda de una MPI es estimada (cócteles nuevos).'),
  ('MPI_LOTE_MINIMO_FRACCION', '0.25', 'Lo mínimo que se prepara de una MPI, como fracción de la tanda de su ficha, si no tiene lote mínimo propio.'),
  ('MPI_MARGEN_VIDA_DIAS', '1', 'Días antes del vencimiento en que el máximo deja de crecer: el máximo nunca pasa de lo que se gasta en la vida útil menos este margen.'),
  ('VENTAS_VENTANA_DIAS', '56', 'Días de ventas (los últimos con datos) con que se calcula el consumo diario de las MPI.'),
  ('ESTIMACION_SEMANAS', '4', 'Semanas de ventas reales tras las cuales la estimación de un cóctel nuevo deja de contar.'),
  ('CARTA_DISPONIBLES_MIN', '10', 'Cócteles que debe alcanzar una MPI que solo usan cócteles sin ventas ni estimación (par fijo).')
) as v (clave, valor, descripcion)
where not exists (select 1 from public.parametros p where p.clave = v.clave);

-- ---------------------------------------------------------------- tablas
create table if not exists public.mpi_reposicion (
  generico_id     uuid primary key references public.genericos (id),
  reposicion_dias numeric check (reposicion_dias > 0),
  colchon_dias    numeric check (colchon_dias >= 0),
  cobertura_dias  numeric check (cobertura_dias > 0),
  lote_minimo     numeric check (lote_minimo > 0),     -- en la unidad base de la MPI (g, ml, und)
  actualizado_por uuid default auth.uid(),
  actualizado_en  timestamptz not null default now()
);
comment on table public.mpi_reposicion is
  'Días de reposición, colchón y cobertura y lote mínimo de una MPI. Vacío: los parámetros MPI_*.';

create table if not exists public.coctel_estimacion (
  generico_id     uuid primary key references public.genericos (id),
  analogo_id      uuid references public.genericos (id),
  ventas_semana   numeric check (ventas_semana > 0),
  desde           date not null,          -- desde cuándo está en carta: de ahí se cuentan sus ventas reales
  actualizado_por uuid default auth.uid(),
  actualizado_en  timestamptz not null default now(),
  check ((analogo_id is null) <> (ventas_semana is null)),
  check (analogo_id is null or analogo_id <> generico_id)
);
comment on table public.coctel_estimacion is
  'Cóctel nuevo: se vende como otro (analogo_id) o tantos por semana. Se mezcla con lo real hasta ESTIMACION_SEMANAS.';

alter table public.mpi_reposicion enable row level security;
alter table public.coctel_estimacion enable row level security;
create policy mpi_reposicion_leer on public.mpi_reposicion for select to authenticated using (privado.usuario_activo());
create policy coctel_estimacion_leer on public.coctel_estimacion for select to authenticated using (privado.usuario_activo());
create trigger mpi_reposicion_auditar after insert or update or delete on public.mpi_reposicion for each row execute function privado.auditar();
create trigger coctel_estimacion_auditar after insert or update or delete on public.coctel_estimacion for each row execute function privado.auditar();

-- ---------------------------------------------------------------- ventas de un genérico desde una fecha
-- Unidades vendidas (cócteles y combos, por equivalencias de Odoo) y días con datos desde p_desde.
-- Una carga sin detalle por día (PDF de un rango) se reparte por igual entre sus días.
create or replace function privado.ventas_de(p_generico uuid, p_desde date)
returns table (unidades numeric, dias integer)
language sql stable security definer set search_path = ''
as $$
  select
    coalesce((select sum(vl.cantidad * ep.cantidad *
                 case when vl.fecha is not null then (vl.fecha >= p_desde)::int::numeric
                      else greatest(0, c.hasta - greatest(c.desde, p_desde) + 1)::numeric / (c.hasta - c.desde + 1) end)
                from public.ventas_lineas vl
                join public.ventas_cargas c on c.id = vl.carga_id
                join public.equivalencias_odoo eo on eo.clave = vl.clave and eo.tipo in ('PRODUCTO', 'COMBO')
                join public.equivalencia_partes ep on ep.clave = vl.clave
               where ep.generico_id = p_generico and c.hasta >= p_desde), 0),
    (select count(distinct d)::int from public.ventas_cargas c, generate_series(greatest(c.desde, p_desde), c.hasta, interval '1 day') d
      where c.hasta >= p_desde)
$$;
revoke execute on function privado.ventas_de(uuid, date) from public;

-- ---------------------------------------------------------------- lo que necesita el cálculo
create or replace function public.plan_mpi(p_area public.area_app)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v jsonb; v_fin date; v_ventana int := privado.parametro_num('VENTAS_VENTANA_DIAS', 56)::int; v_ini date; v_dias int;
begin
  if not (privado.puede_operar(p_area) or privado.tiene_rol('admin', 'auditor')) then
    raise exception 'Sin permiso para ver el plan de MPI de %.', p_area using errcode = '42501';
  end if;
  select max(c.hasta) into v_fin from public.ventas_cargas c;
  v_ini := coalesce(v_fin - v_ventana + 1, privado.hoy());
  select count(distinct d)::int into v_dias
    from public.ventas_cargas c, generate_series(greatest(c.desde, v_ini), c.hasta, interval '1 day') d where c.hasta >= v_ini;

  with saldo as (
    select g.id, g.nombre, g.unidad_base, privado.ficha_vigente(g.id) as ficha_id, g.vida_util_dias,
           greatest(coalesce((select sum(e.cantidad) from public.existencias e join public.productos p on p.id = e.producto_id
                               where p.generico_id = g.id), 0), 0) as hay,
           exists (select 1 from public.movimientos m join public.productos p on p.id = m.producto_id where p.generico_id = g.id) as kardex
      from public.genericos g
     where g.area = p_area and g.tipo = 'MPI' and g.activo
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
      'minimo_cocteles', privado.parametro_num('CARTA_DISPONIBLES_MIN', 10)),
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
                                'usa', round(x.usa, 2), 'hay', round(s.hay, 1), 'kardex', s.kardex) order by s.nombre)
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
        'generico_id', s.id, 'nombre', s.nombre, 'unidad_base', s.unidad_base, 'hay', round(s.hay, 1), 'kardex', s.kardex,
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

-- ---------------------------------------------------------------- días de reposición, colchón, cobertura y lote mínimo
-- Todos vacíos: la MPI vuelve a los parámetros.
create or replace function public.fijar_reposicion_mpi(p_generico uuid, p_reposicion numeric, p_colchon numeric, p_cobertura numeric,
                                                      p_lote_minimo numeric default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_g record;
begin
  select g.id, g.tipo, g.area into v_g from public.genericos g where g.id = p_generico and g.activo;
  if v_g.id is null or v_g.tipo <> 'MPI' then return jsonb_build_object('ok', false, 'error', 'Solo las MPI tienen días de reposición.'); end if;
  if not privado.edita_area(v_g.area) then
    raise exception 'Sin permiso para cambiar los mínimos de %.', v_g.area using errcode = '42501';
  end if;
  if coalesce(p_reposicion, 1) <= 0 or coalesce(p_cobertura, 1) <= 0 or coalesce(p_colchon, 0) < 0 or coalesce(p_lote_minimo, 1) <= 0 then
    return jsonb_build_object('ok', false, 'error', 'La reposición, la cobertura y el lote mínimo deben ser mayores que cero, y el colchón no puede ser negativo.');
  end if;
  if p_reposicion is null and p_colchon is null and p_cobertura is null and p_lote_minimo is null then
    delete from public.mpi_reposicion where generico_id = p_generico;
  else
    insert into public.mpi_reposicion (generico_id, reposicion_dias, colchon_dias, cobertura_dias, lote_minimo)
    values (p_generico, p_reposicion, p_colchon, p_cobertura, p_lote_minimo)
    on conflict (generico_id) do update set reposicion_dias = excluded.reposicion_dias, colchon_dias = excluded.colchon_dias,
      cobertura_dias = excluded.cobertura_dias, lote_minimo = excluded.lote_minimo, actualizado_por = auth.uid(), actualizado_en = now();
  end if;
  return jsonb_build_object('ok', true);
end
$$;
revoke execute on function public.fijar_reposicion_mpi(uuid, numeric, numeric, numeric, numeric) from public, anon;
grant execute on function public.fijar_reposicion_mpi(uuid, numeric, numeric, numeric, numeric) to authenticated;

-- ---------------------------------------------------------------- estimación de un cóctel nuevo
-- Cóctel parecido o ventas por semana (uno de los dos); ambos vacíos quita la estimación.
-- p_desde: desde cuándo está en carta (por defecto, el que ya tenía o hoy).
create or replace function public.fijar_estimacion_coctel(p_generico uuid, p_analogo uuid, p_ventas_semana numeric, p_desde date default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_g record; v_a record;
begin
  select g.id, g.tipo, g.area into v_g from public.genericos g where g.id = p_generico and g.activo;
  if v_g.id is null or v_g.tipo <> 'BEBIDA' then return jsonb_build_object('ok', false, 'error', 'Solo los cócteles llevan estimación de ventas.'); end if;
  if not privado.edita_area(v_g.area) then
    raise exception 'Sin permiso para estimar ventas de %.', v_g.area using errcode = '42501';
  end if;
  if p_analogo is null and p_ventas_semana is null then
    delete from public.coctel_estimacion where generico_id = p_generico;
    return jsonb_build_object('ok', true);
  end if;
  if p_analogo is not null and p_ventas_semana is not null then
    return jsonb_build_object('ok', false, 'error', 'Elija un cóctel parecido o escriba las ventas por semana, no los dos.');
  end if;
  if p_analogo is not null then
    select a.id, a.tipo, a.area into v_a from public.genericos a where a.id = p_analogo and a.activo;
    if v_a.id is null or v_a.tipo <> 'BEBIDA' or v_a.area <> v_g.area or v_a.id = p_generico then
      return jsonb_build_object('ok', false, 'error', 'El cóctel parecido debe ser otro cóctel de la misma área.');
    end if;
  end if;
  if p_ventas_semana is not null and p_ventas_semana <= 0 then
    return jsonb_build_object('ok', false, 'error', 'Las ventas por semana deben ser mayores que cero.');
  end if;
  if p_desde is not null and p_desde > privado.hoy() then
    return jsonb_build_object('ok', false, 'error', 'La fecha de entrada a la carta no puede ser futura.');
  end if;
  insert into public.coctel_estimacion (generico_id, analogo_id, ventas_semana, desde)
  values (p_generico, p_analogo, p_ventas_semana, coalesce(p_desde, privado.hoy()))
  on conflict (generico_id) do update set analogo_id = excluded.analogo_id, ventas_semana = excluded.ventas_semana,
    desde = coalesce(p_desde, public.coctel_estimacion.desde), actualizado_por = auth.uid(), actualizado_en = now();
  return jsonb_build_object('ok', true);
end
$$;
revoke execute on function public.fijar_estimacion_coctel(uuid, uuid, numeric, date) from public, anon;
grant execute on function public.fijar_estimacion_coctel(uuid, uuid, numeric, date) to authenticated;
