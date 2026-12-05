-- =====================================================================================
-- SGI Di Égida · Contar con aprobación, zona bloqueada mientras se cuenta y zonas desde la app
-- (decisiones de Anthony, 05/12/2026)
-- · Sesión de conteo: al empezar a contar una zona se abre una sesión que guarda el borrador en
--   la base (se ve desde otro equipo) y BLOQUEA los movimientos de esa zona (recibir, trasladar,
--   producir, pérdidas, anulaciones) hasta que el conteo se envíe o se cancele. Administración o
--   el jefe del área pueden liberar una zona olvidada; la sesión vence sola tras
--   CONTEO_VENCE_HORAS sin cambios.
-- · Aprobación: el conteo que envía barra o cocina queda POR APROBAR y el kardex no cambia. Las
--   diferencias se calculan al enviarlo, contra el kardex de ese momento, y se aplican cuando
--   administración lo aprueba (lo que se movió después de enviarlo es real y se respeta).
--   Administración puede devolverlo para recontar (el borrador vuelve a la hoja) o rechazarlo.
--   El conteo que registra administración se aplica de una vez (ella misma es quien aprueba).
--   public.conteos sigue teniendo solo conteos aplicados: los informes no cambian.
-- · Zonas: administración crea, renombra y desactiva zonas y asigna sus productos en el orden del
--   recorrido. La hoja de conteo muestra solo lo asignado y lo que tiene saldo en la zona; lo
--   demás del área se puede agregar a mano desde la hoja (ya no aparece todo el área).
-- =====================================================================================

insert into public.parametros (clave, valor, descripcion)
select v.clave, v.valor, v.descripcion from (values
  ('CONTEO_VENCE_HORAS', '6', 'Horas sin cambios tras las que un conteo abierto deja de bloquear su zona.')
) as v (clave, valor, descripcion)
where not exists (select 1 from public.parametros p where p.clave = v.clave);

-- ---------------------------------------------------------------- conteos por aprobar
create table public.conteos_por_aprobar (
  id              uuid primary key default gen_random_uuid(),
  codigo          text not null unique,
  tipo            text not null check (tipo in ('NORMAL', 'INICIAL')),
  ubicacion       text not null references public.ubicaciones (codigo),
  area            public.area_app not null,
  fecha           date not null,
  responsable_id  uuid not null references public.perfiles (id),
  observaciones   text,
  lineas          jsonb not null,            -- validadas: n, producto_id, peso, contada, saldo, recontado, primer, no_hay
  borrador        jsonb,                     -- lo que tenía la hoja al enviar (para devolverlo)
  estado          text not null default 'PENDIENTE' check (estado in ('PENDIENTE', 'APROBADO', 'DEVUELTO', 'RECHAZADO')),
  enviado_por     uuid default auth.uid(),
  enviado_en      timestamptz not null default now(),
  resuelto_por    uuid references public.perfiles (id),
  resuelto_en     timestamptz,
  motivo          text,
  conteo_id       uuid references public.conteos (id),
  retomado_en     timestamptz                -- un devuelto se retoma cuando alguien vuelve a contar la zona
);
create unique index conteos_por_aprobar_uno_por_zona on public.conteos_por_aprobar (ubicacion) where estado = 'PENDIENTE';
create index conteos_por_aprobar_estado_idx on public.conteos_por_aprobar (estado, enviado_en desc);

alter table public.conteos
  add column aprobado_por    uuid references public.perfiles (id),
  add column aprobado_en     timestamptz,
  add column por_aprobar_id  uuid references public.conteos_por_aprobar (id);
alter table public.conteo_lineas add column no_hay boolean not null default false;

-- ---------------------------------------------------------------- sesiones de conteo
create table public.conteo_sesiones (
  id              uuid primary key default gen_random_uuid(),
  ubicacion       text not null references public.ubicaciones (codigo),
  area            public.area_app not null,
  estado          text not null default 'ABIERTA' check (estado in ('ABIERTA', 'CERRADA')),
  cierre          text check (cierre in ('ENVIADA', 'CANCELADA', 'LIBERADA', 'VENCIDA')),
  responsable_id  uuid not null references public.perfiles (id),
  iniciado_en     timestamptz not null default now(),
  actualizado_en  timestamptz not null default now(),
  borrador        jsonb not null default '{}',
  version         integer not null default 1,
  devuelto_de     uuid references public.conteos_por_aprobar (id),
  cerrado_por     uuid references public.perfiles (id),
  cerrado_en      timestamptz,
  motivo_cierre   text
);
create unique index conteo_sesiones_una_abierta on public.conteo_sesiones (ubicacion) where estado = 'ABIERTA';

alter table public.conteos_por_aprobar enable row level security;
alter table public.conteo_sesiones enable row level security;
revoke all on public.conteos_por_aprobar, public.conteo_sesiones from anon;
create policy conteos_por_aprobar_leer on public.conteos_por_aprobar for select to authenticated
  using (privado.tiene_rol('admin', 'auditor') or privado.opera_en(area));
