-- =====================================================================================
-- Catálogo: que salga TODO lo del restaurante y un resumen de cuánto hay de cada cosa.
--
-- 1. Genéricos sin presentación. Hasta ahora el catálogo salía solo de public.productos, así que
--    un genérico sin presentación no aparecía: las bebidas y platos de la carta (se venden, no se
--    compran) y algún MPe o MPI al que nunca se le creó presentación. Ahora salen con id = null,
--    marca y presentación vacías, estado VALIDADO y sin costos ni saldo. Los unidos a otro
--    (unido_en) no salen: ya viven en el genérico que los absorbió.
--    Filtro nuevo en «Le falta»: 'presentacion' (MPe, MPI o sin costo sin ninguna presentación).
--    «Le falta factor, costo o tara» solo mira las presentaciones de verdad.
-- 2. privado.catalogo_filas(filtros): todas las filas filtradas, sin paginar. La usan
--    privado.catalogo_filtrado_completo (la página, por public.catalogo_filtrado) y el resumen.
-- 3. public.catalogo_resumen(filtros): cuántos hay de cada tipo, provisionales, sin presentación
--    e inactivos. Cada contador respeta los demás filtros pero no el suyo (el de tipo no mira el
--    filtro de tipo), para que al tocarlo se sepa cuántos van a salir.
-- =====================================================================================

-- ---------------------------------------------------------------- 1 y 2. filas del catálogo
create or replace function privado.catalogo_filas(p_filtros jsonb default '{}')
returns table (id uuid, codigo text, generico_id uuid, generico text, marca text, presentacion text, area public.area_app,
               tipo public.tipo_generico, categoria text, categoria_nombre text, unidad_base public.unidad_base,
               unidad_compra text, contenido_base numeric, contenido_variable boolean, conservacion text,
               temp_max_llegada numeric, estado public.estado_catalogo, activo boolean, clase_abc public.clase_abc,
               costo_promedio numeric, costo_referencia numeric, saldo numeric, con_kardex boolean, sin_tara boolean,
               creado_por text, creado_en timestamptz)
language plpgsql stable set search_path = ''
as $$
declare
  f   jsonb := coalesce(p_filtros, '{}');
  v_q text  := privado.normalizar(f ->> 'q');
