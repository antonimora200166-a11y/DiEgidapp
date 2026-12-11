-- =====================================================================================
-- SGI Di Égida · Existencias y kardex vuelven a leerse (10/12/2026)
-- Desde 20261108190000_pesos_solo_admin, v_existencias y v_kardex filtran el área con
-- privado.ve_area(). Postgres revisa el permiso de una función con quien consulta, no con el dueño
-- de la vista, y ve_area estaba cerrada para todos desde 20261030150000_historial_documentos: la
-- vista fallaba con «permission denied for function ve_area» y Existencias decía «No hay
-- existencias todavía». ve_area solo responde sí/no sobre quien pregunta, como opera_en,
-- ve_costos y tiene_rol, que ya están abiertas a authenticated.
-- =====================================================================================

grant execute on function privado.ve_area(public.area_app) to authenticated;