create policy conteo_sesiones_leer on public.conteo_sesiones for select to authenticated
  using (privado.tiene_rol('admin', 'auditor') or privado.opera_en(area));
-- se escriben solo por las funciones de abajo

-- asignar productos a zonas: solo administración (antes podía cualquiera que editara el genérico)
drop policy ubicacion_productos_escribir on public.ubicacion_productos;
drop policy ubicacion_productos_editar on public.ubicacion_productos;
create policy ubicacion_productos_escribir on public.ubicacion_productos for insert to authenticated with check (privado.tiene_rol('admin'));
create policy ubicacion_productos_editar on public.ubicacion_productos for update to authenticated using (privado.tiene_rol('admin'));

-- ¿La sesión todavía bloquea? Abierta y con cambios dentro de CONTEO_VENCE_HORAS.
create or replace function privado.sesion_vigente(p_actualizado timestamptz)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select p_actualizado > now() - make_interval(hours => privado.parametro_num('CONTEO_VENCE_HORAS', 6)::integer)
$$;

create or replace function privado.hora(p_t timestamptz)
returns text language sql stable set search_path = '' as $$
  select to_char(p_t at time zone coalesce(privado.parametro('ZONA_HORARIA'), 'America/Bogota'), 'HH24:MI')
$$;

-- ---------------------------------------------------------------- bloqueo de la zona
-- Ningún movimiento entra a una zona que se está contando, salvo los del propio conteo.
create or replace function privado.bloqueo_por_conteo()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare r record;
begin
  if new.documento_tipo is distinct from 'CONTEO' then
    select u.nombre as zona, pe.nombre, s.iniciado_en into r
      from public.conteo_sesiones s
      join public.ubicaciones u on u.codigo = s.ubicacion
      join public.perfiles pe on pe.id = s.responsable_id
     where s.ubicacion = new.ubicacion and s.estado = 'ABIERTA' and privado.sesion_vigente(s.actualizado_en);
    if found then
      raise exception 'La zona «%» se está contando (%, desde las %). Espere a que envíe el conteo o pídale a administración que libere la zona.',
        r.zona, r.nombre, privado.hora(r.iniciado_en) using errcode = 'P0001';
    end if;
  end if;
  return new;
end
$$;
create trigger movimientos_bloqueo_conteo before insert on public.movimientos
  for each row execute function privado.bloqueo_por_conteo();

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
        select cr.costo_unitario_base into v_ref from public.costos_referencia cr where cr.producto_id = (v_x ->> 'producto_id')::uuid;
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

-- Cierra la sesión abierta de la zona (al enviar, cancelar o liberar).
create or replace function privado.cerrar_sesion_conteo(p_ubic text, p_cierre text, p_motivo text default null)
returns void
language sql security definer set search_path = ''
as $$
  update public.conteo_sesiones
     set estado = 'CERRADA', cierre = p_cierre, cerrado_por = auth.uid(), cerrado_en = now(), motivo_cierre = p_motivo
   where ubicacion = p_ubic and estado = 'ABIERTA'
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
    if v_inicial and exists (select 1 from public.movimientos m where m.producto_id = v_prod.id) then
      f := f || ('F9 · Línea ' || v_n || ' (' || v_prod.nombre || '): ya tiene kardex; su diferencia va en un conteo normal.'); continue;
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
                where exists (select 1 from public.movimientos m where m.producto_id = pr.id)
      loop
        f := f || ('F9 · ' || r.nombre || ' ya tiene kardex: devuelva el conteo para contarlo en un conteo normal.');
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

