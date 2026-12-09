// =====================================================================================
// Carga los 9 cócteles de «Coctelería Regional» (01_BAR/05_Fichas_Tecnicas, formato COCT-L 1,
// Frank Motato, 27/10/2026) que no existían en la app. Anthony pidió agregarlos el 08/12/2026.
//   node scripts/migracion/cargar_cocteles_regionales.mjs            — prueba: muestra y deshace
//   node scripts/migracion/cargar_cocteles_regionales.mjs --aplicar  — guarda
// Va por public.guardar_ficha (mismas validaciones y bitácora que la app), como administración.
// Idempotente: no crea un genérico que ya existe ni una ficha a un genérico que ya tiene.
// Los cócteles nacen PROVISIONALES en la sección AUTOR, con códigos C46…C54, sin precio de venta.
// Lo que el PDF trae dudoso o contradictorio queda en «observaciones» como PENDIENTE.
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
const ORIGEN = 'COCTELERÍA REGIONAL';

// genéricos que faltan en el catálogo de barra (quedan PROVISIONALES)
const NUEVOS = [
  { nombre: 'Sirope de panela', tipo: 'MPI', categoria: 'MPI', unidad: 'g',
    nota: `Subproceso de barra para la coctelería regional (${ORIGEN}): falta su ficha (receta y neto).` },
  { nombre: 'Lulo deshidratado', tipo: 'MPI', categoria: 'MPI', unidad: 'g',
    nota: `Garnish de la coctelería regional (${ORIGEN}): falta su ficha.` },
  { nombre: 'Hoja de bijao', tipo: 'MPe', categoria: 'FRUVER', unidad: 'g',
    nota: `Alta para la coctelería regional (${ORIGEN}): falta crear su producto de compra.` },
  { nombre: 'Cerveza Club Colombia Dorada', tipo: 'MPe', categoria: 'CERVEZA', unidad: 'und',
    nota: `Alta para «Un Borondazo Vé» (${ORIGEN}): falta crear su producto de compra.` },
];

const l = (ing, cantidad, unidad, nota, factor) => ({ ing, cantidad, unidad, nota, factor });
const ZUMO = 'BAR_MPi_0001';          // Zumo de Limón (Súper limón)
const OLEO = 'BAR_MPi_0089';          // Óleo de sandía
const SANDIA_DESH = 'BAR_MPi_0094';   // Sandía deshidratada
const CORDIAL_LULO = 'BAR_MPi_0092';  // Cordial de lulo (la hoja de subprocesos lo llama «Sirope de lulo»)
const AGUARDIENTE = 'BAR_MPe_0154';   // Licor Aguardiente Origen Atardecer
const VICHE = 'BAR_MPe_0357';

