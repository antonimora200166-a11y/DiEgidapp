-- =====================================================================================
-- Tara de productos en gramos (10/12/2026)
-- registrar_tara dejaba densidad_estimada en null cuando el producto se cuenta en g (solo la
-- calculaba para ml) y taras.densidad_estimada es not null: registrar la tara de un tarro de
-- Tajín, canela o escarcha fallaba siempre. En g no hay densidad que estimar: queda en false.
-- Lo demás de la función no cambia.
-- =====================================================================================
create or replace function public.registrar_tara(p jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_prod record; v_t public.taras%rowtype;
  v_modo text := upper(coalesce(p ->> 'modo', ''));
  v_peso numeric := privado.num_o_null(p ->> 'peso_g');
  v_dens numeric := privado.num_o_null(p ->> 'densidad');
  v_d numeric; v_tara numeric; v_lleno numeric;
begin
  select pr.id, pr.codigo, pr.contenido_base, pr.contenido_variable, g.id as generico_id, g.nombre, g.area, g.unidad_base::text as ub, g.categoria
    into v_prod
    from public.productos pr join public.genericos g on g.id = pr.generico_id
   where pr.id = privado.uuid_o_null(p ->> 'producto_id') and pr.activo and g.activo;
  if v_prod.id is null then return jsonb_build_object('ok', false, 'error', 'Producto no encontrado.'); end if;
  if not privado.puede_operar(v_prod.area) then
    raise exception 'Sin permiso para registrar taras de %.', v_prod.area using errcode = '42501';
  end if;
  if v_prod.ub not in ('ml', 'g') then
    return jsonb_build_object('ok', false, 'error', v_prod.nombre || ' se cuenta en ' || v_prod.ub || ': no se pesa.');
  end if;
  if v_modo not in ('VACIA', 'LLENA') then return jsonb_build_object('ok', false, 'error', 'Escoge si pesaste la botella vacía o llena.'); end if;
  if v_peso is null or v_peso <= 0 or v_peso > 6000 then
    return jsonb_build_object('ok', false, 'error', 'Escribe el peso en gramos (entre 1 y 6.000).');
  end if;
  if v_dens is not null and (v_dens < 0.5 or v_dens > 2) then
    return jsonb_build_object('ok', false, 'error', 'La densidad va entre 0,5 y 2 g/ml.');
  end if;

  select * into v_t from public.taras where producto_id = v_prod.id;
  if v_t.tara_g is not null and not privado.edita_generico(v_prod.generico_id) then
    return jsonb_build_object('ok', false, 'error', v_prod.nombre || ' ya tiene tara (' || v_t.tara_g || ' g): solo el jefe del área la cambia.');
  end if;

  v_d := case when v_prod.ub = 'g' then 1 else coalesce(v_dens, v_t.densidad_g_ml, privado.densidad_tipica(v_prod.nombre, v_prod.categoria)) end;
  if v_modo = 'VACIA' then
    v_tara := v_peso;
  else
    if v_prod.contenido_base is null or v_prod.contenido_variable then
      return jsonb_build_object('ok', false, 'error', 'Esta presentación no tiene un contenido fijo: pesa la botella vacía.');
    end if;
    v_lleno := v_prod.contenido_base * v_d;
    v_tara := round(v_peso - v_lleno);
    if v_tara < 50 then
      return jsonb_build_object('ok', false, 'error',
        'Con ' || v_peso || ' g la botella pesaría menos que su contenido (' || round(v_lleno) || ' g de ' || v_prod.contenido_base || ' '
        || v_prod.ub || '). Revisa que esté llena y sellada, y que sea la presentación correcta.');
    end if;
  end if;

  insert into public.taras (producto_id, tara_g, densidad_g_ml, densidad_estimada, medido_por, medido_en)
  values (v_prod.id, v_tara, case when v_prod.ub = 'ml' then v_d end,
          case when v_prod.ub = 'ml' then v_dens is null and coalesce(v_t.densidad_estimada, v_t.densidad_g_ml is null) else false end,
          auth.uid(), privado.hoy())
  on conflict (producto_id) do update
    set tara_g = excluded.tara_g, densidad_g_ml = excluded.densidad_g_ml, densidad_estimada = excluded.densidad_estimada,
        medido_por = excluded.medido_por, medido_en = excluded.medido_en;

  perform privado.bitacora('TARA REGISTRADA', 'taras', v_prod.codigo,
    jsonb_build_object('modo', v_modo, 'peso_g', v_peso, 'tara_g', v_tara, 'densidad', v_d, 'antes_g', v_t.tara_g));
  return jsonb_build_object('ok', true, 'tara_g', v_tara, 'densidad', v_d,
    'mensaje', 'Tara de ' || v_prod.nombre || ': ' || v_tara || ' g' ||
               case when v_modo = 'LLENA' then ' (calculada con ' || v_prod.contenido_base || ' ' || v_prod.ub || ' × ' || v_d || ' g/ml)' else '' end || '.');
end
$$;
revoke execute on function public.registrar_tara(jsonb) from public, anon;
grant execute on function public.registrar_tara(jsonb) to authenticated;
