-- =====================================================================================
-- SGI Di Égida · El conteo inicial se abre POR ZONA (08/12/2026)
-- El kardex lleva existencias por producto y zona, pero el conteo inicial miraba si el producto
-- tenía movimientos en CUALQUIER zona. En el bar el mismo producto está en varias zonas (bodega,
-- exhibidores, neveras): el primer inicial aprobado (bodega) bloqueaba con F9 el inicial de todas
-- las demás, aunque en ellas el producto estaba en 0 y sin historia.
-- Ahora:
-- · F9 (al enviar y al aprobar) solo si el producto ya tiene movimientos EN ESA ZONA.
-- · La hoja de conteo marca tiene_kardex por zona: lo que no tiene historia en la zona va en su
--   conteo inicial.
-- · El saldo inicial de un producto que ya tiene kardex en otra zona entra a su costo promedio
--   vigente (no al de referencia), para no mover el promedio; si aún no tiene, al de referencia.
-- =====================================================================================

-- ---------------------------------------------------------------- aplicar un conteo al kardex
-- Común al conteo de administración (directo) y a la aprobación. La diferencia de cada línea es
-- contada − saldo, con el saldo que tenía el kardex cuando se contó.
create or replace function privado.aplicar_conteo(p_inicial boolean, p_ubic text, p_fecha date, p_resp uuid, p_obs text,
                                                  p_lineas jsonb, p_por_aprobar uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid := gen_random_uuid(); v_codigo text;
  v_x jsonb; v_dif numeric; v_mov public.movimientos; v_ref numeric;
  v_ajustes integer := 0; v_sin_ref integer := 0;
begin
  v_codigo := privado.siguiente_codigo(case when p_inicial then 'INI-' else 'CON-' end || p_ubic || '-' || to_char(p_fecha, 'YYYYMMDD'));
  insert into public.conteos (id, codigo, tipo, ubicacion, fecha, responsable_id, observaciones, aprobado_por, aprobado_en, por_aprobar_id)
  values (v_id, v_codigo, case when p_inicial then 'INICIAL' else 'NORMAL' end, p_ubic, p_fecha, p_resp,
          nullif(trim(p_obs), ''), auth.uid(), now(), p_por_aprobar);
  for v_x in select value from jsonb_array_elements(p_lineas)
  loop
    v_dif := (v_x ->> 'contada')::numeric - (v_x ->> 'saldo')::numeric;
    v_mov := null;
    if p_inicial then
      if (v_x ->> 'contada')::numeric > 0 then
        -- si el producto ya tiene kardex en otra zona, entra a su promedio vigente; si no, al de referencia
        select coalesce(cp.costo_promedio, cr.costo_unitario_base) into v_ref
          from (select (v_x ->> 'producto_id')::uuid as id) x
          left join public.costos_producto cp on cp.producto_id = x.id
          left join public.costos_referencia cr on cr.producto_id = x.id;
        if v_ref is null then v_sin_ref := v_sin_ref + 1; end if;
        v_mov := privado.registrar_movimiento('SALDO_INICIAL', (v_x ->> 'producto_id')::uuid, p_ubic,
                                              (v_x ->> 'contada')::numeric, p_fecha, v_ref, 'CONTEO', v_id);
        v_ajustes := v_ajustes + 1;
      end if;
    elsif v_dif <> 0 then
      v_mov := privado.registrar_movimiento(
        case when v_dif > 0 then 'AJUSTE_CONTEO_POSITIVO' else 'AJUSTE_CONTEO_NEGATIVO' end::public.tipo_movimiento,
        (v_x ->> 'producto_id')::uuid, p_ubic, abs(v_dif), p_fecha, null, 'CONTEO', v_id);
      v_ajustes := v_ajustes + 1;
    end if;
    insert into public.conteo_lineas (conteo_id, linea, producto_id, peso_bruto_g, cantidad_contada, saldo_teorico, movimiento_id,
                                      recontado, primer_conteo, no_hay)
    values (v_id, (v_x ->> 'n')::int, (v_x ->> 'producto_id')::uuid, (v_x ->> 'peso')::numeric,
            (v_x ->> 'contada')::numeric, (v_x ->> 'saldo')::numeric, v_mov.id,
            coalesce((v_x ->> 'recontado')::boolean, false), (v_x ->> 'primer')::numeric, coalesce((v_x ->> 'no_hay')::boolean, false));
  end loop;
  perform privado.bitacora(case when p_inicial then 'CONTEO INICIAL GUARDADO' else 'CONTEO GUARDADO' end,
                           'conteos', v_codigo, jsonb_build_object('movimientos', v_ajustes, 'sin_costo', v_sin_ref, 'por_aprobar', p_por_aprobar));
  return jsonb_build_object('id', v_id, 'codigo', v_codigo, 'ajustes', v_ajustes, 'sin_costo', v_sin_ref);
end
$$;

-- =====================================================================================
-- RPC · CONTEO v3. Igual que v2 (validaciones, reconteo a ciegas) y además:
--   modo POR_APROBAR (lo pone public.enviar para quien no es administración): guarda el conteo por
--   aprobar sin tocar el kardex. Sin modo (o APLICAR): lo aplica de una vez.
--   F11: la zona ya tiene un conteo por aprobar. F12: otra persona tiene abierta la sesión de la zona.
--   Al guardar, cierra la sesión de la zona (la libera).
-- lineas: [{producto_id, cantidad?, unidades_compra?, peso_bruto_g?, recontado?, primer_conteo?, no_hay?}]
-- =====================================================================================
create or replace function public.registrar_conteo(p jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_fecha  date := privado.fecha_o_null(p ->> 'fecha');
  v_ubic   text := p ->> 'ubicacion';
  v_area   public.area_app;
  v_resp   uuid := privado.uuid_o_null(p ->> 'responsable_id');
  v_modo   text := case when p ->> 'modo' = 'POR_APROBAR' then 'POR_APROBAR' else 'APLICAR' end;
  f text[] := '{}'; b text[] := '{}'; a text[] := '{}';
  v_rechazo jsonb;
  v_x jsonb; v_n integer; v_prod record; v_cant numeric; v_peso numeric; v_tara record; v_saldo numeric;
  v_lineas jsonb := '[]';
  v_inicial boolean := coalesce(p ->> 'inicial', 'false') = 'true';
  v_unid numeric;
  v_umbral numeric := privado.parametro_num('UMBRAL_RECONTEO_PCT', 20);
  v_recontar jsonb := '[]'; v_recontado boolean;
  v_pend text; v_ses record; v_ap jsonb; v_id uuid; v_codigo text; v_borrador jsonb;
begin
  select u.area into v_area from public.ubicaciones u where u.codigo = v_ubic and u.activo;
  if v_area is null then raise exception 'Ubicación no válida: %', v_ubic; end if;
  if not privado.puede_operar(v_area) then
    raise exception 'Sin permiso para contar en %.', v_ubic using errcode = '42501';
  end if;
  if v_inicial and not (privado.tiene_rol('admin') or (v_area = 'BAR' and privado.tiene_rol('jefe_bar'))
                        or (v_area = 'COCINA' and privado.tiene_rol('chef'))) then
    raise exception 'El conteo inicial lo registra Administración o el jefe del área.' using errcode = '42501';
  end if;
  select * into f, a from privado.validar_fecha(v_fecha, p ->> 'fecha', f, a);
  if v_resp is null or not exists (select 1 from public.perfiles pe where pe.id = v_resp and pe.activo) then
    f := f || 'F1 · Falta el responsable del conteo.'::text;
  end if;
  select c.codigo into v_pend from public.conteos_por_aprobar c where c.ubicacion = v_ubic and c.estado = 'PENDIENTE';
  if v_pend is not null then
    f := f || ('F11 · Esta zona ya tiene un conteo esperando aprobación (' || v_pend
               || '). Administración debe aprobarlo o devolverlo antes de enviar otro.');
  end if;
  select s.id, s.responsable_id, s.borrador, pe.nombre into v_ses
    from public.conteo_sesiones s join public.perfiles pe on pe.id = s.responsable_id
   where s.ubicacion = v_ubic and s.estado = 'ABIERTA' and privado.sesion_vigente(s.actualizado_en);
  if v_ses.id is not null and v_ses.responsable_id is distinct from auth.uid() then
    f := f || ('F12 · Esta zona la está contando ' || v_ses.nombre || '. Pídale que envíe su conteo o tome el conteo desde la hoja.');
  end if;
  if jsonb_typeof(p -> 'lineas') <> 'array' or jsonb_array_length(p -> 'lineas') = 0 then
    f := f || 'F3 · No hay ninguna línea contada.'::text;
  end if;
  for v_x, v_n in select e.value, e.ordinality from jsonb_array_elements(coalesce(p -> 'lineas', '[]')) with ordinality e
  loop
    select pr.id, g.nombre, g.tipo, g.unidad_base, pr.contenido_base, pr.contenido_variable into v_prod
      from public.productos pr join public.genericos g on g.id = pr.generico_id
     where pr.id = privado.uuid_o_null(v_x ->> 'producto_id');
    if v_prod.id is null or v_prod.tipo in ('SIN_COSTO', 'BEBIDA', 'PLATO') then
      f := f || ('F5 · Línea ' || v_n || ': producto inexistente o que no se inventaría.'); continue;
    end if;
    if exists (select 1 from jsonb_array_elements(v_lineas) l where (l ->> 'producto_id')::uuid = v_prod.id) then
      f := f || ('F5 · Línea ' || v_n || ' (' || v_prod.nombre || '): el producto ya está en este conteo. Súmelo en una sola línea.'); continue;
    end if;
    if v_inicial and exists (select 1 from public.movimientos m where m.producto_id = v_prod.id and m.ubicacion = v_ubic) then
      f := f || ('F9 · Línea ' || v_n || ' (' || v_prod.nombre || '): ya tiene kardex en esta zona; su diferencia va en un conteo normal.'); continue;
    end if;
    v_peso := privado.num_o_null(v_x ->> 'peso_bruto_g');
    v_cant := privado.num_o_null(v_x ->> 'cantidad');
    v_unid := privado.num_o_null(v_x ->> 'unidades_compra');
    if v_unid is not null then
      if v_unid < 0 or v_prod.contenido_base is null then
        f := f || ('F6 · Línea ' || v_n || ' (' || v_prod.nombre || '): unidades no válidas o el producto no tiene contenido fijo; cuente en unidad base.'); continue;
      end if;
      v_cant := coalesce(v_cant, 0) + v_unid * v_prod.contenido_base;
    end if;
    if v_peso is not null then
      select t.tara_g, t.densidad_g_ml into v_tara from public.taras t where t.producto_id = v_prod.id;
      if v_tara.tara_g is null then
        f := f || ('F8 · Línea ' || v_n || ' (' || v_prod.nombre || '): no tiene tara registrada; no se puede convertir el peso.'); continue;
      end if;
      if v_prod.unidad_base = 'ml' and v_tara.densidad_g_ml is null then
        f := f || ('F8 · Línea ' || v_n || ' (' || v_prod.nombre || '): falta la densidad para pasar gramos a ml.'); continue;
      end if;
      if v_peso < v_tara.tara_g then
        f := f || ('F6 · Línea ' || v_n || ' (' || v_prod.nombre || '): pesa menos que la botella vacía (' || v_tara.tara_g || ' g).'); continue;
      end if;
      v_cant := coalesce(v_cant, 0) + case when v_prod.unidad_base = 'ml'
                                            then (v_peso - v_tara.tara_g) / v_tara.densidad_g_ml
                                            else v_peso - v_tara.tara_g end;
    end if;
    if v_cant is null or v_cant < 0 then
      f := f || ('F6 · Línea ' || v_n || ' (' || v_prod.nombre || '): cantidad contada no válida.'); continue;
    end if;
    select coalesce(sum(e.cantidad), 0) into v_saldo from public.existencias e where e.producto_id = v_prod.id and e.ubicacion = v_ubic;
    v_recontado := coalesce(v_x ->> 'recontado', 'false') = 'true';
    if not v_inicial and round(v_cant, 4) <> round(v_saldo, 4)
       and (v_saldo <= 0 or abs(v_cant - v_saldo) / v_saldo * 100 > v_umbral) then
      if not v_recontado then
        f := f || ('F10 · Línea ' || v_n || ' (' || v_prod.nombre || '): la diferencia con lo esperado pasa del '
                   || v_umbral || ' %. Recuéntelo y escríbalo de nuevo.');
        v_recontar := v_recontar || jsonb_build_object('producto_id', v_prod.id, 'contada', round(v_cant, 4));
        continue;
      end if;
      if v_modo = 'APLICAR' then
        a := a || ('Línea ' || v_n || ' (' || v_prod.nombre || '): recontado; queda el ajuste de '
                   || round(v_saldo, 2) || ' a ' || round(v_cant, 2) || '.');
      end if;
    end if;
    v_lineas := v_lineas || jsonb_build_object('n', v_n, 'producto_id', v_prod.id, 'peso', v_peso,
                                               'contada', round(v_cant, 4), 'saldo', v_saldo, 'recontado', v_recontado,
                                               'primer', privado.num_o_null(v_x ->> 'primer_conteo'),
                                               'no_hay', coalesce(v_x ->> 'no_hay', 'false') = 'true');
  end loop;

  v_rechazo := privado.rechazo('conteos', f, b, a, null);
  if v_rechazo is not null then return v_rechazo || jsonb_build_object('recontar', v_recontar); end if;

  if v_modo = 'POR_APROBAR' then
    v_id := gen_random_uuid();
    v_codigo := privado.siguiente_codigo('PEN-' || v_ubic || '-' || to_char(v_fecha, 'YYYYMMDD'));
    v_borrador := coalesce(v_ses.borrador, p -> 'borrador');
    insert into public.conteos_por_aprobar (id, codigo, tipo, ubicacion, area, fecha, responsable_id, observaciones, lineas, borrador)
    values (v_id, v_codigo, case when v_inicial then 'INICIAL' else 'NORMAL' end, v_ubic, v_area, v_fecha, v_resp,
            nullif(trim(p ->> 'observaciones'), ''), v_lineas, v_borrador);
    perform privado.cerrar_sesion_conteo(v_ubic, 'ENVIADA');
    perform privado.bitacora('CONTEO ENVIADO A APROBACIÓN', 'conteos', v_codigo, jsonb_build_object('lineas', jsonb_array_length(v_lineas)));
    return privado.resultado(true, v_id, v_codigo, f, b, a)
           || jsonb_build_object('por_aprobar', true, 'productos', jsonb_array_length(v_lineas));
  end if;

  v_ap := privado.aplicar_conteo(v_inicial, v_ubic, v_fecha, v_resp, p ->> 'observaciones', v_lineas, null);
  perform privado.cerrar_sesion_conteo(v_ubic, 'ENVIADA');
  if (v_ap ->> 'sin_costo')::int > 0 then
    a := a || ((v_ap ->> 'sin_costo') || ' producto(s) entraron sin costo de referencia: su primera compra fijará el promedio.');
  end if;
  return privado.resultado(true, (v_ap ->> 'id')::uuid, v_ap ->> 'codigo', f, b, a)
         || jsonb_build_object('ajustes', (v_ap ->> 'ajustes')::int, 'sin_costo', (v_ap ->> 'sin_costo')::int);
end
$$;

-- =====================================================================================
-- RPC · Resolver un conteo por aprobar (solo administración).
-- p: {id, decision: APROBAR | DEVOLVER | RECHAZAR, motivo}
-- =====================================================================================
create or replace function public.resolver_conteo(p jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_c public.conteos_por_aprobar;
  v_dec text := upper(coalesce(p ->> 'decision', ''));
  v_motivo text := nullif(trim(p ->> 'motivo'), '');
  v_min numeric := privado.parametro_num('MIN_MOTIVO_OVERRIDE', 15);
  v_ap jsonb; f text[] := '{}'; a text[] := '{}'; r record;
begin
  if not privado.tiene_rol('admin') then
    raise exception 'Solo administración aprueba conteos.' using errcode = '42501';
  end if;
  select * into v_c from public.conteos_por_aprobar where id = privado.uuid_o_null(p ->> 'id') for update;
  if v_c.id is null then raise exception 'No existe ese conteo por aprobar.'; end if;
  if v_c.estado <> 'PENDIENTE' then
    return privado.resultado(false, v_c.id, v_c.codigo, array['F2 · Este conteo ya se resolvió (' || lower(v_c.estado) || ').'], '{}', '{}');
  end if;
  if v_dec not in ('APROBAR', 'DEVOLVER', 'RECHAZAR') then raise exception 'Decisión no válida: %', v_dec; end if;
  if v_dec in ('DEVOLVER', 'RECHAZAR') and length(coalesce(v_motivo, '')) < v_min then
    return privado.resultado(false, v_c.id, v_c.codigo,
      array['F1 · Escriba el motivo (mínimo ' || v_min || ' caracteres): lo verá quien contó.'], '{}', '{}');
  end if;

  if v_dec = 'APROBAR' then
    if v_c.tipo = 'INICIAL' then
      for r in select g.nombre from jsonb_array_elements(v_c.lineas) l
                 join public.productos pr on pr.id = (l ->> 'producto_id')::uuid join public.genericos g on g.id = pr.generico_id
                where exists (select 1 from public.movimientos m where m.producto_id = pr.id and m.ubicacion = v_c.ubicacion)
      loop
        f := f || ('F9 · ' || r.nombre || ' ya tiene kardex en esta zona: devuelva el conteo para contarlo en un conteo normal.');
      end loop;
      if cardinality(f) > 0 then return privado.resultado(false, v_c.id, v_c.codigo, f, '{}', '{}'); end if;
    end if;
    v_ap := privado.aplicar_conteo(v_c.tipo = 'INICIAL', v_c.ubicacion, v_c.fecha, v_c.responsable_id, v_c.observaciones, v_c.lineas, v_c.id);
    update public.conteos_por_aprobar set estado = 'APROBADO', resuelto_por = auth.uid(), resuelto_en = now(),
           motivo = v_motivo, conteo_id = (v_ap ->> 'id')::uuid where id = v_c.id;
    perform privado.bitacora('CONTEO APROBADO', 'conteos', v_c.codigo, jsonb_build_object('conteo', v_ap ->> 'codigo'), v_motivo);
    if (v_ap ->> 'sin_costo')::int > 0 then
      a := a || ((v_ap ->> 'sin_costo') || ' producto(s) entraron sin costo de referencia: su primera compra fijará el promedio.');
    end if;
    return privado.resultado(true, (v_ap ->> 'id')::uuid, v_ap ->> 'codigo', '{}', '{}', a)
           || jsonb_build_object('ajustes', (v_ap ->> 'ajustes')::int);
  end if;

  update public.conteos_por_aprobar set estado = case when v_dec = 'DEVOLVER' then 'DEVUELTO' else 'RECHAZADO' end,
         resuelto_por = auth.uid(), resuelto_en = now(), motivo = v_motivo where id = v_c.id;
  perform privado.bitacora(case when v_dec = 'DEVOLVER' then 'CONTEO DEVUELTO' else 'CONTEO RECHAZADO' end, 'conteos', v_c.codigo, null, v_motivo);
  return privado.resultado(true, v_c.id, v_c.codigo, '{}', '{}', '{}');
end
$$;

-- Hoja de conteo v4: igual que la v3 de 20261205090000, con tiene_kardex por zona.
create or replace function public.hoja_conteo(p_ubicacion text)
returns table (producto_id uuid, codigo text, generico text, marca text, presentacion text, categoria text,
               unidad_base public.unidad_base, unidad_compra text, contenido_base numeric, contenido_variable boolean,
               tiene_tara boolean, tiene_kardex boolean, asignado boolean, orden integer, estado public.estado_catalogo,
               clase_abc public.clase_abc, ultimo_conteo date, toca boolean, en_hoja boolean)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_area public.area_app;
begin
  select u.area into v_area from public.ubicaciones u where u.codigo = p_ubicacion and u.activo;
  if v_area is null then raise exception 'Ubicación no válida: %', p_ubicacion; end if;
  if not privado.puede_operar(v_area) then
    raise exception 'Sin permiso para contar en %.', p_ubicacion using errcode = '42501';
  end if;

  return query
  with base as (
    select p.id, p.codigo, g.nombre, p.marca, p.presentacion, coalesce(c.nombre, 'Sin categoría') as cat, g.categoria as cat_codigo,
           g.unidad_base, p.unidad_compra, p.contenido_base, p.contenido_variable,
           exists (select 1 from public.taras t where t.producto_id = p.id and t.tara_g is not null) as tara,
           exists (select 1 from public.movimientos m where m.producto_id = p.id and m.ubicacion = p_ubicacion) as kardex,
           exists (select 1 from public.existencias e where e.producto_id = p.id and e.ubicacion = p_ubicacion) as en_zona,
           exists (select 1 from public.existencias e where e.producto_id = p.id and e.ubicacion = p_ubicacion and e.cantidad <> 0) as con_saldo,
           up.producto_id is not null as asig, up.orden, p.estado, p.clase_abc,
           (select max(co.fecha) from public.conteo_lineas cl join public.conteos co on co.id = cl.conteo_id
             where cl.producto_id = p.id and co.ubicacion = p_ubicacion) as ultimo
      from public.productos p
      join public.genericos g on g.id = p.generico_id
      left join public.categorias c on c.codigo = g.categoria
      left join public.ubicacion_productos up on up.producto_id = p.id and up.ubicacion = p_ubicacion and up.activo
     where p.activo and g.activo and g.area = v_area
       and g.tipo not in ('SIN_COSTO', 'BEBIDA', 'PLATO')
  )
  select b.id, b.codigo, b.nombre, b.marca, b.presentacion, b.cat, b.unidad_base, b.unidad_compra, b.contenido_base,
         b.contenido_variable, b.tara, b.kardex, b.asig, b.orden, b.estado, b.clase_abc, b.ultimo,
         b.en_zona and (b.ultimo is null or privado.hoy() - b.ultimo >= privado.dias_entre_conteos(b.clase_abc, b.cat_codigo, v_area)),
         b.asig or b.con_saldo
    from base b
   order by (not (b.asig or b.con_saldo)), (not b.asig), b.orden nulls last, (b.cat = 'Sin categoría'), b.cat, b.nombre, b.marca, b.presentacion;
end
$$;
