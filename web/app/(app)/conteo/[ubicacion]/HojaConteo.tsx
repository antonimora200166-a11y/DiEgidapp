'use client';
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { fmtCantidad } from '@/lib/catalogo';
import { entenderDictado, type Dictado } from '@/lib/voz';
import { asociarCodigo, leerCodigo } from '@/lib/escaneo';
import Escaner from '@/components/Escaner';
import Icono from '@/components/Icono';
import { cancelarConteo, guardarBorrador, registrarConteo, tomarConteo, type LineaConteo, type ResultadoConteo } from '../acciones';
import { confirmar } from '@/components/Dialogo';
import RegistrarTara from './RegistrarTara';
import { Revisiones } from '@/components/RechazoConMotivo';
import { useEnvio } from '@/lib/envio';
import { fecha as fmtFecha } from '@/lib/formato';
import { avisar } from '@/components/Avisos';
import { mensajesHumanos } from '@/lib/mensajes';

export type ProductoHoja = {
  producto_id: string; codigo: string; generico: string; marca: string; presentacion: string; categoria: string;
  unidad_base: 'g' | 'ml' | 'und'; unidad_compra: string; contenido_base: number | null; contenido_variable: boolean;
  tiene_tara: boolean; tiene_kardex: boolean; asignado: boolean; orden: number | null; estado: string;
  clase_abc: 'A' | 'B' | 'C' | null; ultimo_conteo: string | null; toca: boolean; en_hoja: boolean;
};
// Lo que se escribe por producto, como texto para no perder lo que la persona teclea
type Captura = { cerradas: string; suelto: string; peso: string; nohay?: boolean };
const VACIA: Captura = { cerradas: '', suelto: '', peso: '' };
// Cada tipo de conteo lleva su propio borrador: cambiar de tipo no borra el otro
type Parte = { capturas: Record<string, Captura>; recontar: Record<string, number>; extras: string[] };
type Borrador = { inicial: Parte; normal: Parte; obs: string };
const PARTE_VACIA: Parte = { capturas: {}, recontar: {}, extras: [] };
const BORRADOR_VACIO: Borrador = { inicial: PARTE_VACIA, normal: PARTE_VACIA, obs: '' };
export type SesionMia = { id: string; borrador: unknown } | null;
export type Devuelto = { codigo: string; motivo: string | null; borrador: unknown } | null;

const num = (s: string) => { const n = Number(s.replace(',', '.')); return s.trim() === '' || !Number.isFinite(n) ? null : n; };
// Se cuenta por unidades cerradas cuando la presentación trae un contenido fijo mayor que 1 unidad base
const porCerradas = (p: ProductoHoja) => !p.contenido_variable && (p.contenido_base ?? 0) > 1;
const nombreDe = (p: ProductoHoja) => [p.generico, p.marca, p.presentacion].filter(Boolean).join(' · ');
const sinTildes = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const cuenta = (c?: Captura) => !!c && (!!c.nohay || c.cerradas.trim() !== '' || c.suelto.trim() !== '' || c.peso.trim() !== '');
const hayAlgo = (b: Borrador) => [b.inicial, b.normal].some((p) => Object.values(p.capturas).some(cuenta) || p.extras.length > 0);
const hora = (iso: string | Date) => new Date(iso).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Bogota' });

// Lee un borrador guardado (de la app, de un conteo devuelto o de este equipo) sin confiar en su forma
function leerBorrador(x: unknown): Borrador | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Partial<Borrador>;
  const parte = (p: unknown): Parte => {
    const q = (p ?? {}) as Partial<Parte>;
    return { capturas: q.capturas && typeof q.capturas === 'object' ? q.capturas : {},
             recontar: q.recontar && typeof q.recontar === 'object' ? q.recontar : {},
             extras: Array.isArray(q.extras) ? q.extras.filter((e) => typeof e === 'string') : [] };
  };
  return { inicial: parte(o.inicial), normal: parte(o.normal), obs: typeof o.obs === 'string' ? o.obs : '' };
}

// reconocimiento de voz del navegador (Chrome en Android y PC); sin él, el botón no aparece
type Reconocedor = { lang: string; continuous: boolean; interimResults: boolean; start: () => void; stop: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };
const crearReconocedor = (): Reconocedor | null => {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: new () => Reconocedor; webkitSpeechRecognition?: new () => Reconocedor };
  const C = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return C ? new C() : null;
};

type Sync = { estado: 'nada' | 'guardando' | 'guardado' | 'local'; hora?: string }
  | { estado: 'ocupada'; responsable: string; desde: string }
  | { estado: 'cerrada'; cierre: 'LIBERADA' | 'ENVIADA'; por?: string | null }
  | { estado: 'pendiente'; codigo: string };

