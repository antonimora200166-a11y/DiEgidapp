// =====================================================================================
// Taras de subprocesos de barra tomadas de «INV-BAR-001-01/12/2026-Inventario-General-v2.0»
// (hoja «Subprocesos Elaborados», col. F) y vida útil de los 5 jarabes nuevos (col. E).
// Anthony aprobó la carga el 04/12/2026. Solo se cargan las de envase estándar (botella de
// sirope 390 g, botella de licor 622 g); las garnituras de esa hoja se ven corridas una fila
// respecto al semanal del 27/09 y no se cargan.
//   node scripts/migracion/cargar_taras_subprocesos_bar.mjs            — prueba: muestra y deshace
//   node scripts/migracion/cargar_taras_subprocesos_bar.mjs --aplicar  — guarda
// Hace tres cosas, idempotentes:
//   1. Crea el producto «Producción propia» (‹genérico›-GR) a los MPI nuevos que no lo tienen.
//   2. Pone la tara solo donde falta (no pisa una tara ya pesada).
//   3. A los 5 jarabes nuevos les pone vida útil (genérico) y una versión nueva de la ficha con
//      «Refrigerado 30 días», vía guardar_ficha.
// =====================================================================================
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const APLICAR = process.argv.includes('--aplicar');
const envLocal = join(raiz, 'web', '.env.local');
if (!process.env.DATABASE_URL && existsSync(envLocal)) {
  const m = /^\s*DATABASE_URL\s*=\s*(.+?)\s*$/m.exec(readFileSync(envLocal, 'utf8'));
  if (m) process.env.DATABASE_URL = m[1].replace(/^["']|["']$/g, '');
}
const MEDIDO = '2026-12-01';
const FUENTE = 'INV-BAR-001 del 01/12/2026';

// genérico, tara (g), vida útil refrigerado (días) — null = no se toca
const TARAS = [
  { gen: 'BAR_MPi_0007', nombre: 'Sirope de jengibre', tara: 390, vida: null },
  { gen: 'BAR_MPi_0029', nombre: 'Licor de granadilla', tara: 622, vida: null },
  { gen: 'BAR_MPi_0089', nombre: 'Óleo de sandía', tara: 390, vida: 30 },
  { gen: 'BAR_MPi_0090', nombre: 'Falernum ancestral', tara: 390, vida: 30 },
  { gen: 'BAR_MPi_0091', nombre: 'Guarapo de piña', tara: 390, vida: 30 },
  { gen: 'BAR_MPi_0092', nombre: 'Cordial de lulo', tara: 390, vida: 30 },
  { gen: 'BAR_MPi_0093', nombre: 'Shrub de asaí', tara: 390, vida: 30 },
];

const url = process.env.DATABASE_URL;
if (!url) { console.error('Falta DATABASE_URL'); process.exit(1); }
const db = new pg.Client({ connectionString: url, ssl: /@(localhost|127\.0\.0\.1)[:/]/.test(url) ? false : { rejectUnauthorized: false } });
await db.connect();
await db.query('begin');
try {
  const admin = (await db.query(`select id from public.perfiles where rol = 'admin' and activo order by creado_en limit 1`)).rows[0];
  await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: admin.id, role: 'authenticated' })]);

  for (const t of TARAS) {
    const g = (await db.query(`select id, codigo, nombre, vida_util_dias from public.genericos where codigo = $1 and area = 'BAR'`, [t.gen])).rows[0];
    if (!g) throw new Error(`No existe ${t.gen}`);

    // 1. producto de producción propia
    let p = (await db.query(`select id, codigo from public.productos where generico_id = $1 and presentacion = 'Producción propia' order by codigo limit 1`, [g.id])).rows[0];
    if (!p) {
      p = (await db.query(
        `insert into public.productos (codigo, generico_id, marca, presentacion, unidad_compra, contenido_base, contenido_variable, estado, nota)
         values ($1, $2, '', 'Producción propia', 'GR', 1, false, 'PROVISIONAL', $3) returning id, codigo`,
        [`${g.codigo}-GR`, g.id, `Producto de producción propia para pesar el envase en el conteo (${FUENTE}).`])).rows[0];
      console.log(`+ producto ${p.codigo}`);
    }

    // 2. tara, solo si falta
    const r = await db.query(
      `insert into public.taras (producto_id, tara_g, densidad_g_ml, medido_en) values ($1, $2, null, $3)
       on conflict (producto_id) do update set tara_g = excluded.tara_g, medido_en = excluded.medido_en
        where public.taras.tara_g is null
       returning tara_g`, [p.id, t.tara, MEDIDO]);
    console.log(`  ${g.nombre}: tara ${r.rowCount ? t.tara + ' g' : 'ya tenía, no se toca'}`);

    // 3. vida útil
    if (t.vida) {
      if (g.vida_util_dias == null) await db.query(`update public.genericos set vida_util_dias = $2 where id = $1`, [g.id, t.vida]);
      const f = (await db.query(
        `select f.*, (select json_agg(json_build_object('generico_id', l.generico_id, 'cantidad', l.cantidad, 'unidad', l.unidad, 'nota', l.nota) order by l.linea)
                        from public.ficha_lineas l where l.ficha_id = f.id) as lineas,
                     (select json_agg(json_build_object('tipo', pc.tipo, 'texto', pc.texto) order by pc.orden)
                        from public.ficha_puntos_criticos pc where pc.ficha_id = f.id) as puntos,
                     (select count(*) from public.ficha_almacenamientos a where a.ficha_id = f.id) as n_alm
           from public.fichas f where f.id = privado.ficha_vigente($1)`, [g.id])).rows[0];
      if (!f) { console.log('  sin ficha vigente: no se pone vida útil en ficha'); continue; }
      if (Number(f.n_alm) > 0) { console.log(`  ficha ${f.codigo} ya tiene almacenamiento: no se toca`); continue; }
      const pl = {
        generico_id: g.id, codigo: f.codigo, neto_esperado: f.neto_esperado, metodo: f.metodo, tiempo_min: f.tiempo_min,
        porciones: f.porciones, empaque: f.empaque, procedimiento: f.procedimiento, alergenos: f.alergenos,
        descripcion: f.descripcion, presentacion: f.presentacion, observaciones: f.observaciones, nota: f.nota,
        origen: f.origen, lineas: f.lineas, puntos: f.puntos ?? [],
        almacenamientos: [{ conservacion: 'Refrigerado', vida_util_dias: t.vida, nota: 'Nevera 2–5 °C' }],
        motivo_cambio: `Vida útil de ${t.vida} días refrigerado, según ${FUENTE}.`,
      };
      const res = (await db.query('select public.guardar_ficha($1::jsonb) as r', [JSON.stringify(pl)])).rows[0].r;
      if (res.ok === false) throw new Error(`guardar_ficha rechazó ${g.nombre}: ${JSON.stringify(res)}`);
      console.log(`  ficha ${f.codigo}: versión nueva con vida útil ${t.vida} días · ${res.avisos?.join(' | ') ?? ''}`);
    }
  }

  if (APLICAR) { await db.query('commit'); console.log('✔ Guardado.'); }
  else { await db.query('rollback'); console.log('(prueba: no se guardó nada; use --aplicar)'); }
} catch (e) {
  await db.query('rollback');
  console.error('✘', e.message);
  process.exitCode = 1;
} finally {
  await db.end();
}
