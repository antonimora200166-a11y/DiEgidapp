// Roles de la app (enum public.rol_app del esquema aprobado) y lo que cada uno ve en el menú.
// Los permisos reales viven en la base (RLS y RPC): esto solo decide qué se muestra.
export type Rol = 'admin' | 'jefe_bar' | 'aux_bar' | 'chef' | 'sous_chef' | 'aux_cocina' | 'servicio' | 'auditor';
export type Area = 'BAR' | 'COCINA';

export const ROLES: { rol: Rol; nombre: string; areas: Area[] }[] = [
  { rol: 'jefe_bar', nombre: 'Jefe de barra', areas: ['BAR'] },
  { rol: 'aux_bar', nombre: 'Auxiliar de barra', areas: ['BAR'] },
  { rol: 'chef', nombre: 'Chef', areas: ['COCINA'] },
  { rol: 'sous_chef', nombre: 'Sous chef', areas: ['COCINA'] },
  { rol: 'aux_cocina', nombre: 'Auxiliar de cocina', areas: ['COCINA'] },
  { rol: 'servicio', nombre: 'Asesor de servicio', areas: [] },
  { rol: 'admin', nombre: 'Administración', areas: ['BAR', 'COCINA'] },
  { rol: 'auditor', nombre: 'Auditoría (solo lectura)', areas: [] },
];
export const nombreRol = (r: Rol) => ROLES.find((x) => x.rol === r)?.nombre ?? r;

export type Perfil = {
  id: string; nombre: string; usuario: string | null; rol: Rol; areas: Area[]; activo: boolean; debe_cambiar_clave: boolean;
};

// Áreas donde opera: el admin en todas (privado.opera_en)
export const areasDe = (p: Perfil): Area[] => (p.rol === 'admin' ? ['BAR', 'COCINA'] : p.areas);

// privado.puede_operar: registra hechos (recepción, conteo, alta provisional)
export const puedeOperar = (p: Perfil, a: Area) =>
  ['admin', 'jefe_bar', 'aux_bar', 'chef', 'sous_chef', 'aux_cocina'].includes(p.rol) && areasDe(p).includes(a);

// privado.edita_area: valida provisionales y edita maestros
export const editaArea = (p: Perfil, a: Area) =>
  p.rol === 'admin' || (a === 'BAR' && p.rol === 'jefe_bar') || (a === 'COCINA' && ['chef', 'sous_chef'].includes(p.rol));

// privado.ve_precios: costos, valores y precios de todo el establecimiento solo los ve
// administración (decisión de Anthony, 06–07/11/2026). La base ya los manda vacíos a los demás;
// esto solo decide qué columnas y textos se muestran.
export const vePrecios = (p: Perfil) => p.rol === 'admin';

// privado.edita_ficha: crean y cambian fichas técnicas (cada cambio es una versión nueva)
export const editaFicha = (p: Perfil, a: Area) =>
  p.rol === 'admin' || (a === 'BAR' && p.rol === 'jefe_bar') || (a === 'COCINA' && p.rol === 'chef');

