-- =====================================================================================
-- SGI Di Égida · Un lote repartido en varias zonas (12/12/2026)
-- Al producir, una parte del lote se guarda en una zona y otra se lleva a otra (cuarto frío y
-- nevera de barra, por ejemplo). Antes había que guardar todo en una zona y luego trasladar.
-- Ahora registrar_lote recibe destinos[] = [{ubicacion, neto_g, unidades?, conservacion}]:
--   · las partes deben sumar el neto pesado (o las unidades, si el MPI se cuenta por unidades);
--   · cada parte entra al kardex en su zona, con su conservación y su vencimiento;
--   · lotes_produccion.ubicacion es la primera parte; conservacion la de la primera;
--     vence el más próximo de las partes.
-- Sin destinos[] todo sigue igual: una sola parte con ubicacion_destino y conservacion.
-- trazar: la partida de cada entrada del lote vence según la parte de su zona.
-- =====================================================================================

create table public.lote_destinos (
  lote_id        uuid not null references public.lotes_produccion (id),
  linea          integer not null,
  ubicacion      text not null references public.ubicaciones (codigo),
  cantidad_base  numeric not null check (cantidad_base > 0),
  neto_g         numeric check (neto_g > 0),
  conservacion   text check (conservacion in ('Ambiente', 'Refrigerado', 'Congelado')),
  vence          date,
  primary key (lote_id, linea),
  unique (lote_id, ubicacion)
);
comment on table public.lote_destinos is 'Partes de un lote: cuánto quedó en cada zona, con su conservación y vencimiento.';

create trigger lote_destinos_inmutable before update or delete on public.lote_destinos
  for each row execute function privado.bloquear_cambios();
alter table public.lote_destinos enable row level security;
revoke all on public.lote_destinos from anon;
revoke insert, update, delete, truncate on public.lote_destinos from authenticated;
create policy lote_destinos_leer on public.lote_destinos for select to authenticated using (privado.ve_costos());

-- los lotes ya guardados: una sola parte con todo el neto
insert into public.lote_destinos (lote_id, linea, ubicacion, cantidad_base, neto_g, conservacion, vence)
select l.id, 1, l.ubicacion, l.neto_base, l.neto_g, l.conservacion, l.vence
  from public.lotes_produccion l where l.neto_base > 0;

-- ---------------------------------------------------------------- partes de un lote (para la app)
create or replace function public.lote_destinos_de(p_lote uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_area public.area_app;
begin
  select l.area into v_area from public.lotes_produccion l where l.id = p_lote;
  if v_area is null then return '[]'; end if;
  if not privado.ve_area(v_area) then raise exception 'Sin permiso para ver lotes de %.', v_area using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('ubicacion', d.ubicacion, 'zona', u.nombre, 'cantidad', d.cantidad_base,
                                                       'neto_g', d.neto_g, 'conservacion', d.conservacion, 'vence', d.vence) order by d.linea)
                     from public.lote_destinos d join public.ubicaciones u on u.codigo = d.ubicacion
                    where d.lote_id = p_lote), '[]');
end
$$;
revoke execute on function public.lote_destinos_de(uuid) from public, anon;
grant execute on function public.lote_destinos_de(uuid) to authenticated;

create or replace function privado.trazar(m public.movimientos)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  o         public.movimientos;
  v_pend    numeric;
  v_toma    numeric;
  v_pref    uuid := privado.uuid_o_null(nullif(current_setting('sgi.origen_preferido', true), ''));
  v_tipo    text;
  v_vence   date;
  s         public.movimientos;
  r         record;