export default function HojaConteo({ ubicacion, productos, haceInicial, esAdmin, sinVerificar = [], sesion, devuelto, sinAsignados }: {
  ubicacion: string; productos: ProductoHoja[]; haceInicial: boolean; esAdmin: boolean; sinVerificar?: string[];
  sesion: SesionMia; devuelto: Devuelto; sinAsignados: boolean;
}) {
  const router = useRouter();
  const envio = useEnvio();
  const noVerificado = useMemo(() => new Set(sinVerificar), [sinVerificar]);
  const sinKardex = useMemo(() => productos.filter((p) => !p.tiene_kardex), [productos]);
  const conKardex = useMemo(() => productos.filter((p) => p.tiene_kardex), [productos]);
  // si nada tiene kardex y quien cuenta es jefe, el conteo que corresponde es el inicial
  const [inicial, setInicial] = useState(haceInicial && sinKardex.length > 0 && conKardex.length === 0);
  const claveLocal = `sgi-conteo:${ubicacion}`;

  const [borr, setBorr] = useState<Borrador>(BORRADOR_VACIO);
  const [cargado, setCargado] = useState(false);
  const [sucio, setSucio] = useState(false);          // solo lo que la persona cambia se manda a la app
  const [sesionId, setSesionId] = useState<string | null>(sesion?.id ?? null);
  const [sync, setSync] = useState<Sync>({ estado: 'nada' });
  const [vieneDevuelto, setVieneDevuelto] = useState(false);
  const parte = inicial ? borr.inicial : borr.normal;
  const { capturas, recontar, extras } = parte;

  const [filtro, setFiltro] = useState('');
  const [soloFaltan, setSoloFaltan] = useState(false);
  const [buscarOtro, setBuscarOtro] = useState('');
  const [vozDisponible, setVozDisponible] = useState(false);
  const [escuchando, setEscuchando] = useState(false);
  const [oido, setOido] = useState<{ texto: string; d?: Dictado; antes?: Captura; error?: string; leido?: boolean } | null>(null);
  const [escaneando, setEscaneando] = useState(false);
  const [porAsociar, setPorAsociar] = useState<string | null>(null);
  const [buscarAsociar, setBuscarAsociar] = useState('');
  const reconocedor = useRef<Reconocedor | null>(null);
  const [resultado, setResultado] = useState<ResultadoConteo | null>(null);
  const [revisando, setRevisando] = useState(false);
  const [malos, setMalos] = useState<string[]>([]);
  const [enviando, iniciar] = useTransition();
  // presentaciones a las que se les registró la tara en esta hoja: ya se pueden pesar
  const [conTara, setConTara] = useState<Set<string>>(new Set());
  const tara = (p: ProductoHoja) => p.tiene_tara || conTara.has(p.producto_id);

  // ---------------------------------------------------------------- lista de la hoja
  const delTipo = inicial ? sinKardex : conKardex;
  // en la hoja: lo asignado a la zona, lo que tiene saldo aquí y lo que se agregó a mano o ya se contó
  const lista = useMemo(() => delTipo.filter((p) => p.en_hoja || extras.includes(p.producto_id) || cuenta(capturas[p.producto_id])),
    [delTipo, extras, capturas]);
  const otros = useMemo(() => delTipo.filter((p) => !lista.includes(p)), [delTipo, lista]);
  const tocan = inicial ? 0 : lista.filter((p) => p.toca).length;
  const [soloTocan, setSoloTocan] = useState(tocan > 0);
  const contados = lista.filter((p) => cuenta(capturas[p.producto_id]));

  // ---------------------------------------------------------------- cargar el borrador
  // De la app si esta persona tiene la zona abierta; si no, el conteo que administración devolvió;
  // si no, lo que quedó en este equipo (también el formato anterior, por tipo).
  useEffect(() => {
    let b = leerBorrador(sesion?.borrador);
    if (!b && devuelto) { b = leerBorrador(devuelto.borrador); if (b) setVieneDevuelto(true); }
    if (!b) {
      try {
        b = leerBorrador(JSON.parse(localStorage.getItem(claveLocal) || 'null'));
        if (!b) {
          const viejo = (t: string) => ({ capturas: JSON.parse(localStorage.getItem(`${claveLocal}:${t}`) || '{}'),
                                          recontar: JSON.parse(localStorage.getItem(`${claveLocal}:${t}:recontar`) || '{}'), extras: [] });
          const anterior = { inicial: viejo('inicial'), normal: viejo('normal'), obs: '' };
          if (hayAlgo(anterior)) b = anterior;
        }
      } catch { /* sin almacenamiento */ }
    }
    if (b) setBorr(b);
    setCargado(true);
  }, [claveLocal, sesion, devuelto]);
  useEffect(() => { setVozDisponible(!!crearReconocedor()); }, []);

  // ---------------------------------------------------------------- guardar: en el equipo al instante y en la app al rato
  const bloqueado = sync.estado === 'ocupada' || sync.estado === 'cerrada' || sync.estado === 'pendiente';
  const subir = useCallback(async (b: Borrador, id: string | null) => {
    setSync({ estado: 'guardando' });
    try {
      const r = await guardarBorrador(ubicacion, id, b as unknown as Record<string, unknown>);
      if (r.ok) { if (r.sesion_id) setSesionId(r.sesion_id); setSync({ estado: 'guardado', hora: hora(new Date()) }); }
      else if (r.ocupada) setSync({ estado: 'ocupada', responsable: r.ocupada.responsable, desde: hora(r.ocupada.iniciado_en) });
      else if (r.cerrada) setSync({ estado: 'cerrada', cierre: r.cerrada, por: r.por });
      else if (r.pendiente) setSync({ estado: 'pendiente', codigo: r.pendiente });
      else setSync({ estado: 'local' });
    } catch { setSync({ estado: 'local' }); }
  }, [ubicacion]);
  useEffect(() => {
    if (!cargado) return;
    try { localStorage.setItem(claveLocal, JSON.stringify(borr)); } catch { /* sigue en memoria */ }
    if (!sucio || bloqueado || !hayAlgo(borr)) return;
    const t = setTimeout(() => { void subir(borr, sesionId); }, 1200);
    return () => clearTimeout(t);
  }, [borr, cargado, sucio, bloqueado, sesionId, subir, claveLocal]);

  const cambiarParte = (f: (p: Parte) => Parte) => {
    setSucio(true);
    setBorr((b) => (inicial ? { ...b, inicial: f(b.inicial) } : { ...b, normal: f(b.normal) }));
  };
  const setCapturas = (f: (c: Record<string, Captura>) => Record<string, Captura>) => cambiarParte((p) => ({ ...p, capturas: f(p.capturas) }));
  const poner = (id: string, campo: 'cerradas' | 'suelto' | 'peso', valor: string) =>
    setCapturas((c) => ({ ...c, [id]: { ...(c[id] ?? VACIA), [campo]: valor, nohay: false } }));
  const marcarNoHay = (id: string, si: boolean) =>
    setCapturas((c) => { const n = { ...c }; if (si) n[id] = { ...VACIA, nohay: true }; else delete n[id]; return n; });
  const agregar = (p: ProductoHoja) => {
    cambiarParte((x) => ({ ...x, extras: x.extras.includes(p.producto_id) ? x.extras : [...x.extras, p.producto_id] }));
    setBuscarOtro(''); setFiltro(p.generico); setSoloFaltan(false); setSoloTocan(false);
  };

  const visibles = useMemo(() => {
    const f = sinTildes(filtro.trim());
    return lista.filter((p) => (!soloFaltan || !cuenta(capturas[p.producto_id])) && (!soloTocan || p.toca || p.producto_id in recontar)
      && (!f || sinTildes(`${p.generico} ${p.marca} ${p.presentacion} ${p.codigo}`).includes(f)));
  }, [lista, filtro, soloFaltan, soloTocan, capturas, recontar]);

  function total(p: ProductoHoja, c?: Captura) {
    if (!c) return null;
    if (c.nohay) return 0;
    const cerr = num(c.cerradas), sue = num(c.suelto);
    if (cerr === null && sue === null) return null;
    return (cerr ?? 0) * (porCerradas(p) ? p.contenido_base! : 0) + (sue ?? 0);
  }

  // ---------------------------------------------------------------- cambiar de tipo (CON-4: sin perder lo contado)
  async function cambiarTipo(aInicial: boolean) {
    if (aInicial === inicial) return;
    const n = contados.length;
    if (n > 0 && !(await confirmar(
      `Lleva ${n} producto(s) en el conteo ${inicial ? 'inicial' : 'normal'}. No se pierden: quedan guardados y los encuentra al volver.`,
      { titulo: `¿Pasar al conteo ${aInicial ? 'inicial' : 'normal'}?`, aceptar: 'Cambiar' }))) return;
    setInicial(aInicial); setResultado(null); setRevisando(false); setFiltro('');
  }

  // ---------------------------------------------------------------- revisar y enviar
  function armarLineas(): LineaConteo[] | null {
    const lineas: LineaConteo[] = [];
    const errores: string[] = [];
    for (const p of contados) {
      const c = capturas[p.producto_id]!;
      if (c.nohay) {
        lineas.push({ producto_id: p.producto_id, cantidad: 0, no_hay: true, ...(p.producto_id in recontar ? { recontado: true, primer_conteo: recontar[p.producto_id] } : {}) });
        continue;
      }
      const cerr = num(c.cerradas), sue = num(c.suelto), peso = num(c.peso);
      if ([c.cerradas, c.suelto, c.peso].some((s) => s.trim() !== '' && num(s) === null) || [cerr, sue, peso].some((n) => n !== null && n < 0)) {
        errores.push(p.generico);
        continue;
      }
      const l: LineaConteo = { producto_id: p.producto_id };
      if (p.producto_id in recontar) { l.recontado = true; l.primer_conteo = recontar[p.producto_id]; }
      if (cerr !== null && porCerradas(p)) l.unidades_compra = cerr;
      if (sue !== null) l.cantidad = sue;
      if (peso !== null) l.peso_bruto_g = peso;
      lineas.push(l);
    }
    setMalos(errores);
    return errores.length ? null : lineas;
  }

  function revisar() {
    if (!armarLineas()) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    setResultado(null);
    setRevisando(true);
  }

  function enviarConteo() {
    const lineas = armarLineas();
    if (!lineas) { setRevisando(false); return; }
    iniciar(async () => {
      const r = await registrarConteo(ubicacion, inicial, lineas, borr.obs, envio.clave, envio.confirmados);
      setResultado(r);
      setRevisando(false);
      if (!r.ok && r.recontar?.length) {
        // se cuentan otra vez sin ver el primer número: ese número queda guardado aparte, no se pierde
        cambiarParte((x) => {
          const cap = { ...x.capturas };
          for (const c of r.recontar!) delete cap[c.producto_id];
          return { ...x, capturas: cap, recontar: { ...x.recontar, ...Object.fromEntries(r.recontar!.map((c) => [c.producto_id, Number(c.contada)])) } };
        });
        setSoloFaltan(true);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      if (r.ok) {
        avisar({ texto: r.por_aprobar ? `Conteo enviado a aprobación · ${r.codigo}` : `Conteo guardado · ${r.codigo}`,
                 ver: r.por_aprobar ? undefined : { href: '/existencias', t: 'Ver existencias' } });
        envio.nuevo();
        // el otro tipo de conteo, si tiene algo, sigue en el borrador
        const resto: Borrador = inicial ? { ...borr, inicial: PARTE_VACIA, obs: '' } : { ...borr, normal: PARTE_VACIA, obs: '' };
        setBorr(resto); setSucio(false); setSesionId(null); setVieneDevuelto(false);
        try { if (hayAlgo(resto)) localStorage.setItem(claveLocal, JSON.stringify(resto)); else localStorage.removeItem(claveLocal); } catch { /* nada */ }
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
  }

  async function empezarDeNuevo() {
    if (!(await confirmar('¿Borrar todo lo que ha contado en esta zona? También se quitan los productos marcados para recontar y los que agregó a mano.',
      { aceptar: 'Borrar', peligro: true }))) return;
    const nuevo: Borrador = inicial ? { ...borr, inicial: PARTE_VACIA } : { ...borr, normal: PARTE_VACIA };
    setBorr(nuevo); setResultado(null); setRevisando(false); setSoloFaltan(false); setVieneDevuelto(false);
    if (!hayAlgo(nuevo)) {
      // sin nada contado, la zona se libera para que se pueda recibir y trasladar
      setSucio(false);
      if (sesionId) { await cancelarConteo(ubicacion); setSesionId(null); setSync({ estado: 'nada' }); }
    } else setSucio(true);
  }

  async function tomar() {
    if (!(await confirmar('Va a seguir el conteo que empezó otra persona, con lo que ella lleva contado. Lo que escribió en este equipo se reemplaza.',
      { titulo: '¿Tomar el conteo?', aceptar: 'Tomar el conteo' }))) return;
    const r = await tomarConteo(ubicacion);
    if (!r.ok) { avisar({ texto: r.error ?? 'No se pudo tomar el conteo.', tono: 'error' }); return; }
    try { localStorage.removeItem(claveLocal); } catch { /* nada */ }
    router.refresh();
  }

  // ---------------------------------------------------------------- escanear y dictar
  // Escanear: cada código suma una unidad cerrada del producto (o lo muestra si se cuenta suelto).
  function sumarUna(p: ProductoHoja, texto: string) {
    if (!porCerradas(p)) {
      setFiltro(p.generico); setSoloFaltan(false); setSoloTocan(false);
      setOido({ texto, leido: true, error: `${nombreDe(p)}: se cuenta en ${p.unidad_base}; escriba la cantidad.` });
      return;
    }
    const antes = capturas[p.producto_id];
    const valor = String((num(antes?.cerradas ?? '') ?? 0) + 1);
    setOido({ texto, leido: true, antes, d: { id: p.producto_id, campo: 'cerradas', valor, nombre: nombreDe(p) } });
    if (!lista.includes(p)) cambiarParte((x) => ({ ...x, extras: [...x.extras, p.producto_id] }));
    setCapturas((x) => ({ ...x, [p.producto_id]: { ...(x[p.producto_id] ?? VACIA), cerradas: valor, nohay: false } }));
  }
  async function escaneado(texto: string) {
    const r = await leerCodigo(texto);
    const id = r.tipo === 'producto' ? r.producto.producto_id : r.tipo === 'lote' ? r.lote.producto_id : null;
    if (r.tipo === 'desconocido') { setEscaneando(false); setPorAsociar(r.codigo); setBuscarAsociar(''); return; }
    const p = delTipo.find((x) => x.producto_id === id);
    if (!p) { setOido({ texto, leido: true, error: `${r.tipo === 'producto' ? r.producto.generico : r.tipo === 'lote' ? r.lote.mpi : 'Ese producto'} no se cuenta en esta zona.` }); return; }
    sumarUna(p, texto);
  }
  async function asociar(p: ProductoHoja) {
    if (!porAsociar) return;
    const r = await asociarCodigo(porAsociar, p.producto_id);
    if (!r.ok) { setOido({ texto: porAsociar, leido: true, error: r.error }); setPorAsociar(null); return; }
    const codigo = porAsociar;
    setPorAsociar(null);
    sumarUna(p, codigo);
  }

  function dictar() {
    if (escuchando) { reconocedor.current?.stop(); return; }
    const rec = crearReconocedor();
    if (!rec) return;
    rec.lang = 'es-CO'; rec.continuous = true; rec.interimResults = false;
    rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (!e.results[i].isFinal) continue;
        const texto = e.results[i][0].transcript.trim();
        const d = entenderDictado(texto, lista.map((p) => ({ id: p.producto_id, nombre: nombreDe(p), cerradas: porCerradas(p), tara: tara(p) })));
        if ('error' in d) { setOido({ texto, error: d.error }); continue; }
        setOido({ texto, d, antes: capturas[d.id] });
        setCapturas((x) => ({ ...x, [d.id]: { ...(x[d.id] ?? VACIA), [d.campo]: d.valor, nohay: false } }));
      }
    };
    rec.onerror = (e) => setOido({ texto: '', error: e.error === 'not-allowed' ? 'El navegador no dejó usar el micrófono.' : 'No se pudo escuchar. Intente de nuevo.' });
    rec.onend = () => setEscuchando(false);
    reconocedor.current = rec;
    rec.start();
    setEscuchando(true);
  }
  function deshacerDictado() {
    if (!oido?.d) return;
    const { id } = oido.d;
    const antes = oido.antes;
    setCapturas((x) => { const n = { ...x }; if (antes) n[id] = antes; else delete n[id]; return n; });
    setOido(null);
  }

  // ---------------------------------------------------------------- resultado
  if (resultado?.ok) {
    return (
      <div className="tarjeta">
        {resultado.por_aprobar ? (
          <p className="exito mt-0" role="status">
            <strong>Conteo enviado a aprobación: {resultado.codigo}</strong><br />
            {resultado.productos ?? contados.length} producto(s). Administración lo revisa: las diferencias se aplican al kardex cuando lo apruebe.
            La zona ya quedó libre para recibir y trasladar.
          </p>
        ) : (
          <p className="exito mt-0" role="status">
            <strong>Conteo guardado: {resultado.codigo}</strong><br />
            {inicial ? `${resultado.ajustes ?? 0} producto(s) abrieron su kardex.` : `${resultado.ajustes ?? 0} diferencia(s) quedaron como ajuste.`}
          </p>
        )}
        {resultado.avisos.length > 0 && <div className="aviso"><ul className="m-0">{mensajesHumanos(resultado.avisos).map((m) => <li key={m}>{m}</li>)}</ul></div>}
        <div className="acciones">
          {!resultado.por_aprobar && <Link className="boton" href="/existencias">Ver existencias</Link>}
          <Link className={resultado.por_aprobar ? 'boton' : 'boton secundario'} href="/conteo">Contar otra zona</Link>
        </div>
      </div>
    );
  }

  const noHay = contados.filter((p) => capturas[p.producto_id]?.nohay);
  const agregados = lista.filter((p) => !p.en_hoja);
  const faltan = lista.filter((p) => !cuenta(capturas[p.producto_id]));
  const errores = resultado && !resultado.ok ? mensajesHumanos([...resultado.fatales.filter((m) => !m.startsWith('F10')), ...resultado.bloqueos]) : [];

  return (
    <>
      {sync.estado === 'ocupada' && (
        <div className="aviso" role="alert">
          <strong>Esta zona la está contando {sync.responsable} desde las {sync.desde}.</strong> Lo que escriba aquí no se guarda en la app.
          <div className="acciones mt-1"><button type="button" className="chico" onClick={tomar}>Tomar el conteo</button>
            <Link className="boton secundario chico" href="/conteo">Volver a las zonas</Link></div>
        </div>
      )}
      {sync.estado === 'cerrada' && (
        <div className="aviso" role="alert">
          {sync.cierre === 'LIBERADA'
            ? <><strong>{sync.por ?? 'Administración'} liberó esta zona.</strong> Lo que contó sigue en este equipo: puede seguir contando y se vuelve a abrir.
                <div className="acciones mt-1"><button type="button" className="chico" onClick={() => { setSesionId(null); setSync({ estado: 'nada' }); setSucio(true); }}>Seguir contando</button></div></>
            : <strong>Este conteo ya se envió desde otro equipo.</strong>}
        </div>
      )}
      {sync.estado === 'pendiente' && (
        <p className="aviso" role="alert"><strong>Esta zona tiene un conteo esperando aprobación ({sync.codigo}).</strong> Cuando administración lo apruebe o lo devuelva, se puede volver a contar.</p>
      )}
      {vieneDevuelto && devuelto && (
        <div className="aviso" role="status">
          <strong>Administración devolvió el conteo {devuelto.codigo} para recontar.</strong>
          {devuelto.motivo && <> Motivo: «{devuelto.motivo}».</>} Lo que se había contado está abajo: corrija lo necesario y vuelva a enviar.
        </div>
      )}

      {haceInicial && sinKardex.length > 0 && (
        <div className="segmentos mb-1" role="radiogroup" aria-label="Tipo de conteo">
          <label><input type="radio" checked={inicial} onChange={() => cambiarTipo(true)} /><span>Conteo inicial ({sinKardex.filter((p) => p.en_hoja).length})</span></label>
          <label><input type="radio" checked={!inicial} onChange={() => cambiarTipo(false)} /><span>Conteo normal ({conKardex.filter((p) => p.en_hoja).length})</span></label>
        </div>
      )}
      {inicial ? (
        <p className="aviso">Conteo inicial: lo que cuente abre el kardex de cada producto y se valoriza con su costo de referencia. Cuente con cuidado: es el punto de partida.</p>
      ) : !conKardex.length ? (
        <p className="aviso">
          Esta zona todavía no tiene conteo inicial: ningún producto tiene kardex.
          {haceInicial ? ' Elija «Conteo inicial» arriba.' : ' Lo hace el jefe del área o administración; después ya se puede contar aquí.'}
        </p>
      ) : sinKardex.some((p) => p.en_hoja) && (
        <p className="suave texto-nota">{sinKardex.filter((p) => p.en_hoja).length} producto(s) de esta zona aún no tienen kardex: entran en el conteo inicial.</p>
      )}
      {sinAsignados && (
        <p className="suave texto-nota">
          Esta zona no tiene productos asignados: la lista trae solo lo que tiene saldo aquí. Si falta algo, agréguelo abajo.
          {esAdmin ? <> Asígnelos en <Link href={`/admin/zonas/${ubicacion}`}>Zonas</Link>.</> : ' Administración los asigna en Zonas.'}
        </p>
      )}

      {Object.keys(recontar).length > 0 && (
        <p className="aviso" role="status">
          <strong>Recuente {Object.keys(recontar).length} producto(s)</strong> (marcados en rojo): lo contado se aparta mucho de lo esperado.
          Su primer conteo de esos productos quedó guardado aparte, no se perdió. Cuéntelos otra vez sin mirarlo, escríbalos y envíe:
          lo que salga en el segundo conteo es lo que queda.
        </p>
      )}
      {malos.length > 0 && <p className="error" role="alert">Revise los números de: {malos.join(', ')}.</p>}

      {(lista.length > 0 || otros.length > 0) && (
        <>
          <div className="hoja-cab">
            <div className="fila" style={{ gridTemplateColumns: '1fr auto', alignItems: 'center' }}>
              <input aria-label="Buscar en la hoja" placeholder="Buscar en esta zona…" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
              <label className="m-0" style={{ fontWeight: 400, display: 'flex', gap: '.4rem', alignItems: 'center', whiteSpace: 'nowrap' }}>
                <input type="checkbox" checked={soloFaltan} onChange={(e) => setSoloFaltan(e.target.checked)} />
                Solo sin contar
              </label>
            </div>
            <div style={{ display: 'flex', gap: '.6rem', alignItems: 'center', flexWrap: 'wrap', marginTop: '.4rem' }}>
              <button type="button" className="secundario chico" onClick={() => { setOido(null); setEscaneando(true); }}><Icono nombre="escanear" /> Escanear</button>
              {tocan > 0 && (
                <label className="m-0" style={{ fontWeight: 400, display: 'flex', gap: '.4rem', alignItems: 'center' }}>
                  <input type="checkbox" checked={soloTocan} onChange={(e) => setSoloTocan(e.target.checked)} />
                  Solo los que toca contar hoy ({tocan})
                </label>
              )}
            </div>
            {escuchando && !oido && <div className="suave texto-nota mt-1">Diga el producto y la cantidad: «ginebra tres botellas», «limón 1500», «ron pesa 820».</div>}
            {oido && (
              <div className={oido.error ? 'aviso' : 'exito'} style={{ margin: '.4rem 0 0', padding: '.4rem .6rem', fontSize: '.88rem' }} role="status">
                {oido.error ? oido.error : <>✔ {oido.d!.nombre} → {oido.d!.valor} {oido.d!.campo === 'cerradas' ? 'cerradas' : oido.d!.campo === 'peso' ? 'g (peso)' : ''}</>}
                {oido.texto && <span className="suave"> · {oido.leido ? 'leí' : 'oí'} «{oido.texto}»</span>}
                {oido.d && <button type="button" className="secundario mini" onClick={deshacerDictado} style={{ marginLeft: '.5rem' }}>Deshacer</button>}
              </div>
            )}
            {escaneando && <Escaner continuo titulo="Escanear: cada botella suma una" onCerrar={() => setEscaneando(false)} onCodigo={escaneado} />}
            {porAsociar && (
              <div className="tarjeta" style={{ marginTop: '.5rem', padding: '.7rem' }}>
                <strong>Código nuevo <span className="cod">{porAsociar}</span>: ¿qué producto es?</strong>
                <div className="suave texto-mini">Elíjalo una vez y la app lo reconoce en adelante.</div>
                <input className="mt-1" autoFocus value={buscarAsociar} onChange={(e) => setBuscarAsociar(e.target.value)} placeholder="Buscar en esta zona…" />
                <div style={{ display: 'grid', gap: '.3rem', marginTop: '.4rem', maxHeight: 220, overflowY: 'auto' }}>
                  {delTipo.filter((p) => !buscarAsociar.trim() || sinTildes(nombreDe(p)).includes(sinTildes(buscarAsociar.trim()))).slice(0, 8).map((p) => (
                    <button key={p.producto_id} type="button" className="secundario chico" style={{ justifyContent: 'flex-start', textAlign: 'left' }} onClick={() => asociar(p)}>
                      {nombreDe(p)}
                    </button>
                  ))}
                </div>
                <button type="button" className="discreto mini mt-1" onClick={() => setPorAsociar(null)}>Cancelar</button>
              </div>
            )}
          </div>

          <ul className="lista">
            {visibles.map((p) => {
              const c = capturas[p.producto_id];
              const t = total(p, c);
              const rec = p.producto_id in recontar;
              return (
                <li key={p.producto_id} style={rec ? { borderColor: 'var(--error)', borderWidth: 2 } : cuenta(c) ? { borderColor: 'var(--ok)' } : undefined}>
                  <div className="linea arriba">
                    <div>
                      <strong>{p.generico}</strong>{p.marca && ` · ${p.marca}`}
                      <div className="suave texto-nota">
                        {p.presentacion}{p.estado === 'PROVISIONAL' && ' · provisional'}
                        {!inicial && p.clase_abc && <> · clase {p.clase_abc}</>}
                        {!inicial && (p.ultimo_conteo ? <> · contado el {fmtFecha(p.ultimo_conteo)}</> : p.tiene_kardex && <> · sin contar aquí</>)}
                      </div>
                      {rec && <div style={{ color: 'var(--error)', fontSize: '.85rem', fontWeight: 600 }}>Recuéntelo · el primer conteo quedó guardado</div>}
                      {!p.en_hoja && <span className="etiqueta texto-mini">agregado a mano</span>}
                      {!inicial && p.toca && !rec && <span className="etiqueta provisional texto-mini">toca hoy</span>}
                    </div>
                    <button type="button" className={c?.nohay ? 'chico' : 'secundario chico'} aria-pressed={!!c?.nohay}
                            onClick={() => marcarNoHay(p.producto_id, !c?.nohay)}
                            title={c?.nohay ? 'Quitar la marca «No hay»' : 'No hay ninguno: se registra en 0'}>
                      {c?.nohay ? '✓ No hay' : 'No hay'}
                    </button>
                  </div>
                  {c?.nohay ? (
                    <div className="suave texto-nota mt-1">
                      Marcado: no hay ninguno (queda en 0).{' '}
                      <button type="button" className="discreto mini" onClick={() => marcarNoHay(p.producto_id, false)}>Deshacer</button>
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${1 + (porCerradas(p) ? 1 : 0) + (tara(p) ? 1 : 0)}, minmax(0, 1fr))`, gap: '.5rem', marginTop: '.5rem' }}>
                      {porCerradas(p) && (
                        <label className="campo">
                          Cerradas ({p.unidad_compra.toLowerCase()} de {fmtCantidad(p.contenido_base!)} {p.unidad_base})
                          {noVerificado.has(p.producto_id) && <span className="etiqueta provisional" style={{ fontSize: '.72rem', marginLeft: '.3rem' }} title="Nadie ha confirmado cuánto trae cada unidad">contenido sin verificar</span>}
                          <input inputMode="decimal" value={c?.cerradas ?? ''} onChange={(e) => poner(p.producto_id, 'cerradas', e.target.value)} />
                        </label>
                      )}
                      <label className="campo">
                        {porCerradas(p) ? `Abierto / suelto (${p.unidad_base})` : `Cantidad (${p.unidad_base})`}
                        <input inputMode="decimal" value={c?.suelto ?? ''} onChange={(e) => poner(p.producto_id, 'suelto', e.target.value)} />
                      </label>
                      {tara(p) && (
                        <label className="campo">
                          Botella abierta: peso (g)
                          <input inputMode="decimal" value={c?.peso ?? ''} onChange={(e) => poner(p.producto_id, 'peso', e.target.value)} />
                        </label>
                      )}
                    </div>
                  )}
                  {!c?.nohay && !tara(p) && p.unidad_base === 'ml' && porCerradas(p) && (
                    <RegistrarTara productoId={p.producto_id} nombre={nombreDe(p)} contenido={p.contenido_base} unidad={p.unidad_base}
                                   onLista={() => setConTara((s) => new Set(s).add(p.producto_id))} />
                  )}
                  {t !== null && !c?.nohay && (
                    <div className="suave" style={{ fontSize: '.82rem', marginTop: '.3rem' }}>
                      = {fmtCantidad(t)} {p.unidad_base}{num(c?.peso ?? '') !== null && ' + la botella pesada'}
                    </div>
                  )}
                </li>
              );
            })}
            {!visibles.length && <li className="suave">{lista.length ? 'Nada coincide con el filtro.' : 'La lista de esta zona está vacía: agregue abajo lo que va a contar.'}</li>}
          </ul>

          {/* lo del área que no está en la lista de la zona (CON-9): se agrega a mano, solo para este conteo */}
          {otros.length > 0 && (
            <details className="tarjeta mt-1" open={!lista.length}>
              <summary><strong>¿Falta un producto en la lista?</strong> <span className="suave texto-nota">({otros.length} más del área)</span></summary>
              <input className="mt-1" value={buscarOtro} onChange={(e) => setBuscarOtro(e.target.value)} placeholder="Buscar por nombre o código…" aria-label="Buscar un producto para agregar" />
              {buscarOtro.trim().length >= 2 && (
                <div style={{ display: 'grid', gap: '.3rem', marginTop: '.4rem', maxHeight: 260, overflowY: 'auto' }}>
                  {otros.filter((p) => sinTildes(`${nombreDe(p)} ${p.codigo}`).includes(sinTildes(buscarOtro.trim()))).slice(0, 10).map((p) => (
                    <button key={p.producto_id} type="button" className="secundario chico" style={{ justifyContent: 'flex-start', textAlign: 'left' }} onClick={() => agregar(p)}>
                      + {nombreDe(p)}
                    </button>
                  ))}
                </div>
              )}
              <div className="suave texto-mini mt-1">Se agrega solo a este conteo. Para que salga siempre en esta zona, administración la asigna en Zonas.</div>
            </details>
          )}

          {errores.length > 0 && (
            <div className="error" role="alert">
              <strong>No se guardó:</strong>
              <ul>{errores.map((m) => <li key={m}>{m}</li>)}</ul>
            </div>
          )}
          {resultado && !resultado.ok && !!resultado.revisar?.length && (
            <Revisiones resultado={resultado} confirmados={envio.confirmados} setConfirmados={envio.setConfirmados} />
          )}

          {/* resumen antes de enviar (CON-7): lo que va, lo que queda en 0 y lo que no cambia */}
          {revisando && (
            <div className="tarjeta" role="dialog" aria-label="Revisar el conteo antes de enviarlo" style={{ borderColor: 'var(--acento, var(--ok))', borderWidth: 2 }}>
              <h2 className="mt-0">Revise antes de enviar</h2>
              <ul>
                <li><strong>{contados.length}</strong> de {lista.length} producto(s) contados.</li>
                {noHay.length > 0 && <li><strong>{noHay.length}</strong> marcados «No hay» (quedan en 0): {noHay.slice(0, 8).map((p) => p.generico).join(', ')}{noHay.length > 8 && '…'}</li>}
                {agregados.length > 0 && <li><strong>{agregados.length}</strong> agregados a mano: {agregados.slice(0, 8).map((p) => p.generico).join(', ')}{agregados.length > 8 && '…'}</li>}
                {Object.keys(recontar).length > 0 && <li><strong>{Object.keys(recontar).length}</strong> recontados.</li>}
                {faltan.length > 0 && <li><strong>{faltan.length}</strong> sin contar: no cambian.{' '}
                  <button type="button" className="discreto mini" onClick={() => { setRevisando(false); setSoloFaltan(true); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Ver cuáles</button></li>}
              </ul>
              <label htmlFor="obs">Observaciones <span className="ayuda">opcional</span></label>
              <textarea id="obs" rows={2} value={borr.obs} onChange={(e) => { const v = e.target.value; setSucio(true); setBorr((b) => ({ ...b, obs: v })); }} />
              <p className="suave texto-nota">
                {esAdmin
                  ? 'Usted es administración: el conteo se aplica de una vez y las diferencias quedan como ajuste.'
                  : 'El conteo queda esperando la aprobación de administración. El kardex no cambia hasta que lo apruebe.'}
                {!inicial && ' Si un producto se aparta mucho de lo esperado, la app le pedirá recontarlo sin mostrarle su primer número (queda guardado aparte).'}
              </p>
              <div className="acciones">
                <button aria-busy={enviando} type="button" onClick={enviarConteo} disabled={enviando}>
                  {enviando ? 'Enviando…' : esAdmin ? 'Guardar y aplicar' : 'Enviar a aprobación'}
                </button>
                <button type="button" className="secundario" onClick={() => setRevisando(false)} disabled={enviando}>Seguir contando</button>
              </div>
            </div>
          )}

          {lista.length > 0 && (
            <div className="acciones barra-guardar">
              {/* avance del recorrido y atajo a lo que falta (CON-03) */}
              <div className="avance-rec" role="status">
                <span className="avance-rec-txt"><b>{contados.length}</b> de {lista.length} contados</span>
                <span className="avance-rec-barra" aria-hidden><span style={{ width: `${Math.round((contados.length / lista.length) * 100)}%` }} /></span>
                {contados.length < lista.length && (
                  <button type="button" className="discreto chico" aria-pressed={soloFaltan} onClick={() => { setSoloFaltan((x) => !x); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
                    {soloFaltan ? 'Ver todos' : `Ver los ${lista.length - contados.length} que faltan`}
                  </button>
                )}
              </div>
              {vozDisponible && (
                // micrófono grande, al pulgar (CON-04)
                <button type="button" className={`boton-voz${escuchando ? ' escuchando' : ''}`} onClick={dictar} aria-pressed={escuchando}
                        aria-label={escuchando ? 'Dejar de escuchar' : 'Contar por voz'}>
                  <Icono nombre="microfono" />{escuchando ? 'Escuchando…' : 'Voz'}
                </button>
              )}
              <button type="button" onClick={revisar} disabled={enviando || !contados.length || bloqueado}>
                {`Revisar y enviar (${contados.length})`}
              </button>
              {(contados.length > 0 || extras.length > 0 || Object.keys(recontar).length > 0) && (
                <button type="button" className="secundario" disabled={enviando} onClick={empezarDeNuevo}>Empezar de nuevo</button>
              )}
            </div>
          )}
          <p className="suave texto-mini">
            {sync.estado === 'guardado' ? `Guardado en la app a las ${sync.hora}: puede seguir desde otro equipo. `
              : sync.estado === 'guardando' ? 'Guardando… '
              : sync.estado === 'local' ? 'Sin conexión con la app: lo contado está guardado solo en este equipo. '
              : 'Lo que va contando se guarda en este equipo y en la app hasta que lo envíe. '}
            Mientras cuenta, la zona queda bloqueada: nadie puede recibir, trasladar ni reportar pérdidas en ella.
          </p>
        </>
      )}
    </>
  );
}
