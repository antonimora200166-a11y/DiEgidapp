-- =====================================================================================
-- SGI Di Égida · Zonas del bar: fuera «Barra», una sola «bodega inferior» en Steward (10/12/2026)
-- Las zonas son maestros: no se borran (ubicaciones_sin_borrado), se desactivan. Una zona inactiva
-- no aparece para contar, recibir, producir, dar de baja ni trasladar, y su historial queda.
-- 1. BAR_BARRA («Barra») ya no existe en el bar: se desactiva. Si tuviera saldo, se detiene.
-- 2. «Steward · bodega inferior izquierda» (BAR_STBI) y «… derecha» (BAR_STBD) son una sola zona:
--    queda BAR_STBD con el nombre «Steward · bodega inferior» (conserva su saldo y sus conteos).
--    Los productos de la izquierda pasan a ella detrás de los suyos, sin repetir, y BAR_STBI se
--    desactiva. Si la izquierda tuviera saldo, se detiene: primero se traslada.
-- =====================================================================================

do $$
begin
  if exists (select 1 from public.existencias where ubicacion in ('BAR_BARRA', 'BAR_STBI') and cantidad <> 0) then
    raise exception 'Barra o la bodega inferior izquierda todavía tienen saldo: trasládelo antes de desactivarlas.';
  end if;
end $$;

-- 1 · Barra
update public.ubicacion_productos set activo = false where ubicacion = 'BAR_BARRA' and activo;
update public.ubicaciones set activo = false where codigo = 'BAR_BARRA' and activo;

-- 2 · bodega inferior: los productos de la izquierda detrás de los de la derecha, en su orden
update public.ubicaciones set nombre = 'Steward · bodega inferior', activo = true where codigo = 'BAR_STBD';

insert into public.ubicacion_productos (ubicacion, producto_id, orden, minimo, activo)
select 'BAR_STBD', i.producto_id,
       coalesce((select max(orden) from public.ubicacion_productos where ubicacion = 'BAR_STBD'), 0)
         + row_number() over (order by i.orden, i.producto_id),
       i.minimo, true
  from public.ubicacion_productos i
 where i.ubicacion = 'BAR_STBI' and i.activo
   and not exists (select 1 from public.ubicacion_productos d
                    where d.ubicacion = 'BAR_STBD' and d.producto_id = i.producto_id);

update public.ubicacion_productos set activo = false where ubicacion = 'BAR_STBI' and activo;
update public.ubicaciones set activo = false where codigo = 'BAR_STBI' and activo;