begin
  if m.tipo = 'REVERSA' then
    select * into o from public.movimientos where id = m.reversa_de;
    if o.cantidad < 0 then
      -- deshacer una salida: lo que salió vuelve a las mismas partidas
      insert into public.partida_consumos (partida_id, movimiento_id, producto_id, ubicacion, cantidad)
      select c.partida_id, m.id, c.producto_id, c.ubicacion, -c.cantidad from public.partida_consumos c where c.movimiento_id = o.id;
    else
      -- deshacer una entrada: sus partidas se consumen en lo que les queda; lo ya usado queda sin partida
      v_pend := o.cantidad;
      for r in select p.id, privado.restante_partida(p.id) as resto
                 from public.partidas p where p.movimiento_id = o.id
                order by p.creado_en, p.id loop
        exit when v_pend <= 0;
        continue when r.resto <= 0;
        v_toma := least(r.resto, v_pend);
        insert into public.partida_consumos (partida_id, movimiento_id, producto_id, ubicacion, cantidad)
        values (r.id, m.id, o.producto_id, o.ubicacion, v_toma);
        v_pend := v_pend - v_toma;
      end loop;
      if v_pend > 0 then
        insert into public.partida_consumos (partida_id, movimiento_id, producto_id, ubicacion, cantidad)
        values (null, m.id, o.producto_id, o.ubicacion, v_pend);
      end if;
    end if;
    return;
  end if;

  if m.cantidad > 0 then
    if m.tipo = 'TRASLADO_ENTRADA' then
      -- la salida del mismo traslado: sus partidas pasan a la zona de destino como hijas
      select * into s from public.movimientos x
       where x.tipo = 'TRASLADO_SALIDA' and x.documento_id = m.documento_id and x.producto_id = m.producto_id
         and x.cantidad = -m.cantidad and x.id < m.id
       order by x.id desc limit 1;   -- registrar_traslado anota la salida y enseguida su entrada
      if s.id is not null then
        for r in select c.partida_id, c.cantidad, p.origen_tipo, p.origen_doc, p.origen_linea, p.fecha, p.vence
                   from public.partida_consumos c left join public.partidas p on p.id = c.partida_id
                  where c.movimiento_id = s.id and c.cantidad > 0 order by c.id loop
          insert into public.partidas (producto_id, ubicacion, origen_tipo, origen_doc, origen_linea, movimiento_id, padre_id, fecha, vence, cantidad)
          values (m.producto_id, m.ubicacion, coalesce(r.origen_tipo, 'TRASLADO'), coalesce(r.origen_doc, m.documento_id), r.origen_linea,
                  m.id, r.partida_id, coalesce(r.fecha, m.fecha), r.vence, r.cantidad);
        end loop;
        return;
      end if;
    end if;
    v_tipo := case m.tipo when 'ENTRADA_COMPRA' then 'RECEPCION' when 'ENTRADA_PRODUCCION' then 'LOTE'
                          when 'SALDO_INICIAL' then 'SALDO_INICIAL' when 'AJUSTE_CONTEO_POSITIVO' then 'AJUSTE'
                          when 'TRASLADO_ENTRADA' then 'TRASLADO' else 'OTRO' end;
    v_vence := case v_tipo
                 when 'RECEPCION' then (select rl.vencimiento from public.recepcion_lineas rl where rl.id = m.linea_id)
                 when 'LOTE' then coalesce((select d.vence from public.lote_destinos d where d.lote_id = m.documento_id and d.ubicacion = m.ubicacion),
                                          (select l.vence from public.lotes_produccion l where l.id = m.documento_id)) end;
    insert into public.partidas (producto_id, ubicacion, origen_tipo, origen_doc, origen_linea, movimiento_id, fecha, vence, cantidad)
    values (m.producto_id, m.ubicacion, v_tipo, m.documento_id, m.linea_id, m.id, m.fecha, v_vence, m.cantidad);
    return;
  end if;

  -- salida: primero el origen escaneado, luego lo que vence primero, luego lo más viejo
  v_pend := -m.cantidad;
  for r in
    select p.id, privado.restante_partida(p.id) as resto
      from public.partidas p
     where p.producto_id = m.producto_id and p.ubicacion = m.ubicacion
     order by (v_pref is not null and p.origen_doc = v_pref) desc, p.vence nulls last, p.fecha, p.creado_en, p.id
  loop
    exit when v_pend <= 0;
    continue when r.resto <= 0;
    v_toma := least(r.resto, v_pend);
    insert into public.partida_consumos (partida_id, movimiento_id, producto_id, ubicacion, cantidad)
    values (r.id, m.id, m.producto_id, m.ubicacion, v_toma);
    v_pend := v_pend - v_toma;
  end loop;
  if v_pend > 0 then
    insert into public.partida_consumos (partida_id, movimiento_id, producto_id, ubicacion, cantidad)
    values (null, m.id, m.producto_id, m.ubicacion, v_pend);
  end if;
end
$$;
revoke execute on function privado.trazar(public.movimientos) from public;