-- =====================================================================================
-- RPC · Sesión de conteo: estado de una zona, guardar el borrador, tomar y cancelar.
-- =====================================================================================
create or replace function public.estado_conteo_zona(p_ubicacion text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_area public.area_app; v_s record; v_p record; v_d record; v jsonb := '{}';
begin
  select u.area into v_area from public.ubicaciones u where u.codigo = p_ubicacion and u.activo;
  if v_area is null then raise exception 'Ubicación no válida: %', p_ubicacion; end if;
  if not (privado.puede_operar(v_area) or privado.tiene_rol('auditor')) then
    raise exception 'Sin permiso para contar en %.', p_ubicacion using errcode = '42501';
  end if;
  select s.*, pe.nombre into v_s from public.conteo_sesiones s join public.perfiles pe on pe.id = s.responsable_id
   where s.ubicacion = p_ubicacion and s.estado = 'ABIERTA';
  if v_s.id is not null and (privado.sesion_vigente(v_s.actualizado_en) or v_s.responsable_id = auth.uid()) then
    v := v || jsonb_build_object('sesion', jsonb_build_object(
      'id', v_s.id, 'mia', v_s.responsable_id = auth.uid(), 'responsable', v_s.nombre,
      'iniciado_en', v_s.iniciado_en, 'actualizado_en', v_s.actualizado_en, 'version', v_s.version,
      'borrador', case when v_s.responsable_id = auth.uid() then v_s.borrador end));
  end if;
  select c.codigo, c.enviado_en, pe.nombre into v_p from public.conteos_por_aprobar c join public.perfiles pe on pe.id = c.responsable_id
   where c.ubicacion = p_ubicacion and c.estado = 'PENDIENTE';
  if v_p.codigo is not null then
    v := v || jsonb_build_object('pendiente', jsonb_build_object('codigo', v_p.codigo, 'responsable', v_p.nombre, 'enviado_en', v_p.enviado_en));
  end if;
  select c.id, c.codigo, c.motivo, c.borrador, c.resuelto_en into v_d from public.conteos_por_aprobar c
   where c.ubicacion = p_ubicacion and c.estado = 'DEVUELTO' and c.retomado_en is null
   order by c.resuelto_en desc limit 1;
  if v_d.id is not null then
    v := v || jsonb_build_object('devuelto', jsonb_build_object('id', v_d.id, 'codigo', v_d.codigo, 'motivo', v_d.motivo,
                                                                 'borrador', v_d.borrador, 'resuelto_en', v_d.resuelto_en));
  end if;
  return v;
end
$$;

-- Guarda el borrador de la hoja. La primera vez abre la sesión (y bloquea la zona).
-- p: {ubicacion, sesion_id?, borrador}
-- Responde ok, o {ok:false, ocupada | cerrada | pendiente} sin guardar.
create or replace function public.guardar_borrador_conteo(p jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_ubic text := p ->> 'ubicacion';
  v_area public.area_app;
  v_sid uuid := privado.uuid_o_null(p ->> 'sesion_id');
  v_s public.conteo_sesiones; v_ant record; v_pend text; v_dev uuid; v_nombre text;
begin
  select u.area into v_area from public.ubicaciones u where u.codigo = v_ubic and u.activo;
  if v_area is null then raise exception 'Ubicación no válida: %', v_ubic; end if;
  if not privado.puede_operar(v_area) then
    raise exception 'Sin permiso para contar en %.', v_ubic using errcode = '42501';
  end if;
  if jsonb_typeof(p -> 'borrador') is distinct from 'object' then raise exception 'Borrador no válido.'; end if;
  select c.codigo into v_pend from public.conteos_por_aprobar c where c.ubicacion = v_ubic and c.estado = 'PENDIENTE';
  if v_pend is not null then return jsonb_build_object('ok', false, 'pendiente', v_pend); end if;

  select * into v_s from public.conteo_sesiones where ubicacion = v_ubic and estado = 'ABIERTA' for update;
  -- la de otra persona que ya venció se cierra sola
  if v_s.id is not null and v_s.responsable_id <> auth.uid() and not privado.sesion_vigente(v_s.actualizado_en) then
    update public.conteo_sesiones set estado = 'CERRADA', cierre = 'VENCIDA', cerrado_en = now() where id = v_s.id;
    v_s := null;
  end if;

  if v_s.id is null then
    -- el equipo creía tener una sesión que otra persona cerró: no se abre otra a escondidas
    if v_sid is not null then
      select s.cierre, pe.nombre into v_ant from public.conteo_sesiones s left join public.perfiles pe on pe.id = s.cerrado_por
       where s.id = v_sid and s.estado = 'CERRADA';
      if v_ant.cierre in ('LIBERADA', 'ENVIADA') then
        return jsonb_build_object('ok', false, 'cerrada', v_ant.cierre, 'por', v_ant.nombre);
      end if;
    end if;
    select c.id into v_dev from public.conteos_por_aprobar c
     where c.ubicacion = v_ubic and c.estado = 'DEVUELTO' and c.retomado_en is null order by c.resuelto_en desc limit 1;
    if v_dev is not null then update public.conteos_por_aprobar set retomado_en = now() where id = v_dev; end if;
    insert into public.conteo_sesiones (ubicacion, area, responsable_id, borrador, devuelto_de)
    values (v_ubic, v_area, auth.uid(), p -> 'borrador', v_dev) returning * into v_s;
    perform privado.bitacora('CONTEO ABIERTO', 'conteo_sesiones', v_ubic, null);
    return jsonb_build_object('ok', true, 'sesion_id', v_s.id, 'version', v_s.version, 'nueva', true);
  end if;

  if v_s.responsable_id <> auth.uid() then
    select nombre into v_nombre from public.perfiles where id = v_s.responsable_id;
    return jsonb_build_object('ok', false, 'ocupada', jsonb_build_object('responsable', v_nombre, 'iniciado_en', v_s.iniciado_en,
                                                                         'actualizado_en', v_s.actualizado_en));
  end if;
  update public.conteo_sesiones set borrador = p -> 'borrador', version = version + 1, actualizado_en = now()
   where id = v_s.id returning * into v_s;
  return jsonb_build_object('ok', true, 'sesion_id', v_s.id, 'version', v_s.version);
end
$$;

-- Tomar el conteo de otra persona (cambió de equipo, se fue de turno): sigue con su borrador.
create or replace function public.tomar_conteo(p_ubicacion text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_area public.area_app; v_s public.conteo_sesiones; v_antes text;
begin
  select u.area into v_area from public.ubicaciones u where u.codigo = p_ubicacion and u.activo;
  if v_area is null then raise exception 'Ubicación no válida: %', p_ubicacion; end if;
  if not privado.puede_operar(v_area) then
    raise exception 'Sin permiso para contar en %.', p_ubicacion using errcode = '42501';
  end if;
  select * into v_s from public.conteo_sesiones where ubicacion = p_ubicacion and estado = 'ABIERTA' for update;
  if v_s.id is null then return jsonb_build_object('ok', false, 'error', 'Esta zona ya no tiene un conteo abierto.'); end if;
  select nombre into v_antes from public.perfiles where id = v_s.responsable_id;
  update public.conteo_sesiones set responsable_id = auth.uid(), version = version + 1, actualizado_en = now()
   where id = v_s.id returning * into v_s;
  perform privado.bitacora('TOMÓ CONTEO', 'conteo_sesiones', p_ubicacion, jsonb_build_object('antes', v_antes));
  return jsonb_build_object('ok', true, 'sesion_id', v_s.id, 'version', v_s.version, 'borrador', v_s.borrador);
end
$$;

-- Cancelar (quien cuenta) o liberar (administración o el jefe del área) el conteo abierto de una zona.
create or replace function public.cancelar_conteo(p_ubicacion text, p_motivo text default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_area public.area_app; v_s public.conteo_sesiones; v_mia boolean;
begin
  select u.area into v_area from public.ubicaciones u where u.codigo = p_ubicacion;
  if v_area is null then raise exception 'Ubicación no válida: %', p_ubicacion; end if;
  select * into v_s from public.conteo_sesiones where ubicacion = p_ubicacion and estado = 'ABIERTA' for update;
  if v_s.id is null then return jsonb_build_object('ok', true, 'nada', true); end if;
  v_mia := v_s.responsable_id = auth.uid();
  if not (v_mia or privado.tiene_rol('admin') or (v_area = 'BAR' and privado.tiene_rol('jefe_bar'))
          or (v_area = 'COCINA' and privado.tiene_rol('chef'))) then
    raise exception 'Solo quien cuenta, el jefe del área o administración liberan la zona.' using errcode = '42501';
  end if;
  perform privado.cerrar_sesion_conteo(p_ubicacion, case when v_mia then 'CANCELADA' else 'LIBERADA' end, nullif(trim(p_motivo), ''));
  perform privado.bitacora(case when v_mia then 'CONTEO CANCELADO' else 'ZONA LIBERADA' end, 'conteo_sesiones', p_ubicacion, null, nullif(trim(p_motivo), ''));
  return jsonb_build_object('ok', true);
end
$$;

-- Estado de cada zona para la lista de Contar: quién la cuenta, si espera aprobación, si fue devuelta.
create or replace function public.estado_zonas_conteo()
returns table (ubicacion text, contando_por text, contando_desde timestamptz, contando_mia boolean,
               pendiente text, devuelto text)
language sql stable security definer set search_path = ''
as $$
  select u.codigo,
         (select pe.nombre from public.conteo_sesiones s join public.perfiles pe on pe.id = s.responsable_id
           where s.ubicacion = u.codigo and s.estado = 'ABIERTA' and privado.sesion_vigente(s.actualizado_en)),
         (select s.iniciado_en from public.conteo_sesiones s
           where s.ubicacion = u.codigo and s.estado = 'ABIERTA' and privado.sesion_vigente(s.actualizado_en)),
         coalesce((select s.responsable_id = auth.uid() from public.conteo_sesiones s
           where s.ubicacion = u.codigo and s.estado = 'ABIERTA' and privado.sesion_vigente(s.actualizado_en)), false),
         (select c.codigo from public.conteos_por_aprobar c where c.ubicacion = u.codigo and c.estado = 'PENDIENTE'),
         (select c.motivo from public.conteos_por_aprobar c where c.ubicacion = u.codigo and c.estado = 'DEVUELTO'
             and c.retomado_en is null order by c.resuelto_en desc limit 1)
    from public.ubicaciones u
   where u.activo and (privado.opera_en(u.area) or privado.tiene_rol('auditor'))
$$;

-- =====================================================================================
-- RPC · Bandeja de aprobación (administración).
-- =====================================================================================
create or replace function public.conteos_por_aprobar_lista()
returns table (id uuid, codigo text, tipo text, ubicacion text, zona text, area public.area_app, fecha date,
               responsable text, enviado_en timestamptz, productos integer, con_diferencia integer, valor_neto numeric)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not privado.tiene_rol('admin') then
    raise exception 'Solo administración aprueba conteos.' using errcode = '42501';
  end if;
  return query
  select c.id, c.codigo, c.tipo, c.ubicacion, u.nombre, c.area, c.fecha, pe.nombre, c.enviado_en,
         jsonb_array_length(c.lineas),
         (select count(*)::int from jsonb_array_elements(c.lineas) l
           where c.tipo = 'NORMAL' and round((l ->> 'contada')::numeric - (l ->> 'saldo')::numeric, 4) <> 0),
         (select round(sum(case when c.tipo = 'INICIAL' then (l ->> 'contada')::numeric
                                else (l ->> 'contada')::numeric - (l ->> 'saldo')::numeric end
                           * coalesce(cp.costo_promedio, cr.costo_unitario_base, 0)), 0)
            from jsonb_array_elements(c.lineas) l
            left join public.costos_producto cp on cp.producto_id = (l ->> 'producto_id')::uuid
            left join public.costos_referencia cr on cr.producto_id = (l ->> 'producto_id')::uuid)
    from public.conteos_por_aprobar c
    join public.ubicaciones u on u.codigo = c.ubicacion
    join public.perfiles pe on pe.id = c.responsable_id
   where c.estado = 'PENDIENTE'
   order by c.enviado_en;
end
$$;

create or replace function public.detalle_conteo_por_aprobar(p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v jsonb;
begin
  if not privado.tiene_rol('admin') then
    raise exception 'Solo administración aprueba conteos.' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'id', c.id, 'codigo', c.codigo, 'tipo', c.tipo, 'estado', c.estado, 'ubicacion', c.ubicacion, 'zona', u.nombre,
    'area', c.area, 'fecha', c.fecha, 'responsable', pe.nombre, 'enviado_en', c.enviado_en,
    'observaciones', c.observaciones, 'motivo', c.motivo, 'conteo_id', c.conteo_id,
    'lineas', (select coalesce(jsonb_agg(jsonb_build_object(
        'n', (l ->> 'n')::int, 'producto_id', pr.id, 'codigo', pr.codigo, 'nombre', g.nombre, 'marca', pr.marca,
        'presentacion', pr.presentacion, 'unidad', g.unidad_base,
        'contada', (l ->> 'contada')::numeric, 'saldo', (l ->> 'saldo')::numeric,
        'diferencia', case when c.tipo = 'INICIAL' then (l ->> 'contada')::numeric
                           else (l ->> 'contada')::numeric - (l ->> 'saldo')::numeric end,
        'costo', coalesce(cp.costo_promedio, cr.costo_unitario_base),
        'recontado', coalesce((l ->> 'recontado')::boolean, false), 'primer', (l ->> 'primer')::numeric,
        'no_hay', coalesce((l ->> 'no_hay')::boolean, false), 'peso', (l ->> 'peso')::numeric)
        order by (l ->> 'n')::int), '[]')
        from jsonb_array_elements(c.lineas) l
        join public.productos pr on pr.id = (l ->> 'producto_id')::uuid
        join public.genericos g on g.id = pr.generico_id
        left join public.costos_producto cp on cp.producto_id = pr.id
        left join public.costos_referencia cr on cr.producto_id = pr.id))
    into v
    from public.conteos_por_aprobar c
    join public.ubicaciones u on u.codigo = c.ubicacion
    join public.perfiles pe on pe.id = c.responsable_id
   where c.id = p_id;
  if v is null then raise exception 'No existe ese conteo por aprobar.'; end if;
  return v;
end
$$;

-- =====================================================================================
-- Hoja de conteo v3: devuelve todo lo inventariable del área con en_hoja, que dice si va en la
-- lista (asignado a la zona o con saldo en ella). Lo demás se agrega a mano desde la hoja.
-- Conserva la frecuencia por categoría de 20261109200000 (botellas del bar cada semana).
-- =====================================================================================
drop function public.hoja_conteo(text);
create function public.hoja_conteo(p_ubicacion text)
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
           exists (select 1 from public.movimientos m where m.producto_id = p.id) as kardex,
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

-- =====================================================================================
-- RPC · Zonas (solo administración): crear, renombrar, activar/desactivar y asignar productos.
-- =====================================================================================
create or replace function public.guardar_zona(p jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_cod text := nullif(upper(trim(p ->> 'codigo')), '');
  v_nombre text := nullif(trim(p ->> 'nombre'), '');
  v_area public.area_app;
  v_activo boolean := coalesce((p ->> 'activo')::boolean, true);
  v_z public.ubicaciones; v_base text; v_pal text[]; v_i integer := 1; v_n integer;
begin
  if not privado.tiene_rol('admin') then
    raise exception 'Solo administración crea y cambia zonas.' using errcode = '42501';
  end if;
  if v_nombre is null or length(v_nombre) < 3 then
    return jsonb_build_object('ok', false, 'error', 'Escriba el nombre de la zona (mínimo 3 letras).');
  end if;

  if v_cod is null then
    begin v_area := (p ->> 'area')::public.area_app;
    exception when others then return jsonb_build_object('ok', false, 'error', 'Elija el área: Bar o Cocina.'); end;
    if v_area is null then return jsonb_build_object('ok', false, 'error', 'Elija el área: Bar o Cocina.'); end if;
    if exists (select 1 from public.ubicaciones u where u.area = v_area and lower(u.nombre) = lower(v_nombre)) then
      return jsonb_build_object('ok', false, 'error', 'Ya hay una zona con ese nombre en ' || case when v_area = 'BAR' then 'Bar' else 'Cocina' end || '.');
    end if;
    -- código: prefijo del área + iniciales del nombre (Nevera de vinos → BAR_NDV), con número si se repite
    v_pal := array(select x from unnest(regexp_split_to_array(
               upper(translate(v_nombre, 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunAEIOUUN')), '[^A-Z0-9]+')) x where x <> '');
    v_base := (case when v_area = 'BAR' then 'BAR_' else 'COC_' end)
              || case when cardinality(v_pal) = 1 then left(v_pal[1], 4)
                      else left(array_to_string(array(select left(x, 1) from unnest(v_pal) x), ''), 5) end;
    v_cod := v_base;
    while exists (select 1 from public.ubicaciones u where u.codigo = v_cod) loop
      v_i := v_i + 1; v_cod := v_base || v_i;
    end loop;
    insert into public.ubicaciones (codigo, nombre, area, activo) values (v_cod, v_nombre, v_area, true) returning * into v_z;
    perform privado.bitacora('ZONA CREADA', 'ubicaciones', v_cod, jsonb_build_object('nombre', v_nombre));
    return jsonb_build_object('ok', true, 'codigo', v_cod, 'nueva', true);
  end if;

  select * into v_z from public.ubicaciones where codigo = v_cod for update;
  if v_z.codigo is null then return jsonb_build_object('ok', false, 'error', 'No existe la zona ' || v_cod || '.'); end if;
  if exists (select 1 from public.ubicaciones u where u.area = v_z.area and u.codigo <> v_cod and lower(u.nombre) = lower(v_nombre)) then
    return jsonb_build_object('ok', false, 'error', 'Ya hay otra zona con ese nombre.');
  end if;
  if v_z.activo and not v_activo then
    select count(*) into v_n from public.existencias e where e.ubicacion = v_cod and round(e.cantidad, 4) <> 0;
    if v_n > 0 then
      return jsonb_build_object('ok', false, 'error', 'La zona tiene existencias (' || v_n || ' producto(s)): trasládelas antes de desactivarla.');
    end if;
    if exists (select 1 from public.conteo_sesiones s where s.ubicacion = v_cod and s.estado = 'ABIERTA')
       or exists (select 1 from public.conteos_por_aprobar c where c.ubicacion = v_cod and c.estado = 'PENDIENTE') then
      return jsonb_build_object('ok', false, 'error', 'La zona tiene un conteo abierto o por aprobar: resuélvalo antes de desactivarla.');
    end if;
  end if;
  update public.ubicaciones set nombre = v_nombre, activo = v_activo where codigo = v_cod;
  perform privado.bitacora('ZONA EDITADA', 'ubicaciones', v_cod, jsonb_build_object('nombre', v_nombre, 'activo', v_activo));
  return jsonb_build_object('ok', true, 'codigo', v_cod);
end
$$;

-- Reemplaza la lista de productos de la zona, en el orden dado (el recorrido de la hoja).
create or replace function public.asignar_productos_zona(p_ubicacion text, p_productos uuid[])
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_area public.area_app; r record; v_err text[] := '{}';
begin
  if not privado.tiene_rol('admin') then
    raise exception 'Solo administración asigna productos a las zonas.' using errcode = '42501';
  end if;
  select u.area into v_area from public.ubicaciones u where u.codigo = p_ubicacion;
  if v_area is null then raise exception 'Ubicación no válida: %', p_ubicacion; end if;
  p_productos := coalesce(p_productos, '{}');
  if (select count(distinct x) from unnest(p_productos) x) <> cardinality(p_productos) then
    return jsonb_build_object('ok', false, 'error', 'Hay un producto repetido en la lista.');
  end if;
  for r in select x.id, pr.id as pid, g.nombre, g.area, g.tipo from unnest(p_productos) as x(id)
             left join public.productos pr on pr.id = x.id left join public.genericos g on g.id = pr.generico_id
  loop
    if r.pid is null then v_err := v_err || 'Un producto de la lista no existe.'::text;
    elsif r.area <> v_area then v_err := v_err || (r.nombre || ' es de otra área.');
    elsif r.tipo in ('SIN_COSTO', 'BEBIDA', 'PLATO') then v_err := v_err || (r.nombre || ' no se inventaría.');
    end if;
  end loop;
  if cardinality(v_err) > 0 then return jsonb_build_object('ok', false, 'error', array_to_string(v_err, ' ')); end if;

  update public.ubicacion_productos set activo = false
   where ubicacion = p_ubicacion and activo and producto_id <> all (p_productos);
  insert into public.ubicacion_productos (ubicacion, producto_id, orden, activo)
  select p_ubicacion, x.id, x.n::int, true from unnest(p_productos) with ordinality as x(id, n)
  on conflict (ubicacion, producto_id) do update set orden = excluded.orden, activo = true;
  perform privado.bitacora('ZONA PRODUCTOS', 'ubicaciones', p_ubicacion, jsonb_build_object('productos', cardinality(p_productos)));
  return jsonb_build_object('ok', true, 'asignados', cardinality(p_productos));
end
$$;

create or replace function public.zonas_resumen()
returns table (codigo text, nombre text, area public.area_app, activo boolean, asignados integer, con_existencias integer,
               contando boolean, pendiente boolean)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not privado.tiene_rol('admin') then
    raise exception 'Solo administración crea y cambia zonas.' using errcode = '42501';
  end if;
  return query
  select u.codigo, u.nombre, u.area, u.activo,
         (select count(*)::int from public.ubicacion_productos up where up.ubicacion = u.codigo and up.activo),
         (select count(*)::int from public.existencias e where e.ubicacion = u.codigo and round(e.cantidad, 4) <> 0),
         exists (select 1 from public.conteo_sesiones s where s.ubicacion = u.codigo and s.estado = 'ABIERTA' and privado.sesion_vigente(s.actualizado_en)),
         exists (select 1 from public.conteos_por_aprobar c where c.ubicacion = u.codigo and c.estado = 'PENDIENTE')
    from public.ubicaciones u
   order by u.area, not u.activo, u.nombre;
end
$$;

-- Productos del área para el editor de la zona: asignados (en orden) y los demás, con su saldo ahí.
create or replace function public.productos_zona(p_ubicacion text)
returns table (producto_id uuid, codigo text, generico text, marca text, presentacion text, categoria text,
               unidad_base public.unidad_base, asignado boolean, orden integer, existencia numeric)
language plpgsql stable security definer set search_path = ''
as $$
declare v_area public.area_app;
begin
  if not privado.tiene_rol('admin') then
    raise exception 'Solo administración asigna productos a las zonas.' using errcode = '42501';
  end if;
  select u.area into v_area from public.ubicaciones u where u.codigo = p_ubicacion;
  if v_area is null then raise exception 'Ubicación no válida: %', p_ubicacion; end if;
  return query
  select p.id, p.codigo, g.nombre, p.marca, p.presentacion, coalesce(c.nombre, 'Sin categoría'), g.unidad_base,
         up.producto_id is not null, up.orden,
         (select e.cantidad from public.existencias e where e.producto_id = p.id and e.ubicacion = p_ubicacion)
    from public.productos p
    join public.genericos g on g.id = p.generico_id
    left join public.categorias c on c.codigo = g.categoria
    left join public.ubicacion_productos up on up.producto_id = p.id and up.ubicacion = p_ubicacion and up.activo
   where p.activo and g.activo and g.area = v_area and g.tipo not in ('SIN_COSTO', 'BEBIDA', 'PLATO')
   order by up.orden nulls last, g.nombre, p.marca, p.presentacion;
end
$$;

-- =====================================================================================
-- Puerta única v2: igual que la de 20261112090000 y, en el conteo, decide el modo: quien no es
-- administración lo deja POR APROBAR. La app no puede escoger el modo.
-- =====================================================================================
create or replace function public.enviar(p_clave uuid, p_funcion text, p jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_res      jsonb;
  v_prev     jsonb;
  v_desde    bigint;
  v_rev      jsonb := '[]';
  v_conf     uuid[];
  v_err      text;
  v_area     public.area_app;
  v_filas    integer := 0;
  r          record;
begin
  if p_funcion not in ('registrar_recepcion', 'registrar_conteo', 'registrar_baja', 'registrar_traslado',
                       'registrar_lote', 'registrar_baja_carta', 'anular_documento') then
    raise exception 'Función no válida: %', p_funcion;
  end if;
  p := coalesce(p, '{}');
  if p_funcion = 'registrar_conteo' then
    p := (p - 'modo') || jsonb_build_object('modo', case when privado.tiene_rol('admin') then 'APLICAR' else 'POR_APROBAR' end);
  end if;

  -- 1 · envío único (un segundo envío con la misma clave espera al primero y devuelve su resultado)
  if p_clave is not null then
    insert into public.envios (clave, funcion) values (p_clave, p_funcion) on conflict (clave) do nothing;
    get diagnostics v_filas = row_count;
    if v_filas = 0 then
      select resultado into v_prev from public.envios where clave = p_clave;
      if v_prev is not null then return v_prev || jsonb_build_object('repetido', true); end if;
      return privado.resultado(false, null, null, array['Este envío ya se está procesando. Espere un momento.'], '{}', '{}');
    end if;
  end if;

  -- 2 · PIN
  if privado.parametro('EXIGIR_PIN') = 'SI' then
    if p_funcion = 'registrar_baja_carta' and privado.uuid_o_null(p ->> 'autorizado_por') is not null then
      v_err := privado.revisar_pin(privado.uuid_o_null(p ->> 'autorizado_por'), p ->> 'pin_autoriza');
    elsif p_funcion = 'anular_documento' then
      v_err := privado.revisar_pin(auth.uid(), p ->> 'pin');
    end if;
    if v_err is not null then
      if p_clave is not null then delete from public.envios where clave = p_clave; end if;
      return privado.resultado(false, null, null, array['F1 · ' || v_err], '{}', '{}') || jsonb_build_object('pin', true);
    end if;
  end if;
  p := p - 'pin' - 'pin_autoriza';

  select coalesce(array_agg(privado.uuid_o_null(x)) filter (where privado.uuid_o_null(x) is not null), '{}') into v_conf
    from jsonb_array_elements_text(coalesce(p -> 'confirmados', '[]')) x;
  select coalesce(max(id), 0) into v_desde from public.movimientos;

  -- 3 · registrar y revisar; si algo pide confirmación, se deshace todo lo de este bloque
  begin
    v_res := case p_funcion
      when 'registrar_recepcion'  then public.registrar_recepcion(p)
      when 'registrar_conteo'     then public.registrar_conteo(p)
      when 'registrar_baja'       then public.registrar_baja(p)
      when 'registrar_traslado'   then public.registrar_traslado(p)
      when 'registrar_lote'       then public.registrar_lote(p)
      when 'registrar_baja_carta' then public.registrar_baja_carta(p)
      when 'anular_documento'     then public.anular_documento(p ->> 'tipo', privado.uuid_o_null(p ->> 'id'), p ->> 'motivo',
                                                               privado.uuid_o_null(p ->> 'linea_id'))
    end;
    if coalesce((v_res ->> 'ok')::boolean, false) and p_funcion <> 'anular_documento' then
      v_rev := privado.revisiones_envio(p_funcion, p, v_desde, v_conf);
      if jsonb_array_length(v_rev) > 0 then
        raise exception using errcode = 'SGREV', message = 'revisar';
      end if;
    end if;
  exception when sqlstate 'SGREV' then
    if p_clave is not null then delete from public.envios where clave = p_clave; end if;
    return privado.resultado(false, null, null,
             array(select e ->> 'mensaje' from jsonb_array_elements(v_rev) e), '{}', '{}')
           || jsonb_build_object('revisar', v_rev);
  end;

  if coalesce((v_res ->> 'ok')::boolean, false) then
    for r in select pr.id, pr.codigo, g.area from public.productos pr join public.genericos g on g.id = pr.generico_id
              where pr.id = any (v_conf) loop
      perform privado.bitacora('CONFIRMÓ CANTIDAD O CONTENIDO', p_funcion, coalesce(v_res ->> 'codigo', ''),
                               jsonb_build_object('producto', r.codigo));
      if p_funcion in ('registrar_recepcion', 'registrar_conteo') and privado.verifica_area(r.area) then
        perform privado.marcar_verificado(r.id);
      end if;
    end loop;
    if p_clave is not null then update public.envios set resultado = v_res where clave = p_clave; end if;
  elsif p_clave is not null then
    delete from public.envios where clave = p_clave;   -- se corrige y se vuelve a enviar con la misma clave
  end if;
  return v_res;
end
$$;

-- ---------------------------------------------------------------- permisos
revoke execute on function public.registrar_conteo(jsonb) from public, anon, authenticated;
revoke execute on function public.resolver_conteo(jsonb), public.estado_conteo_zona(text), public.guardar_borrador_conteo(jsonb),
  public.tomar_conteo(text), public.cancelar_conteo(text, text), public.estado_zonas_conteo(), public.conteos_por_aprobar_lista(),
  public.detalle_conteo_por_aprobar(uuid), public.hoja_conteo(text), public.guardar_zona(jsonb),
  public.asignar_productos_zona(text, uuid[]), public.zonas_resumen(), public.productos_zona(text), public.enviar(uuid, text, jsonb)
  from public, anon;
grant execute on function public.resolver_conteo(jsonb), public.estado_conteo_zona(text), public.guardar_borrador_conteo(jsonb),
  public.tomar_conteo(text), public.cancelar_conteo(text, text), public.estado_zonas_conteo(), public.conteos_por_aprobar_lista(),
  public.detalle_conteo_por_aprobar(uuid), public.hoja_conteo(text), public.guardar_zona(jsonb),
  public.asignar_productos_zona(text, uuid[]), public.zonas_resumen(), public.productos_zona(text), public.enviar(uuid, text, jsonb)
  to authenticated;
revoke execute on function privado.aplicar_conteo(boolean, text, date, uuid, text, jsonb, uuid),
  privado.cerrar_sesion_conteo(text, text, text) from public, anon, authenticated;
