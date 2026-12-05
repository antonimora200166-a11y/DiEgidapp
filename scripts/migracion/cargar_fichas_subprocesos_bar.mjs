// =====================================================================================
// Carga 7 fichas de subprocesos de barra que estaban en «Formato De Subprocesos/2026.xlsx»
// (Drive de barra) y no existían en la app. Anthony aprobó la carga el 04/12/2026.
//   node scripts/migracion/cargar_fichas_subprocesos_bar.mjs            — prueba: muestra y deshace
//   node scripts/migracion/cargar_fichas_subprocesos_bar.mjs --aplicar  — guarda
// Va por public.guardar_ficha (mismas validaciones y bitácora que la app), como administración.
// Es idempotente: no crea un genérico que ya existe ni una ficha a un genérico que ya tiene.
// Las cantidades dudosas quedan escritas en «observaciones» como PENDIENTE para el jefe de barra.
// La hoja no trae vida útil: las fichas quedan sin ella hasta que barra la defina.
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
const ORIGEN = 'FORMATO SUBPROCESOS BAR';

// genéricos de compra que faltan en el catálogo de barra (quedan PROVISIONALES, sin producto)
const NUEVOS_MPE = [
  { nombre: 'Maní', categoria: 'INSUMO_SECO', unidad: 'g' },
  { nombre: 'Cimarrón', categoria: 'FRUVER', unidad: 'g' },
  { nombre: 'Asaí', categoria: 'FRUVER', unidad: 'g' },
];

