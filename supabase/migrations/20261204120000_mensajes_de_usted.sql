-- =====================================================================================
-- La app habla de usted también en los mensajes que salen de la base (avisos, rechazos,
-- estado de arranque). Cada función se vuelve a crear con su misma definición vigente
-- (pg_get_functiondef): solo cambian las palabras en tuteo de la lista, nada de la lógica.
-- Se recorren las funciones plpgsql/sql de public y privado que no son de una extensión;
-- las que no tienen ninguna de estas palabras no se tocan. Volver a correrla no cambia nada.
-- =====================================================================================
do $$
declare
  r      record;
  v_def  text;
  v_new  text;
  par    text[];
  n      integer := 0;
  pares  text[] := array[
    -- frases (van primero: llevan palabras que también están solas más abajo)
    ['Crea los',        'Cree los'],
    ['crea otro',       'cree otro'],
    ['Pesa una',        'Pese una'],
    ['Pon primero',     'Ponga primero'],
    ['Deja constancia', 'Deje constancia'],
    ['dalo de baja',    'delo de baja'],
    ['Espera un',       'Espere un'],
    -- imperativos
    ['Escribe',  'Escriba'],   ['escribe',  'escriba'],
    ['Elige',    'Elija'],     ['elige',    'elija'],
    ['Escoge',   'Escoja'],
    -- «revisa» solo como orden («revisa el/la/que…»): «las alertas las revisa administración» se queda
    ['Revisa el', 'Revise el'], ['Revisa la', 'Revise la'], ['Revisa que', 'Revise que'],
    ['revisa el', 'revise el'], ['revisa la', 'revise la'], ['revisa que', 'revise que'],
    ['Corrige',  'Corrija'],
    ['Hazlo',    'Hágalo'],
    ['Quédate',  'Quédese'],
    -- con pronombre
    ['confírmalo', 'confírmelo'],
    ['Elígelo',    'Elíjalo'],    ['elígelo',    'elíjalo'],
    ['créalo',     'créelo'],
    ['úsalo',      'úselo'],
    ['márcalo',    'márquelo'],   ['márcalos',   'márquelos'],
    ['trasládalo', 'trasládelo'],
    ['cuéntalo',   'cuéntelo'],   ['Recuéntalo', 'Recuéntelo'],
    ['escríbelo',  'escríbalo'],
    ['cámbiala',   'cámbiela'],
    ['quítalo',    'quítelo'],
    ['déjalo',     'déjelo'],
    ['regístralo', 'regístrelo'],
    -- pasado
    ['usaste',      'usó'],
    ['encontraste', 'encontró'],
    ['cambiaste',   'cambió'],
    ['pesaste',     'pesó']
  ];
begin
  for r in
    select p.oid, n.nspname, p.proname
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      join pg_language l on l.oid = p.prolang
     where n.nspname in ('public', 'privado') and p.prokind = 'f' and l.lanname in ('plpgsql', 'sql')
       and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
  loop
    v_def := pg_get_functiondef(r.oid);
    v_new := v_def;
    foreach par slice 1 in array pares loop
      v_new := regexp_replace(v_new, '\m' || par[1] || '\M', par[2], 'g');
    end loop;
    if v_new is distinct from v_def then
      execute v_new;
      n := n + 1;
      raise notice 'De usted: %.%', r.nspname, r.proname;
    end if;
  end loop;
  raise notice '% función(es) actualizadas', n;
end $$;