const COCTELES = [
  {
    codigo: 'C46', nombre: 'El Patillazo', concepto: 'Región Atlántica · inspirado en el patillazo costeño',
    metodo: 'Directo',
    presentacion: 'Copa globo corrugada con hielo. Garnish: sandía deshidratada y pimienta rosada. Inspirado en el patillazo tradicional de la Costa Atlántica.',
    descripcion: 'Fresco, frutal y aromático. La sandía aporta dulzor y notas jugosas; el limón equilibra con acidez, mientras que la soda de manzana hace un símil de la gaseosa tradicional de la costa.',
    lineas: [l(OLEO, 60, 'ml'), l('BAR_MPe_0118', 1, 'und', 'En la receta: Mil 976 Manzana'), l(ZUMO, 30, 'ml'),
             l(SANDIA_DESH, 1, 'und', 'Garnish'), l('BAR_MPe_0126', 1, 'g', 'Garnish')],
    procedimiento: ['Agregar los ingredientes directo a la copa.', 'Agregar hielo y completar con la Mil 976 Manzana.'],
  },
  {
    codigo: 'C47', nombre: 'La Fresca', concepto: 'Región Atlántica · inspirado en el patillazo costeño',
    metodo: 'Dry shake y luego shake con hielo',
    presentacion: 'Vaso Collins largo con hielo. Garnish: sandía deshidratada y pimienta rosada. Servir inmediatamente después del agitado para conservar la textura de la espuma.',
    descripcion: 'Fresco, frutal y aromático. La sandía aporta dulzor y notas jugosas; el limón equilibra con acidez, mientras la ginebra suma complejidad botánica. La clara crea una textura suave y espumosa, y la pimienta rosada aporta un toque especiado y floral.',
    lineas: [l(OLEO, 60, 'ml'), l('BAR_MPe_0133', 45, 'ml'), l(ZUMO, 30, 'ml'),
             l('BAR_MPe_0023', 1, 'und', 'En la receta: clara de huevo 15 ml · solo la clara: se costea el huevo entero'),
             l('BAR_MPe_0126', 1, 'g'), l(SANDIA_DESH, 1, 'und', 'Garnish')],
    procedimiento: [
      'Agregar al shaker el óleo de sandía, la ginebra Monkey 47, el zumo de limón, la clara de huevo y la pimienta rosada.',
      'Realizar un dry shake, sin hielo, para ayudar a formar cuerpo y espuma con la clara.',
      'Añadir hielo y agitar enérgicamente hasta enfriar.',
      'Colar en un vaso Collins largo con hielo fresco.',
      'Decorar con sandía deshidratada y pimienta rosada.',
    ],
    alergenos: ['Huevo'],
  },
  {
    codigo: 'C48', nombre: 'Canelazo', concepto: 'Región Andina · inspirado en el canelazo tradicional',
    metodo: 'Directo',
    presentacion: 'Copa balón corrugada. Garnish: hoja de albahaca y limón fresco. Interpreta el canelazo con panela y notas frutales.',
    descripcion: 'Aromático, frutal y equilibrado. La panela recuerda el dulzor cálido del canelazo.',
    lineas: [l('BAR_MPe_0115', 1, 'und', 'En la receta: Mil 976 Ginger Beer'), l('Sirope de panela', 60, 'ml'), l(ZUMO, 30, 'ml')],
    procedimiento: [],
    observaciones: 'PENDIENTE: el procedimiento del PDF es copia del de «Nube del Arriero» (aguardiente, cordial de lulo, espuma de café, copa coupé) y no corresponde a esta receta; se dejó vacío. La descripción del PDF menciona agua tónica, pero la receta lleva ginger beer. Falta la ficha del sirope de panela. Confirmar con el jefe de barra.',
  },
  {
    codigo: 'C49', nombre: 'Nube del Arriero', concepto: 'Región Andina · inspirado en el canelazo tradicional',
    metodo: 'Batido en shaker; espuma al final',
    presentacion: 'Copa coupé fría. Garnish: espuma de café, hoja de albahaca y lulo deshidratado. La espuma se incorpora al final del servicio.',
    descripcion: 'Aromático, frutal y equilibrado. La panela recuerda el dulzor cálido del canelazo; el aguardiente aporta carácter anisado, el lulo ofrece una acidez tropical y la espuma de café suma un contraste tostado y aromático.',
    lineas: [l(AGUARDIENTE, 45, 'ml'), l('Sirope de panela', 45, 'ml'), l(ZUMO, 30, 'ml'),
             l(CORDIAL_LULO, 30, 'ml', 'En la receta: Sirope de lulo'), l('BAR_MPi_0045', 150, 'g', 'Cantidad por confirmar'),
             l('BAR_MPe_0153', 15, 'ml', 'En la receta: Zambuca'), l('Lulo deshidratado', 1, 'und', 'Garnish')],
    procedimiento: [
      'Enfriar previamente la copa coupé.',
      'Agregar al shaker el aguardiente, el sirope de panela, el zumo de limón y el cordial de lulo. No agregar todavía la espuma de café.',
      'Añadir hielo y agitar enérgicamente hasta enfriar.',
      'Colar en la copa coupé fría.',
      'Terminar con espuma de café y decorar con una hoja de albahaca y lulo deshidratado.',
    ],
    observaciones: 'PENDIENTE: el PDF pide 150 g de espuma de café (el Sour Café Almendrado usa 20 g); confirmar. La sambuca (15 ml) está en los ingredientes pero no en el procedimiento: confirmar en qué paso va. Falta la ficha del sirope de panela.',
  },
  {
    codigo: 'C50', nombre: 'Soga y Sabana', concepto: 'Región Orinoquía · inspirado en el guarapo y la sabana',
    metodo: 'Batido en shaker y terminado con ginger beer',
    presentacion: 'Vaso Collins corrugado con hielo. Garnish: piña deshidratada y hojas de albahaca. La ginger beer se añade al final para conservar su efervescencia.',
    descripcion: 'Tropical, especiado y refrescante. El bourbon aporta notas de vainilla, madera y caramelo; el guarapo y la panela recuerdan el dulzor de la caña, mientras el limón equilibra y la ginger beer añade burbujas y un toque picante. La albahaca aporta frescura herbal.',
    lineas: [l('BAR_MPe_0107', 45, 'ml'), l('BAR_MPi_0091', 60, 'ml'), l('Sirope de panela', 30, 'ml'), l(ZUMO, 30, 'ml'),
             l('BAR_MPe_0115', 100, 'ml', 'Botella Mil976 de 330 ml', 1 / 330),
             l('BAR_MPi_0061', 1, 'und', 'Garnish'), l('BAR_MPe_0002', 1, 'g', 'Garnish')],
    procedimiento: [
      'Agregar al shaker el Bulleit Bourbon, el guarapo, el sirope de panela y el zumo de limón. Reservar la ginger beer.',
      'Añadir hielo y agitar enérgicamente hasta enfriar.',
      'Servir en un vaso Collins corrugado con hielo fresco.',
      'Completar con ginger beer y mezclar suavemente para conservar la efervescencia.',
      'Decorar con piña deshidratada y hojas de albahaca.',
    ],
    observaciones: 'PENDIENTE: falta la ficha del sirope de panela.',
  },
  {
    codigo: 'C51', nombre: 'Curandero', concepto: 'Región Pacífica · sabores ancestrales y tropicales',
    metodo: 'Batido en shaker',
    presentacion: 'Vaso tiki largo con hielo abundante. Garnish: naranja deshidratada y hojas de albahaca. Servir sobre hielo abundante para mantenerlo frío.',
    descripcion: 'Herbal, cítrico y tropical. Combina la identidad del viche y la albahaca con notas especiadas del falernum. El limón aporta frescura y el licor de limoncillo refuerza las notas cítricas y herbales.',
    lineas: [l(VICHE, 60, 'ml'), l('BAR_MPi_0090', 45, 'ml'), l('BAR_MPi_0013', 30, 'ml', 'En la receta: Schrup Stella du Solei'),
             l(ZUMO, 30, 'ml'), l('BAR_MPi_0042', 30, 'ml'), l('BAR_MPi_0060', 1, 'und', 'Garnish'), l('BAR_MPe_0031', 1, 'g')],
    procedimiento: [
      'Agregar al shaker la infusión de viche y albahaca, el falernum ancestral, el sirope du solei, el zumo de limón y el licor de limoncillo.',
      'Añadir hielo y agitar enérgicamente hasta enfriar.',
      'Llenar un vaso tiki largo con hielo abundante.',
      'Colar la mezcla en el vaso.',
      'Decorar con naranja deshidratada y hojas de albahaca.',
    ],
    alergenos: ['Maní'],
    observaciones: 'PENDIENTE: el procedimiento habla de «infusión de viche y albahaca» y el garnish de hojas de albahaca, pero los ingredientes traen viche solo y 1 g de limoncillo. Confirmar si existe esa infusión y si el garnish es albahaca o limoncillo. Lleva maní por el falernum.',
  },
  {
    codigo: 'C52', nombre: 'Noche en la Manigua', concepto: 'Región Amazónica · frutos, viche y aromas de bosque',
    metodo: 'Batido en shaker; ahumado de vaso con canela',
    presentacion: 'Vaso rockero con hielo grande tipo perfect ice. Garnish: hoja de bijao y crocante de açaí. Ahumar previamente el vaso con canela y servir la mezcla recién agitada.',
    descripcion: 'Intenso, frutal y envolvente. El açaí aporta notas de frutos oscuros y acidez; el viche, aunque no es de la región, da un símil de sus licores macerados y aporta carácter, y el licor de chocolate suma profundidad dulce y tostada. La canela aporta calidez aromática y el humo perfuma el primer contacto con el cóctel.',
    lineas: [l('BAR_MPi_0093', 45, 'ml'), l(VICHE, 45, 'ml'), l(ZUMO, 15, 'ml'),
             l('BAR_MPe_0087', 30, 'ml', 'En la receta: Tequila Olmeca de chocolate'), l('BAR_MPe_0010', 2, 'g', 'Para ahumar el vaso'),
             l('Hoja de bijao', 1, 'g', 'Garnish'), l('BAR_MPe_0044', 15, 'ml')],
    procedimiento: [
      'Ahumar previamente el vaso rockero con canela y reservarlo.',
      'Agregar al shaker el shrub de açaí, el viche, el zumo de limón y el licor de chocolate.',
      'Añadir hielo y agitar enérgicamente hasta enfriar.',
      'Colocar un hielo grande tipo perfect ice en el vaso ahumado y colar la mezcla.',
      'Decorar con una hoja de bijao y un crocante de açaí.',
    ],
    observaciones: 'PENDIENTE: la miel de agave (15 ml) está en los ingredientes pero no en el procedimiento. El «crocante de açaí» del garnish no tiene receta ni ingrediente. Confirmar con el jefe de barra.',
  },
  {
    codigo: 'C53', nombre: "Agua'e Lulo", concepto: 'Valle del Cauca · Cali',
    metodo: 'Directo',
    presentacion: 'Copa balón corrugada con hielo. Garnish: lulo deshidratado y crusta de sal de lulo.',
    descripcion: 'Refrescante, cítrico y frutal, con el carácter ácido y tropical del lulo. La soda termina la frescura con la efervescencia.',
    lineas: [l('Lulo deshidratado', 1, 'und', 'Garnish'), l(CORDIAL_LULO, 60, 'ml', 'En la receta: Sirope de lulo'),
             l(ZUMO, 30, 'ml'), l('BAR_MPe_0058', 1, 'und')],
    procedimiento: [
      'Preparar la crusta humedeciendo el borde de la copa y cubriéndolo con sal de lulo.',
      'En una copa corrugada con hielo mezclar todos los ingredientes.',
      'Terminar con la soda.',
      'Decorar con lulo deshidratado.',
    ],
    observaciones: 'PENDIENTE: la «sal de lulo» de la crusta no está en los ingredientes ni tiene ficha. Falta la ficha del lulo deshidratado.',
  },
  {
    codigo: 'C54', nombre: 'Un Borondazo Vé', concepto: 'Valle del Cauca · Cali',
    metodo: 'Mezclado en pócima de servicio; cerveza aparte',
    presentacion: 'Vaso Collins corrugado con hielo. Garnish: lulo deshidratado y crusta de sal de lulo. Servicio tipo experiencia: la base se mezcla en una pócima y se lleva a la mesa junto con la cerveza Club Dorada.',
    descripcion: 'Refrescante, cítrico y frutal, con el aroma anisado del aguardiente y el carácter ácido y tropical del lulo. La cerveza aporta burbujas, un amargor suave y un final seco que recuerda el ambiente relajado de un borondo caleño.',
    lineas: [l(AGUARDIENTE, 30, 'ml'), l(CORDIAL_LULO, 15, 'ml', 'En la receta: «Sirope de lujo»'),
             l(ZUMO, 1, 'dash'), l('Cerveza Club Colombia Dorada', 1, 'und'), l('Lulo deshidratado', 1, 'und', 'Garnish')],
    procedimiento: [
      'Preparar la crusta humedeciendo el borde del vaso y cubriéndolo con sal de lulo.',
      'En una pócima de servicio, mezclar el aguardiente, el cordial de lulo y el zumo de limón.',
      'Llenar un vaso Collins corrugado con hielo y servir la mezcla.',
      'Llevar a la mesa junto con la Club Dorada para completar el servicio según el protocolo de la casa.',
      'Decorar con lulo deshidratado.',
    ],
    observaciones: 'PENDIENTE: el PDF dice «Sirope de lujo»; se cargó como cordial de lulo, como dice el procedimiento. La «sal de lulo» de la crusta no está en los ingredientes. En el PDF tiene el mismo número (6) que Agua\'e Lulo.',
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
                               where area = 'BAR' and activo and (codigo = $1 or nombre_norm = privado.normalizar($1))`, [ref]);
    if (r.rows.length !== 1) throw new Error(`«${ref}»: ${r.rows.length} coincidencias en el catálogo de barra.`);
    return r.rows[0];
  };
  const existente = async (nombre) =>
    (await db.query(`select id, codigo from public.genericos where area = 'BAR' and nombre_norm = privado.normalizar($1)`, [nombre])).rows[0];

  for (const m of NUEVOS) {
    const ya = await existente(m.nombre);
    if (ya) { console.log(`= ${ya.codigo} ${m.nombre} ya existía`); continue; }
    const r = await db.query(
      `insert into public.genericos (codigo, nombre, tipo, categoria, area, unidad_base, estado, nota)
       values (privado.codigo_generico('BAR', $2::public.tipo_generico), $1, $2::public.tipo_generico, $3, 'BAR', $4::public.unidad_base, 'PROVISIONAL', $5)
       returning codigo`, [m.nombre, m.tipo, m.categoria, m.unidad, m.nota]);
    console.log(`+ ${r.rows[0].codigo} ${m.nombre} (${m.tipo})`);
  }

  for (const c of COCTELES) {
    let gen = await existente(c.nombre);
    if (!gen) {
      gen = (await db.query(
        `insert into public.genericos (codigo, nombre, tipo, categoria, area, unidad_base, estado, seccion_carta, forma_venta, nota)
         values ($1, $2, 'BEBIDA', 'COCTEL', 'BAR', 'und', 'PROVISIONAL', 'AUTOR', 'PREPARADA', $3)
         returning id, codigo`,
        [`BAR_BEB_${c.codigo}`, c.nombre, `Coctelería regional (${ORIGEN}) · ${c.concepto}. Responsable: Frank Motato, jefe de barra.`])).rows[0];
      console.log(`+ ${gen.codigo} ${c.nombre}`);
    } else console.log(`= ${gen.codigo} ${c.nombre} ya existía`);
    const tiene = await db.query(`select codigo from public.fichas where generico_id = $1 and vigente_hasta is null`, [gen.id]);
    if (tiene.rows.length) { console.log(`  ya tiene ficha ${tiene.rows[0].codigo}: no se toca`); continue; }
    const lineas = [];
    for (const x of c.lineas) {
      const ing = await buscar(x.ing);
      lineas.push({ generico_id: ing.id, cantidad: x.cantidad, unidad: x.unidad, nota: x.nota ?? null, factor: x.factor ?? null });
    }
    const p = {
      generico_id: gen.id, codigo: c.codigo, neto_esperado: 1, metodo: c.metodo, presentacion: c.presentacion,
      descripcion: c.descripcion, procedimiento: c.procedimiento, alergenos: c.alergenos ?? [],
      observaciones: c.observaciones ?? null, origen: ORIGEN, puntos: [], almacenamientos: [], lineas,
    };
    const r = (await db.query('select public.guardar_ficha($1::jsonb) as r', [JSON.stringify(p)])).rows[0].r;
    console.log(`  ficha ${c.codigo}:`, r.ok === false ? 'RECHAZADA' : 'ok', JSON.stringify(r.avisos ?? r.advertencias ?? r));
    if (r.ok === false) throw new Error(`guardar_ficha rechazó ${c.nombre}`);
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