-- ---------------------------------------------------------------- registrar un lote (v6)
-- Igual que la v5 (20261107180000) y además destinos[]: el lote se reparte entre varias zonas.
create or replace function public.registrar_lote(p jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_area     public.area_app;
  v_fecha    date := privado.fecha_o_null(p ->> 'fecha');
  v_ubic     text := coalesce(nullif(p ->> 'ubicacion_destino', ''), p ->> 'ubicacion');
  v_ulin     text; v_unom text;
  v_resp     uuid := privado.uuid_o_null(p ->> 'responsable_id');
  v_mpi      uuid := privado.uuid_o_null(p ->> 'producto_id');
  v_ficha    uuid := privado.uuid_o_null(p ->> 'ficha_id');
  v_neto_g   numeric := coalesce(privado.num_o_null(p ->> 'neto_g'), privado.num_o_null(p ->> 'neto'));
  v_und      numeric := privado.num_o_null(p ->> 'unidades');
  v_nfactor  numeric := privado.num_o_null(p ->> 'neto_factor');
  v_neto     numeric;            -- neto en la unidad base del MPI (lo que entra al kardex)
  v_cons     text := nullif(p ->> 'conservacion', '');
  v_motivo   text := nullif(trim(p ->> 'motivo_forzado'), '');
  f text[] := '{}'; b text[] := '{}'; a text[] := '{}';
  v_rechazo  jsonb;
  v_id       uuid := gen_random_uuid();
  v_codigo   text;
  v_mpi_rec  record;
  v_c        jsonb; v_n integer; v_ref text; v_prod record;
  v_gr       numeric; v_cant numeric; v_unidad text; v_base numeric; v_factor numeric; v_merma numeric; v_merma_total numeric := 0;
  v_entrada_g numeric := 0;
  v_saldo    numeric;
  v_lineas   jsonb := '[]';
  v_l        jsonb;
  v_mov      public.movimientos;
  v_total    numeric := 0;
  v_sin_costo integer := 0;
  v_rend     numeric; v_rend_ficha numeric; v_neto_ficha numeric; v_suma_ficha numeric; v_desvio numeric;
  v_cu       numeric;
  v_estado   text;
  v_vida     integer;
  v_vence    date;
  v_conv     jsonb := '[]';      -- conversiones g → unidad base declaradas en este lote
  v_dest     jsonb;              -- las partes tal como llegan: [{ubicacion, neto_g, unidades?, conservacion}]
  v_partes   jsonb := '[]';      -- las partes validadas, con su cantidad en unidad base y su vencimiento
  v_d        jsonb; v_dn integer; v_ndest integer;
  v_dubic    text; v_dg numeric; v_du numeric; v_dcons text; v_dvida integer; v_dvence date; v_dbase numeric;
  v_suma_g   numeric := 0; v_suma_u numeric := 0; v_acum numeric := 0;
begin
  begin v_area := (p ->> 'area')::public.area_app;
  exception when others then raise exception 'Área no válida: %', p ->> 'area'; end;
  if not privado.puede_operar(v_area) then
    raise exception 'Sin permiso para registrar producción en %.', v_area using errcode = '42501';
  end if;

  -- sin destinos[]: una sola parte con todo el neto (como antes)
  v_dest := case when jsonb_typeof(p -> 'destinos') = 'array' and jsonb_array_length(p -> 'destinos') > 0 then p -> 'destinos'
                 else jsonb_build_array(jsonb_build_object('ubicacion', v_ubic, 'neto_g', v_neto_g, 'unidades', v_und, 'conservacion', v_cons)) end;
  v_ndest := jsonb_array_length(v_dest);
  v_ubic := nullif(v_dest -> 0 ->> 'ubicacion', '');
  v_cons := nullif(v_dest -> 0 ->> 'conservacion', '');

  select * into f, a from privado.validar_fecha(v_fecha, p ->> 'fecha', f, a);
  if v_resp is null or not exists (select 1 from public.perfiles pe where pe.id = v_resp and pe.activo) then
    f := f || 'F2 · Falta el responsable del lote.'::text;
  end if;
  for v_d, v_dn in select e.value, e.ordinality from jsonb_array_elements(v_dest) with ordinality e
  loop
    v_dubic := nullif(v_d ->> 'ubicacion', '');
    if not exists (select 1 from public.ubicaciones u where u.codigo = v_dubic and u.area = v_area and u.activo) then
      f := f || (case when v_dubic is null then 'F1 · Falta la zona donde quedó guardado el lote' || case when v_ndest > 1 then ' (parte ' || v_dn || ').' else '.' end
                      else 'F1 · La zona «' || v_dubic || '» donde se guarda el lote no existe en ' || v_area || '.' end);
    elsif (select count(*) from jsonb_array_elements(v_dest) x where x ->> 'ubicacion' = v_dubic) > 1 and
          v_dn = (select min(o) from jsonb_array_elements(v_dest) with ordinality y(x, o) where x ->> 'ubicacion' = v_dubic) then
      f := f || ('F1 · La zona «' || (select u.nombre from public.ubicaciones u where u.codigo = v_dubic) || '» está dos veces en el reparto: júntelas en una sola parte.');
    end if;
  end loop;
  select pr.id, g.id as generico_id, g.nombre, g.tipo, g.unidad_base, pr.activo and g.activo as activo
    into v_mpi_rec
    from public.productos pr join public.genericos g on g.id = pr.generico_id where pr.id = v_mpi;
  if v_mpi_rec.id is null or v_mpi_rec.tipo <> 'MPI' or not v_mpi_rec.activo then
    f := f || 'F3 · El producto a producir no es un MPI activo del catálogo.'::text;
  end if;
  if v_ficha is not null and not exists (select 1 from public.fichas fi where fi.id = v_ficha and fi.generico_id = v_mpi_rec.generico_id) then
    f := f || 'F3 · La ficha no corresponde al MPI elegido.'::text;
  end if;
  if jsonb_typeof(p -> 'consumos') is distinct from 'array' or jsonb_array_length(p -> 'consumos') = 0 then
    f := f || 'F4 · No hay ningún ingrediente con su peso.'::text;
  end if;

  -- neto: pesado en gramos; entra al kardex en la unidad base del MPI
  if v_neto_g is null or v_neto_g <= 0 then
    f := f || 'F7 · Falta el PESO NETO obtenido (g).'::text;
  elsif v_mpi_rec.id is not null then
    if v_mpi_rec.unidad_base = 'und' then
      if v_und is null or v_und <= 0 then f := f || ('F7 · ' || v_mpi_rec.nombre || ' se cuenta por unidades: escribe cuántas salieron.'); end if;
      v_neto := v_und;
    else
      v_neto := coalesce(privado.a_base(v_mpi_rec.generico_id, v_neto_g, 'g'), case when v_nfactor > 0 then v_neto_g * v_nfactor end);
      if v_neto is null then
        f := f || ('F8 · ' || v_mpi_rec.nombre || ' se lleva en ' || v_mpi_rec.unidad_base || ': falta cuántos ' || v_mpi_rec.unidad_base || ' son 1 g.');
      elsif privado.a_base(v_mpi_rec.generico_id, 1, 'g') is null then
        v_conv := v_conv || jsonb_build_object('generico_id', v_mpi_rec.generico_id, 'factor', v_nfactor);
      end if;
    end if;
  end if;

  for v_c, v_n in select e.value, e.ordinality from jsonb_array_elements(coalesce(p -> 'consumos', '[]')) with ordinality e
  loop
    select pr.id, pr.activo and g.activo as activo, g.id as generico_id, g.nombre, g.tipo, g.unidad_base
      into v_prod
      from public.productos pr join public.genericos g on g.id = pr.generico_id
     where pr.id = privado.uuid_o_null(v_c ->> 'producto_id');
    v_ref := 'Línea ' || v_n || ' (' || coalesce(v_prod.nombre, 'insumo desconocido') || ')';
    if v_prod.id is null or not v_prod.activo then
      f := f || ('F5 · ' || v_ref || ': no está en el catálogo o está dado de baja.'); continue;
    end if;
    if v_prod.tipo in ('BEBIDA', 'PLATO') then
      f := f || ('F5 · ' || v_ref || ': una bebida o plato no es ingrediente de producción.'); continue;
    end if;
    if v_prod.id = v_mpi then f := f || ('F5 · ' || v_ref || ': un lote no se consume a sí mismo.'); continue; end if;

    -- peso real (g) y lo que sale del kardex en la unidad base
    v_gr := privado.num_o_null(v_c ->> 'gramos');
    v_factor := privado.num_o_null(v_c ->> 'factor');
    if v_gr is not null then
      if v_gr <= 0 then f := f || ('F6 · ' || v_ref || ': el peso debe ser mayor que cero.'); continue; end if;
      v_cant := v_gr; v_unidad := 'g';
      if v_prod.unidad_base = 'und' then
        v_base := privado.num_o_null(v_c ->> 'unidades');
        if v_base is null or v_base <= 0 then f := f || ('F6 · ' || v_ref || ': se cuenta por unidades; escribe cuántas usaste además del peso.'); continue; end if;
      else
        v_base := coalesce(privado.a_base(v_prod.generico_id, v_gr, 'g'), case when v_factor > 0 then v_gr * v_factor end);
        if v_base is null then
          f := f || ('F8 · ' || v_ref || ': se lleva en ' || v_prod.unidad_base || '; falta cuántos ' || v_prod.unidad_base || ' son 1 g.'); continue;
        end if;
        if privado.a_base(v_prod.generico_id, 1, 'g') is null then
          v_conv := v_conv || jsonb_build_object('generico_id', v_prod.generico_id, 'factor', v_factor);
        end if;
      end if;
    else
      -- formato anterior: {cantidad, unidad}
      v_cant := privado.num_o_null(v_c ->> 'cantidad');
      v_unidad := coalesce(nullif(lower(v_c ->> 'unidad'), ''), v_prod.unidad_base::text);
      if v_cant is null or v_cant <= 0 then f := f || ('F6 · ' || v_ref || ': falta el peso real usado.'); continue; end if;
      v_base := privado.a_base(v_prod.generico_id, v_cant, v_unidad);
      if v_base is null then
        f := f || ('F8 · ' || v_ref || ': falta la conversión ' || v_unidad || '→' || v_prod.unidad_base || '.'); continue;
      end if;
      v_gr := case when v_unidad = 'g' then v_cant when v_prod.unidad_base in ('g', 'ml') then v_base end;
    end if;

    v_merma := privado.num_o_null(v_c ->> 'merma');
    if v_merma is not null and (v_merma < 0 or v_merma > v_cant) then
      f := f || ('F6 · ' || v_ref || ': la merma no puede ser negativa ni mayor que el peso usado.'); continue;
    end if;
    if v_merma > 0 then v_merma_total := v_merma_total + v_base * v_merma / v_cant; end if;
    if v_base > privado.parametro_num('MAX_CANTIDAD_LINEA', 50000) then
      b := b || ('B1 · ' || v_ref || ': ' || round(v_base) || ' ' || v_prod.unidad_base || ' — ¿sobra un dígito?');
    end if;

    -- existencia: si no alcanza en la zona, no se produce
    v_ulin := null;
    if v_prod.tipo <> 'SIN_COSTO' then
      v_ulin := coalesce(nullif(v_c ->> 'ubicacion', ''), v_ubic);
      v_unom := null;
      select u.nombre into v_unom from public.ubicaciones u where u.codigo = v_ulin and u.area = v_area and u.activo;
      if v_unom is null then
        f := f || ('F1 · ' || v_ref || ': falta la zona de donde se cogió, o no es una zona de ' || v_area || '.'); continue;
      end if;
      select coalesce(sum(e.cantidad), 0) into v_saldo from public.existencias e
       where e.producto_id = v_prod.id and e.ubicacion = v_ulin;
      v_saldo := v_saldo - coalesce((select sum((l ->> 'base')::numeric) from jsonb_array_elements(v_lineas) l
                                      where (l ->> 'producto_id')::uuid = v_prod.id and l ->> 'ubic' = v_ulin), 0);
      if v_saldo < v_base then
        f := f || ('F9 · ' || v_ref || ': en ' || v_unom || ' hay ' || round(greatest(v_saldo, 0), 2) || ' ' || v_prod.unidad_base
                   || ' y se necesitan ' || round(v_base, 2) || '. Registra primero la recepción o el traslado.');
      end if;
    end if;
    if v_gr is not null then v_entrada_g := v_entrada_g + v_gr; end if;
    v_lineas := v_lineas || jsonb_build_object('n', v_n, 'producto_id', v_prod.id, 'tipo', v_prod.tipo,
                                               'cantidad', v_cant, 'unidad', v_unidad, 'base', v_base, 'gramos', v_gr,
                                               'nota', v_c ->> 'nota', 'merma', v_merma, 'ubic', v_ulin,
                                               'origen', privado.uuid_o_null(v_c ->> 'lote_origen'),
                                               'merma_base', case when v_merma is not null and v_cant > 0 then round(v_base * v_merma / v_cant, 4) end);
  end loop;

  if v_neto_g > 0 and v_entrada_g > 0 and v_neto_g > v_entrada_g * 1.10 then
    b := b || ('B2 · El neto (' || v_neto_g || ' g) supera lo que entró (' || round(v_entrada_g) || ' g) en más de 10 %.');
  end if;

  -- cada parte: cuánto quedó en su zona, su almacenamiento y su vencimiento según la ficha
  for v_d, v_dn in select e.value, e.ordinality from jsonb_array_elements(v_dest) with ordinality e
  loop
    v_dubic := nullif(v_d ->> 'ubicacion', '');
    v_dg := privado.num_o_null(v_d ->> 'neto_g');
    v_du := privado.num_o_null(v_d ->> 'unidades');
    v_dcons := nullif(v_d ->> 'conservacion', '');
    v_ref := case when v_ndest > 1 then 'Parte ' || v_dn || ' (' || coalesce((select u.nombre from public.ubicaciones u where u.codigo = v_dubic), 'sin zona') || ')' end;
    v_dbase := null;
    if v_mpi_rec.unidad_base = 'und' then
      if v_du is null or v_du <= 0 then
        if v_ndest > 1 then f := f || ('F7 · ' || v_ref || ': escriba cuántas unidades quedaron ahí.'); end if;
      else
        v_dbase := v_du; v_suma_u := v_suma_u + v_du;
        v_dg := coalesce(v_dg, case when v_und > 0 and v_neto_g > 0 then round(v_neto_g * v_du / v_und, 1) end);
      end if;
    elsif v_dg is null or v_dg <= 0 then
      if v_ndest > 1 then f := f || ('F7 · ' || v_ref || ': escriba cuántos gramos quedaron ahí.'); end if;
    else
      v_suma_g := v_suma_g + v_dg;
      if v_neto is not null and v_neto_g > 0 then
        -- en proporción al peso; la última parte se lleva lo que falta para que el total cuadre exacto
        v_dbase := trim_scale(case when v_dn = v_ndest then v_neto - v_acum else round(v_neto * v_dg / v_neto_g, 4) end);
        v_acum := v_acum + v_dbase;
      end if;
    end if;

    if v_dcons is not null and v_dcons not in ('Ambiente', 'Refrigerado', 'Congelado') then
      f := f || 'F1 · Almacenamiento no válido: ambiente, refrigerado o congelado.'::text;
      v_dcons := null;
    end if;
    v_dvida := null; v_dvence := null;
    if v_ficha is not null then
      if v_dcons is null and (select count(*) from public.ficha_almacenamientos fa where fa.ficha_id = v_ficha) = 1 then
        select fa.conservacion into v_dcons from public.ficha_almacenamientos fa where fa.ficha_id = v_ficha;
      end if;
      select fa.vida_util_dias into v_dvida from public.ficha_almacenamientos fa where fa.ficha_id = v_ficha and fa.conservacion = v_dcons;
    end if;
    if v_dvida is not null and v_fecha is not null then v_dvence := v_fecha + v_dvida; end if;
    -- solo se avisa si la ficha sí tiene vida útil (la lista de fichas ya dice cuáles no la tienen)
    if v_dvence is null and exists (select 1 from public.ficha_almacenamientos fa where fa.ficha_id = v_ficha) then
      a := a || (coalesce(v_ref || ': ', '') || case when v_dcons is null then 'Sin almacenamiento elegido: ' || case when v_ndest > 1 then 'queda' else 'el lote queda' end || ' sin fecha de vencimiento.'
                      else 'La ficha no tiene vida útil en ' || lower(v_dcons) || ': ' || case when v_ndest > 1 then 'queda' else 'el lote queda' end || ' sin fecha de vencimiento.' end);
    end if;
    v_partes := v_partes || jsonb_build_object('linea', v_dn, 'ubicacion', v_dubic, 'base', v_dbase, 'neto_g', v_dg,
                                               'conservacion', v_dcons, 'vence', v_dvence);
  end loop;

  -- las partes deben sumar lo que se pesó
  if v_ndest > 1 and v_mpi_rec.id is not null then
    if v_mpi_rec.unidad_base = 'und' then
      if v_und > 0 and v_suma_u > 0 and v_suma_u <> v_und then
        f := f || ('F7 · Las partes suman ' || privado.cifra(v_suma_u) || ' unidades y salieron ' || privado.cifra(v_und) || '.');
      end if;
    elsif v_neto_g > 0 and v_suma_g > 0 and abs(v_suma_g - v_neto_g) > 0.5 then
      f := f || ('F7 · Las partes suman ' || privado.cifra(v_suma_g) || ' g y el neto es ' || privado.cifra(v_neto_g) || ' g.');
    end if;
  end if;

  -- el lote: almacenamiento de la primera parte y el vencimiento más próximo
  v_cons := v_partes -> 0 ->> 'conservacion';
  v_vence := (select min((x ->> 'vence')::date) from jsonb_array_elements(v_partes) x);

  v_rechazo := privado.rechazo('lotes_produccion', f, b, a, v_motivo);
  if v_rechazo is not null then return v_rechazo; end if;

  -- conversiones g → unidad base que se declararon al pesar
  insert into public.conversiones (generico_id, unidad, factor_a_base, estado, nota)
  select distinct on ((x ->> 'generico_id')::uuid) (x ->> 'generico_id')::uuid, 'g', (x ->> 'factor')::numeric, 'DECLARADO', 'Declarada al producir'
    from jsonb_array_elements(v_conv) x
   where (x ->> 'factor')::numeric > 0
  on conflict (generico_id, unidad) do nothing;

  -- consumos de producción al promedio vigente
  for v_l in select value from jsonb_array_elements(v_lineas)
  loop
    if v_l ->> 'tipo' = 'SIN_COSTO' then continue; end if;
    -- el lote o la recepción que se escaneó sale primero (privado.trazar)
    perform set_config('sgi.origen_preferido', coalesce(v_l ->> 'origen', ''), true);
    v_mov := privado.registrar_movimiento('SALIDA_A_PRODUCCION', (v_l ->> 'producto_id')::uuid, v_l ->> 'ubic',
                                          (v_l ->> 'base')::numeric, v_fecha, null, 'LOTE', v_id);
    if v_mov.costo_total is null then v_sin_costo := v_sin_costo + 1;
    else v_total := v_total - v_mov.costo_total; end if;
    v_lineas := (select jsonb_agg(case when (x ->> 'n')::int = (v_l ->> 'n')::int
                                       then x || jsonb_build_object('mov', v_mov.id, 'cu', v_mov.costo_unitario, 'costo', -v_mov.costo_total)
                                       else x end order by (x ->> 'n')::int)
                   from jsonb_array_elements(v_lineas) x);
  end loop;

  perform set_config('sgi.origen_preferido', '', true);
  v_estado := case when v_sin_costo > 0 then 'PARCIAL' else 'COMPLETO' end;
  v_cu := case when v_estado = 'COMPLETO' then round(v_total / v_neto, 6) end;
  if v_sin_costo > 0 then
    a := a || (v_sin_costo || ' insumo(s) sin costo en el kardex: el lote queda PARCIAL y entra al promedio vigente del MPI.');
  end if;

  -- rendimiento contra la ficha, en puntos
  v_rend := case when v_entrada_g > 0 then v_neto_g / v_entrada_g end;
  if v_ficha is not null then
    select fi.neto_esperado into v_neto_ficha from public.fichas fi where fi.id = v_ficha;
    select case when count(*) = count(c.cantidad_base) then sum(c.cantidad_base) end into v_suma_ficha
      from public.costo_ficha(v_ficha) c;
    v_rend_ficha := case when v_neto_ficha > 0 and v_suma_ficha > 0 then v_neto_ficha / v_suma_ficha end;
    if v_rend_ficha > 0 and v_rend is not null then
      v_desvio := round((v_rend - v_rend_ficha) * 100, 2);
      if abs(v_desvio) > privado.parametro_num('DESVIO_REND_AVISO_PP', 5) then
        a := a || ('Rendimiento ' || round(v_rend * 100, 1) || ' % vs ficha ' || round(v_rend_ficha * 100, 1) || ' %: '
                   || case when v_desvio > 0 then '+' else '' end || v_desvio || ' puntos.');
      end if;
    end if;
  end if;

  v_codigo := privado.siguiente_codigo('PRO-' || v_area || '-' || to_char(v_fecha, 'YYYY'), 4);
  insert into public.lotes_produccion (id, codigo, area, ubicacion, fecha, producto_id, ficha_id, responsable_id,
                                       tiempo_min, unidades, entrada_base, neto_base, rendimiento, rendimiento_ficha,
                                       costo_total, costo_unitario, estado_costo, observaciones, forzado, motivo_forzado, avisos,
                                       entrada_g, neto_g, desvio_pp, tandas, conservacion, vence)
  values (v_id, v_codigo, v_area, v_ubic, v_fecha, v_mpi, v_ficha, v_resp,
          privado.num_o_null(p ->> 'tiempo_min'), v_und,
          coalesce((select sum((x ->> 'base')::numeric) from jsonb_array_elements(v_lineas) x), 0), v_neto, v_rend, v_rend_ficha,
          v_total, v_cu, v_estado, nullif(trim(p ->> 'observaciones'), ''), cardinality(b) > 0,
          case when cardinality(b) > 0 then v_motivo end, a,
          nullif(v_entrada_g, 0), v_neto_g, v_desvio, privado.num_o_null(p ->> 'tandas'), v_cons, v_vence);

  insert into public.lote_consumos (lote_id, linea, producto_id, cantidad, unidad, cantidad_base, gramos,
                                    costo_unitario, costo, movimiento_id, nota, merma, merma_base, ubicacion)
  select v_id, (x ->> 'n')::int, (x ->> 'producto_id')::uuid, (x ->> 'cantidad')::numeric, x ->> 'unidad',
         (x ->> 'base')::numeric, (x ->> 'gramos')::numeric,
         case when x ->> 'tipo' = 'SIN_COSTO' then 0 else (x ->> 'cu')::numeric end,
         case when x ->> 'tipo' = 'SIN_COSTO' then 0 else (x ->> 'costo')::numeric end,
         (x ->> 'mov')::bigint, nullif(x ->> 'nota', ''), (x ->> 'merma')::numeric, (x ->> 'merma_base')::numeric,
         x ->> 'ubic'
    from jsonb_array_elements(v_lineas) x;

  -- las partes van antes que sus entradas: privado.trazar toma de aquí el vencimiento de cada zona
  insert into public.lote_destinos (lote_id, linea, ubicacion, cantidad_base, neto_g, conservacion, vence)
  select v_id, (x ->> 'linea')::int, x ->> 'ubicacion', (x ->> 'base')::numeric, (x ->> 'neto_g')::numeric,
         x ->> 'conservacion', (x ->> 'vence')::date
    from jsonb_array_elements(v_partes) x;

  for v_l in select value from jsonb_array_elements(v_partes) order by (value ->> 'linea')::int
  loop
    perform privado.registrar_movimiento('ENTRADA_PRODUCCION', v_mpi, v_l ->> 'ubicacion', (v_l ->> 'base')::numeric, v_fecha, v_cu, 'LOTE', v_id);
  end loop;

  perform privado.bitacora('LOTE GUARDADO', 'lotes_produccion', v_codigo,
                           jsonb_build_object('neto_g', v_neto_g, 'entrada_g', v_entrada_g, 'costo_total', v_total, 'costo_unitario', v_cu,
                                              'estado_costo', v_estado, 'desvio_pp', v_desvio, 'vence', v_vence, 'bloqueos', to_jsonb(b)),
                           case when cardinality(b) > 0 then v_motivo end);
  return privado.resultado(true, v_id, v_codigo, f, b, a) || jsonb_build_object(
    'costo_total', v_total, 'costo_unitario', v_cu, 'estado_costo', v_estado, 'rendimiento', v_rend,
    'entrada_g', v_entrada_g, 'neto_g', v_neto_g, 'merma_g', v_entrada_g - v_neto_g, 'desvio_pp', v_desvio,
    'costo_gramo', case when v_estado = 'COMPLETO' then round(v_total / v_neto_g, 6) end,
    'vence', v_vence, 'conservacion', v_cons, 'merma_base', round(v_merma_total, 2),
    'destinos', (select jsonb_agg(jsonb_build_object('ubicacion', x ->> 'ubicacion', 'zona', u.nombre, 'cantidad', (x ->> 'base')::numeric,
                                                     'neto_g', (x ->> 'neto_g')::numeric, 'conservacion', x ->> 'conservacion',
                                                     'vence', x ->> 'vence') order by (x ->> 'linea')::int)
                   from jsonb_array_elements(v_partes) x join public.ubicaciones u on u.codigo = x ->> 'ubicacion'));
end
$$;