export type Opcion = { ruta: string; titulo: string; detalle: string; icono: string };
export function menuDe(p: Perfil): Opcion[] {
  const m: Opcion[] = [];
  if (areasDe(p).some((a) => puedeOperar(p, a))) m.push({ ruta: '/recibir', titulo: 'Recibir', detalle: 'Mercancía de proveedores, con foto de la factura', icono: 'recibir' });
  if (areasDe(p).some((a) => puedeOperar(p, a))) m.push({ ruta: '/produccion', titulo: 'Producción', detalle: 'Fichas técnicas, producir lotes y su trazabilidad', icono: 'producir' });
  if (areasDe(p).some((a) => puedeOperar(p, a))) m.push({ ruta: '/trasladar', titulo: 'Trasladar', detalle: 'Mover mercancía entre zonas: bodega → barra', icono: 'trasladar' });
  if (areasDe(p).some((a) => puedeOperar(p, a))) m.push({ ruta: '/bajas', titulo: 'Reportar pérdida', detalle: 'Lo que se dañó o venció, cortesías y mal hechos', icono: 'bajas' });
  if (areasDe(p).some((a) => puedeOperar(p, a))) m.push({ ruta: '/conteo', titulo: 'Contar', detalle: 'Conteo por zona (y el conteo inicial)', icono: 'contar' });
  if (p.rol !== 'servicio') m.push({ ruta: '/historial', titulo: 'Historial', detalle: 'Lo registrado, y anular lo que quedó mal', icono: 'historial' });
  if (p.rol !== 'servicio') m.push({ ruta: '/existencias', titulo: 'Existencias', detalle: 'Qué hay en cada zona y cuánto vale', icono: 'existencias' });
  if (p.rol !== 'servicio') m.push({ ruta: '/fichas', titulo: 'Fichas técnicas', detalle: 'Recetas de MPI, cócteles y platos', icono: 'fichas' });
  if (areasDe(p).length && p.rol !== 'servicio') m.push({ ruta: '/pedido', titulo: 'Pedido sugerido', detalle: 'Lo que está en el mínimo, por proveedor, listo para mandar', icono: 'pedido' });
  if (vePrecios(p)) m.push({ ruta: '/proveedores', titulo: 'Proveedores', detalle: 'Dependencia, riesgos, repetidos y qué le compramos a cada uno', icono: 'proveedores' });
  // precios y costos de la carta: solo administración (decisión de Anthony, 06/11/2026)
  if (p.rol === 'admin') m.push({ ruta: '/carta', titulo: 'Carta y margen', detalle: 'Costo de cada cóctel y plato contra su precio', icono: 'carta' });
  if (p.rol === 'admin') m.push({ ruta: '/alertas', titulo: 'Alertas', detalle: 'Lo que hay que revisar, a quién se asignó y cómo se resolvió', icono: 'alerta' });
  else if (p.rol !== 'servicio' && p.rol !== 'auditor') m.push({ ruta: '/alertas', titulo: 'Mis alertas', detalle: 'Lo que administración le pidió revisar', icono: 'alerta' });
  // los conteos de barra y cocina esperan la aprobación de administración (decisión de Anthony, 05/12/2026)
  if (p.rol === 'admin') m.push({ ruta: '/conteo/aprobar', titulo: 'Aprobar conteos', detalle: 'Diferencias de los conteos antes de aplicarlas al kardex', icono: 'revision' });
  if (p.rol === 'admin') m.push({ ruta: '/consulta', titulo: 'Consulta', detalle: 'Ventas de Odoo, costo teórico, margen e ingeniería de menú', icono: 'consulta' });
  if (p.rol !== 'servicio') m.push({ ruta: '/catalogo', titulo: 'Catálogo', detalle: 'Buscar productos y validar los provisionales', icono: 'catalogo' });
  if (p.rol === 'admin' || p.rol === 'auditor' || areasDe(p).some((a) => editaArea(p, a))) m.push({ ruta: '/catalogo/calidad', titulo: 'Calidad del catálogo', detalle: 'Verificar A/B, duplicados, unidades y clases en una bandeja', icono: 'calidad' });
  if (areasDe(p).some((a) => puedeOperar(p, a))) m.push({ ruta: '/catalogo/nuevo', titulo: 'Crear producto', detalle: 'Alta provisional, con búsqueda de parecidos', icono: 'nuevo' });
  if (p.rol === 'admin' || p.rol === 'auditor' || areasDe(p).some((a) => editaArea(p, a))) m.push({ ruta: '/arranque', titulo: '¿Listo para arrancar?', detalle: 'Lo que falta para operar con la app', icono: 'arranque' });
  if (p.rol === 'admin') m.push({ ruta: '/admin/zonas', titulo: 'Zonas', detalle: 'Crear zonas y ordenar sus productos para el conteo', icono: 'contar' });
  if (p.rol === 'admin') m.push({ ruta: '/admin/usuarios', titulo: 'Usuarios', detalle: 'Crear usuarios y asignar roles', icono: 'usuarios' });
  if (p.rol === 'admin') m.push({ ruta: '/admin/ia', titulo: 'IA de facturas', detalle: 'Revisar la clave de Anthropic y el crédito', icono: 'escanear' });
  if (p.rol === 'admin' || p.rol === 'auditor') m.push({ ruta: '/admin/registro', titulo: 'Registro', detalle: 'Quién hizo qué, y los errores de la app', icono: 'registro' });
  return m;
}