// l(ingrediente: código o nombre de genérico de barra, cantidad, unidad, nota)
const l = (ing, cantidad, unidad, nota) => ({ ing, cantidad, unidad, nota });
const FICHAS = [
  {
    nombre: 'Óleo de sandía', metodo: 'Maceración en frío', neto: 1345, empaque: 'Botella y bolsa de vacío',
    lineas: [l('BAR_MPe_0125', 739, 'g', 'Sin cáscara'), l('BAR_MPe_0005', 500, 'g'), l('BAR_MPe_0001', 5, 'g'),
             l('BAR_SC_0001', 500, 'ml', 'La hoja dice 500 gr')],
    procedimiento: [
      'Retirar la cáscara de la sandía.',
      'En un recipiente con tapa agregar el azúcar, la sandía en trozos y el agua; dejar de 1 a 3 días hasta que el azúcar se diluya y se concentren los sabores de la sandía.',
      'Cuando el azúcar se haya diluido, majar un poco la sandía para darle más cuerpo al líquido; tamizar, envasar en una botella y el resto en bolsa al vacío.',
    ],
    puntos: [{ tipo: 'TIEMPO', texto: 'Macerar de 1 a 3 días, hasta que el azúcar esté completamente diluido.' }],
  },
  {
    nombre: 'Falernum ancestral', metodo: 'Maceración en frío', neto: 1070, tiempo: 2880, empaque: 'Botella',
    lineas: [l('Maní', 125, 'g', 'Tostado y triturado'), l('BAR_MPe_0010', 5, 'g'), l('Cimarrón', 15, 'g'),
             l('BAR_MPe_0031', 15, 'g'), l('BAR_MPe_0005', 500, 'g'), l('BAR_SC_0001', 700, 'ml', 'La hoja dice 700 gr'),
             l('BAR_MPe_0047', 300, 'g', 'Zumo de todas; cáscara de una sola'),
             l('BAR_MPe_0092', 300, 'ml', 'La hoja dice «Ron 300 gr»')],
    procedimiento: [
      'Tostar el maní en una sartén hasta que tome un tono más oscuro.',
      'Triturar el maní tostado.',
      'A una sola naranja quitarle la cáscara sin la parte blanca y sacar el zumo de todas las naranjas.',
      'Lavar muy bien el limoncillo y el cimarrón y trocearlos.',
      'Agregar todos los ingredientes en un recipiente con tapa y macerar en frío durante dos días, controlando el sabor que aporta la cáscara de naranja, que puede amargar el resultado.',
      'Pasados los dos días, mezclar, tamizar y embotellar.',
    ],
    puntos: [{ tipo: 'CALIDAD', texto: 'Probar durante la maceración: la cáscara de naranja puede amargar el falernum.' },
             { tipo: 'TIEMPO', texto: 'Maceración en frío de dos días.' }],
    alergenos: ['Maní'],
    observaciones: 'PENDIENTE: la hoja dice solo «Ron»; se cargó Ron Bacardí Añejo. Confirmar con el jefe de barra qué ron se usa.',
  },
  {
    nombre: 'Guarapo de piña', metodo: 'Fermentación a temperatura ambiente', neto: 2972, empaque: 'Recipiente con tapa',
    lineas: [l('BAR_MPe_0054', 1777, 'g', 'Con cáscara; sin corona'), l('BAR_MPe_0024', 150, 'g'),
             l('BAR_SC_0001', 600, 'ml', 'La hoja dice 600 gr'), l('BAR_MPe_0005', 400, 'g')],
    procedimiento: [
      'Lavar bien la piña, quitar la corona, retirar la cáscara (se usa) y trocear el resto.',
      'En un recipiente con tapa (mejor si tiene un orificio por donde pase oxígeno) agregar la piña, la cáscara, el jengibre en trozos y el resto de ingredientes.',
      'Dejar tapado en un lugar fresco y oscuro varios días fermentando; revisar y limpiar la superficie, vigilar hongos y probar el sabor hasta llegar al deseado.',
    ],
    puntos: [{ tipo: 'HIGIENE', texto: 'Revisar a diario la superficie: retirar espuma y descartar el lote si aparecen hongos.' },
             { tipo: 'CALIDAD', texto: 'Probar cada día hasta llegar al sabor deseado.' }],
    observaciones: 'PENDIENTE: la hoja dice «Piña 1.777 gr»; se cargó como 1.777 g (cuadra con el neto de 2.972). Falta definir cuántos días de fermentación.',
  },
  {
    nombre: 'Cordial de lulo', metodo: 'Mezcla y reducción', neto: 2340, empaque: 'Botella',
    lineas: [l('BAR_MPe_0032', 3018, 'g'), l('BAR_MPe_0002', 40, 'g', 'Se agrega al enfriar'),
             l('BAR_SC_0001', 1000, 'ml'), l('BAR_MPe_0005', 1500, 'g', 'La hoja dice 1.5 kl'),
             l('BAR_MPe_0010', 5, 'g', 'Un stick rallado y otro entero'), l('BAR_MPe_0001', 10, 'g')],
    procedimiento: [
      'Pelar el lulo y licuarlo junto con el agua.',
      'Tamizar el zumo de lulo y llevarlo a una olla con el azúcar y la canela (un stick rallado y el otro entero); llevar al fuego hasta que reduzca y tome más textura.',
      'Retirar a enfriar y en ese momento agregar la albahaca bien lavada; dejarla hasta que el cordial enfríe, así el calor no deja sabores no deseados.',
    ],
    puntos: [{ tipo: 'CALIDAD', texto: 'La albahaca se agrega fuera del fuego, al enfriar, para que no amargue.' }],
    observaciones: 'PENDIENTE: la hoja la llama «Sirope de Lulo» y el índice «Cordial de Lulo». Confirmar «Lulo 3.018 gr» (se cargó 3.018 g) y el uso del ácido cítrico, que no aparece en la preparación.',
  },
  {
    nombre: 'Shrub de asaí', metodo: 'Mezcla, reducción y maceración', empaque: 'Botella y bolsa de vacío',
    lineas: [l('Asaí', 500, 'g'), l('BAR_SC_0001', 500, 'ml', 'La hoja dice 500 gr'), l('BAR_MPe_0005', 600, 'g'),
             l('BAR_MPe_0067', 150, 'ml', 'La hoja dice 150 gr; se agrega al final')],
    procedimiento: [
      'Agregar todos los ingredientes, menos el vinagre, en una olla y reducir hasta que tome una textura más densa.',
      'Cuando el shrub tenga consistencia agregar el vinagre, dejar hervir una vez más y bajar a reposar.',
      'A temperatura adecuada embotellar una parte y guardar el resto en bolsa al vacío.',
    ],
    puntos: [{ tipo: 'CALIDAD', texto: 'El vinagre va al final, cuando el shrub ya tiene consistencia.' }],
    observaciones: 'PENDIENTE: la hoja no trae contenido neto final.',
  },
  {
    nombre: 'Sandía deshidratada', metodo: 'Deshidratado', tiempo: 480, empaque: 'Frasco hermético',
    lineas: [l('BAR_MPe_0125', 345, 'g', 'Laminada')],
    procedimiento: ['Laminar la sandía y llevarla a la deshidratadora durante toda la noche, hasta que quede sin humedad alguna.'],
    puntos: [{ tipo: 'CALIDAD', texto: 'Debe quedar sin humedad alguna antes de guardarla.' }],
    observaciones: 'PENDIENTE: la hoja no trae contenido neto final.',
  },
  {
    nombre: 'Sal de mango viche', metodo: 'Deshidratado', empaque: 'Frasco hermético',
    lineas: [l('BAR_MPi_0075', 600, 'g', 'Afrecho o pulpa de mango viche'), l('BAR_MPe_0057', null, 'g')],
    procedimiento: [
      'Llevar el afrecho o la pulpa de mango viche a deshidratar con la sal.',
      'Cuando no quede rastro de humedad, pasarlo por el procesador hasta obtener una sal fina.',
    ],
    puntos: [{ tipo: 'CALIDAD', texto: 'Procesar solo cuando no quede rastro de humedad.' }],
    observaciones: 'PENDIENTE: la hoja no trae la cantidad de sal marina ni el contenido neto final.',
  },
];