begin
  return query
  with base as (
    select p.id, p.codigo, g.id as generico_id, g.nombre as generico, p.marca, p.presentacion, g.area, g.tipo, g.categoria,
           c.nombre as categoria_nombre, g.unidad_base, p.unidad_compra, p.contenido_base, p.contenido_variable, g.conservacion,
           g.temp_max_llegada, p.estado, p.activo and g.activo as activo, p.clase_abc,
           cp.costo_promedio, cr.costo_unitario_base as costo_referencia, coalesce(cp.cantidad, 0) as saldo,
           exists (select 1 from public.movimientos m where m.producto_id = p.id) as con_kardex,
           exists (select 1 from public.taras t where t.producto_id = p.id and t.tara_g is null) as sin_tara,
           pe.nombre as creado_por, p.creado_en
      from public.productos p
      join public.genericos g on g.id = p.generico_id
      left join public.categorias c on c.codigo = g.categoria
      left join public.costos_producto cp on cp.producto_id = p.id
      left join public.costos_referencia cr on cr.producto_id = p.id
      left join public.perfiles pe on pe.id = p.creado_por
    union all
    -- genéricos sin ninguna presentación
    select null::uuid, g.codigo, g.id, g.nombre, ''::text, ''::text, g.area, g.tipo, g.categoria,
           c.nombre, g.unidad_base, ''::text, null::numeric, false, g.conservacion,
           g.temp_max_llegada, 'VALIDADO'::public.estado_catalogo, g.activo, null::public.clase_abc,
           null::numeric, null::numeric, 0::numeric, false, false,
           null::text, g.creado_en
      from public.genericos g
      left join public.categorias c on c.codigo = g.categoria
     where g.unido_en is null
       and not exists (select 1 from public.productos p where p.generico_id = g.id)
  ), filtrada as (
    select b.* from base b
     where (not (f ? 'areas') or jsonb_array_length(f -> 'areas') = 0 or b.area::text in (select jsonb_array_elements_text(f -> 'areas')))
       and (not (f ? 'estados') or jsonb_array_length(f -> 'estados') = 0 or b.estado::text in (select jsonb_array_elements_text(f -> 'estados')))
       and (case coalesce(f ->> 'activos', 'activos') when 'todos' then true when 'inactivos' then not b.activo else b.activo end)
       and (not (f ? 'tipos') or jsonb_array_length(f -> 'tipos') = 0 or b.tipo::text in (select jsonb_array_elements_text(f -> 'tipos')))
       and (not (f ? 'unidades') or jsonb_array_length(f -> 'unidades') = 0 or b.unidad_base::text in (select jsonb_array_elements_text(f -> 'unidades')))
       and (not (f ? 'categorias') or jsonb_array_length(f -> 'categorias') = 0
            or coalesce(b.categoria, 'SIN') in (select jsonb_array_elements_text(f -> 'categorias')))
       and (not (f ? 'conservacion') or jsonb_array_length(f -> 'conservacion') = 0
            or coalesce(b.conservacion, 'SIN') in (select jsonb_array_elements_text(f -> 'conservacion')))
       and (not (f ? 'abc') or jsonb_array_length(f -> 'abc') = 0 or coalesce(b.clase_abc::text, 'SIN') in (select jsonb_array_elements_text(f -> 'abc')))
       -- «le falta»: basta con que le falte una de las marcadas
       and (not (f ? 'faltas') or jsonb_array_length(f -> 'faltas') = 0
            or ('categoria' in (select jsonb_array_elements_text(f -> 'faltas')) and b.categoria is null)
            or ('frio' in (select jsonb_array_elements_text(f -> 'faltas')) and b.conservacion is null)
            or ('factor' in (select jsonb_array_elements_text(f -> 'faltas')) and b.id is not null
                and (b.contenido_variable or b.contenido_base is null))
            or ('costo' in (select jsonb_array_elements_text(f -> 'faltas')) and b.id is not null
                and b.costo_promedio is null and b.costo_referencia is null)
            or ('tara' in (select jsonb_array_elements_text(f -> 'faltas')) and b.sin_tara)
            or ('presentacion' in (select jsonb_array_elements_text(f -> 'faltas')) and b.id is null
                and b.tipo in ('MPe', 'MPI', 'SIN_COSTO')))
       and (case f ->> 'kardex' when 'con' then b.con_kardex when 'sin' then not b.con_kardex else true end)
       and (case f ->> 'variable' when 'true' then b.contenido_variable when 'false' then not b.contenido_variable else true end)
       and (v_q = '' or privado.normalizar(b.generico || ' ' || b.marca || ' ' || b.presentacion || ' ' || b.codigo) like '%' || v_q || '%'
            or exists (select 1 from public.alias al where al.generico_id = b.generico_id
                         and (al.producto_id is null or al.producto_id = b.id) and al.alias_norm like '%' || v_q || '%'))
  )
  select x.id, x.codigo, x.generico_id, x.generico, x.marca, x.presentacion, x.area, x.tipo, x.categoria, x.categoria_nombre,
         x.unidad_base, x.unidad_compra, x.contenido_base, x.contenido_variable, x.conservacion, x.temp_max_llegada, x.estado,
         x.activo, x.clase_abc, x.costo_promedio, x.costo_referencia, x.saldo, x.con_kardex, x.sin_tara, x.creado_por, x.creado_en
    from filtrada x;
end
$$;
revoke execute on function privado.catalogo_filas(jsonb) from public, anon, authenticated;

-- La página (public.catalogo_filtrado la llama y enmascara los pesos): misma firma y columnas.
create or replace function privado.catalogo_filtrado_completo(p_filtros jsonb default '{}', p_orden text default 'nombre',
                                                              p_agrupar text default null, p_limite integer default 80,
                                                              p_desde integer default 0)