// Cómo se agrupan las pantallas en Inicio: lo que se registra, lo que se revisa, el catálogo y la administración.
export type GrupoMenu = 'Operación' | 'Gestión' | 'Catálogo' | 'Administración';
export const GRUPOS_MENU: GrupoMenu[] = ['Operación', 'Gestión', 'Catálogo', 'Administración'];
const GRUPO_DE: Record<string, GrupoMenu> = {
  '/recibir': 'Operación', '/produccion': 'Operación', '/trasladar': 'Operación', '/bajas': 'Operación', '/conteo': 'Operación',
  '/catalogo/nuevo': 'Operación',
  '/historial': 'Gestión', '/existencias': 'Gestión', '/pedido': 'Gestión', '/proveedores': 'Gestión', '/carta': 'Gestión',
  '/alertas': 'Gestión', '/consulta': 'Gestión', '/conteo/aprobar': 'Gestión',
  '/catalogo': 'Catálogo', '/catalogo/calidad': 'Catálogo', '/fichas': 'Catálogo',
};
export const grupoDe = (ruta: string): GrupoMenu => GRUPO_DE[ruta] ?? 'Administración';

// Barra inferior del celular: Inicio, las tres pantallas de más uso de su modo y «Más» con el resto.
// Operación (barra y cocina) registra; administración consulta; auditoría revisa.
const PRINCIPALES: Record<'operacion' | 'gestion' | 'auditoria', string[]> = {
  operacion: ['/recibir', '/produccion', '/conteo'],
  gestion: ['/consulta', '/alertas', '/carta'],
  auditoria: ['/historial', '/existencias', '/admin/registro'],
};
const CORTO: Record<string, string> = {
  '/produccion': 'Producir', '/conteo': 'Contar', '/fichas': 'Fichas', '/admin/registro': 'Registro', '/carta': 'Carta', '/alertas': 'Alertas',
  '/bajas': 'Pérdida',
};
export type OpcionNav = { ruta: string; titulo: string; icono: string };
export function navDe(p: Perfil): { principales: OpcionNav[]; resto: Opcion[] } {
  const menu = menuDe(p);
  const modo = p.rol === 'admin' ? 'gestion' : p.rol === 'auditor' ? 'auditoria' : 'operacion';
  const elegidas = PRINCIPALES[modo].map((r) => menu.find((o) => o.ruta === r)).filter((o): o is Opcion => !!o);
  const principales = [{ ruta: '/', titulo: 'Inicio', icono: 'inicio' },
    ...elegidas.map((o) => ({ ruta: o.ruta, titulo: CORTO[o.ruta] ?? o.titulo, icono: o.icono }))];
  return { principales, resto: menu.filter((o) => !elegidas.includes(o)) };
}

// Se entra con usuario corto; Supabase Auth guarda un correo interno.
export const DOMINIO = process.env.NEXT_PUBLIC_DOMINIO_USUARIOS || 'usuarios.diegida.local';
export const correoDe = (usuario: string) => {
  const u = usuario.trim().toLowerCase();
  return u.includes('@') ? u : `${u}@${DOMINIO}`;
};
export const USUARIO_VALIDO = /^[a-z0-9][a-z0-9._-]{2,29}$/;