const url = process.env.DATABASE_URL;
if (!url) { console.error('Falta DATABASE_URL'); process.exit(1); }
const db = new pg.Client({ connectionString: url, ssl: /@(localhost|127\.0\.0\.1)[:/]/.test(url) ? false : { rejectUnauthorized: false } });
await db.connect();
await db.query('begin');
try {
  const admin = (await db.query(`select id from public.perfiles where rol = 'admin' and activo order by creado_en limit 1`)).rows[0];
  if (!admin) throw new Error('No hay un perfil admin activo.');
  await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: admin.id, role: 'authenticated' })]);

  const buscar = async (ref) => {
    const r = await db.query(`select id, codigo, nombre from public.genericos
                               where area = 'BAR' and (codigo = $1 or nombre_norm = privado.normalizar($1))`, [ref]);
    if (!r.rows.length) throw new Error(`No encuentro «${ref}» en el catálogo de barra.`);
    return r.rows[0];
  };
  const crearGenerico = async (nombre, tipo, categoria, unidad, nota) => {
    const ya = await db.query(`select id, codigo from public.genericos where area = 'BAR' and nombre_norm = privado.normalizar($1)`, [nombre]);
    if (ya.rows.length) { console.log(`= ${ya.rows[0].codigo} ${nombre} ya existía`); return ya.rows[0]; }
    const r = await db.query(
      `insert into public.genericos (codigo, nombre, tipo, categoria, area, unidad_base, estado, nota)
       values (privado.codigo_generico('BAR', $2::public.tipo_generico), $1, $2::public.tipo_generico, $3, 'BAR', $4::public.unidad_base, 'PROVISIONAL', $5)
       returning id, codigo`, [nombre, tipo, categoria, unidad, nota]);
    console.log(`+ ${r.rows[0].codigo} ${nombre} (${tipo})`);
    return r.rows[0];
  };

  for (const m of NUEVOS_MPE) {
    await crearGenerico(m.nombre, 'MPe', m.categoria, m.unidad, `Alta para las fichas de subprocesos de barra (${ORIGEN}): falta crear su producto de compra.`);
  }

  let siguiente = (await db.query(`select coalesce(max((substring(f.codigo from '^#(\\d+)$'))::int), 0) + 1 as n
                                     from public.fichas f join public.genericos g on g.id = f.generico_id where g.area = 'BAR'`)).rows[0].n;
  for (const f of FICHAS) {
    const gen = await crearGenerico(f.nombre, 'MPI', 'MPI', 'g', `Subproceso de barra (${ORIGEN}).`);
    const tiene = await db.query(`select codigo from public.fichas where generico_id = $1 and vigente_hasta is null`, [gen.id]);
    if (tiene.rows.length) { console.log(`  ya tiene ficha ${tiene.rows[0].codigo}: no se toca`); continue; }
    const lineas = [];
    for (const x of f.lineas) {
      const ing = await buscar(x.ing);
      lineas.push({ generico_id: ing.id, cantidad: x.cantidad, unidad: x.unidad, nota: x.nota ?? null });
    }
    const p = {
      generico_id: gen.id, codigo: `#${siguiente}`, neto_esperado: f.neto ?? null, metodo: f.metodo,
      tiempo_min: f.tiempo ?? null, empaque: f.empaque ?? null, procedimiento: f.procedimiento,
      puntos: f.puntos ?? [], alergenos: f.alergenos ?? [], observaciones: f.observaciones ?? null,
      origen: ORIGEN, lineas, almacenamientos: [],
    };
    const r = (await db.query('select public.guardar_ficha($1::jsonb) as r', [JSON.stringify(p)])).rows[0].r;
    console.log(`  ficha #${siguiente} ${f.nombre}:`, r.ok === false ? 'RECHAZADA' : 'ok', JSON.stringify(r));
    if (r.ok === false) throw new Error(`guardar_ficha rechazó ${f.nombre}`);
    siguiente++;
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