returns table (id uuid, codigo text, generico_id uuid, generico text, marca text, presentacion text, area public.area_app,
               tipo public.tipo_generico, categoria text, categoria_nombre text, unidad_base public.unidad_base,
               unidad_compra text, contenido_base numeric, contenido_variable boolean, conservacion text,
               temp_max_llegada numeric, estado public.estado_catalogo, activo boolean, clase_abc public.clase_abc,
               costo_promedio numeric, costo_referencia numeric, saldo numeric, con_kardex boolean, sin_tara boolean,
               creado_por text, creado_en timestamptz, grupo text, total_grupo bigint, total bigint)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_costos boolean := privado.ve_costos();
begin
  if not privado.usuario_activo() then raise exception 'Sin sesión.' using errcode = '42501'; end if;

  return query
  with agrupada as (
    select x.*, case p_agrupar
                  when 'unidad' then x.unidad_base::text
                  when 'categoria' then coalesce(x.categoria_nombre, 'Sin categoría')
                  when 'tipo' then x.tipo::text
                  when 'estado' then x.estado::text
                  when 'area' then x.area::text
                  when 'conservacion' then coalesce(x.conservacion, 'Sin conservación')
                  when 'abc' then coalesce('Clase ' || x.clase_abc::text, 'Sin clase')
                end as grupo
      from privado.catalogo_filas(p_filtros) x
  )
  select a.id, a.codigo, a.generico_id, a.generico, a.marca, a.presentacion, a.area, a.tipo, a.categoria, a.categoria_nombre,
         a.unidad_base, a.unidad_compra, a.contenido_base, a.contenido_variable, a.conservacion, a.temp_max_llegada, a.estado,
         a.activo, a.clase_abc,
         case when v_costos then a.costo_promedio end, case when v_costos then a.costo_referencia end,
         case when v_costos then a.saldo end, a.con_kardex, a.sin_tara, a.creado_por, a.creado_en,
         a.grupo, count(*) over (partition by a.grupo), count(*) over ()
    from agrupada a
   order by a.grupo nulls first,
            case when p_orden = 'codigo' then a.codigo end,
            case when p_orden = 'creado' then a.creado_en end desc,
            case when p_orden = 'costo' then a.costo_promedio end desc nulls last,
            case when p_orden = 'saldo' then a.saldo end desc,
            case when p_orden = 'categoria' then a.categoria_nombre end,
            case when p_orden = 'unidad' then a.unidad_base::text end,
            a.generico, a.marca, a.presentacion
   limit least(greatest(coalesce(p_limite, 80), 1), 500) offset greatest(coalesce(p_desde, 0), 0);
end
$$;
revoke execute on function privado.catalogo_filtrado_completo(jsonb, text, text, integer, integer) from public, anon, authenticated;

-- ---------------------------------------------------------------- 3. resumen (contadores)
create or replace function public.catalogo_resumen(p_filtros jsonb default '{}')
returns table (clave text, n bigint)
language plpgsql stable security definer set search_path = ''
as $$
declare
  f jsonb := coalesce(p_filtros, '{}');
begin
  if not privado.usuario_activo() then raise exception 'Sin sesión.' using errcode = '42501'; end if;

  return query
    select x.tipo::text, count(*) from privado.catalogo_filas(f - 'tipos') x group by x.tipo
    union all
    select 'PROVISIONAL', count(*) from privado.catalogo_filas(f - 'estados') x where x.estado = 'PROVISIONAL'
    union all
    select 'SIN_PRESENTACION', count(*) from privado.catalogo_filas(f - 'faltas') x
     where x.id is null and x.tipo in ('MPe', 'MPI', 'SIN_COSTO')
    union all
    select 'INACTIVOS', count(*) from privado.catalogo_filas(f || '{"activos": "inactivos"}');
end
$$;
revoke execute on function public.catalogo_resumen(jsonb) from public, anon;
grant execute on function public.catalogo_resumen(jsonb) to authenticated;
