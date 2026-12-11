'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import {
  FaBagShopping,
  FaCheck,
  FaChevronDown,
  FaChevronLeft,
  FaChevronRight,
  FaMagnifyingGlass,
  FaSliders,
  FaXmark,
} from 'react-icons/fa6';
import { PiCarProfileFill, PiMagnifyingGlassBold } from 'react-icons/pi';
import Spinner from '@/app/components/principal/spinner';
import ProductCard, { displayGrupo, normalizeGrupo } from '@/app/components/principal/products/product-card';
import ProductDetailsModal from '@/app/components/principal/products/product-details-modal';
import VehicleGarage from '@/app/components/principal/vehicle-garage';
import PopPortal from '@/app/lib/pop-portal';
import { carritoUi } from '@/app/lib/carrito-ui';
import { conOferta, useOfertas } from '@/app/lib/ofertas-tienda';
import { parseProductRoutes } from '@/app/lib/product-images';
import { useCart } from '@/app/lib/shopping-context';
import { escucharVehiculo, useVehiculo } from '@/app/lib/use-vehiculo';
import { etiquetaCorta, etiquetaVehiculo, vehiculoAParametro, vehiculoDeParametro } from '@/app/lib/vehiculos';
import { useTranslation } from '@/app/lib/text/text-provider';

/**
 * Productos, con el catalogo de ztellarcar (components/shop/catalog.tsx): barra
 * de busqueda fija con el orden y el carrito, filtros activos como fichas,
 * panel con Mi vehiculo, casillas de Departamento y Tipo de pieza (con cuantos
 * hay) e interruptores, y paginas de POR_PAGINA. En el celular los filtros
 * salen en una hoja desde abajo.
 *
 * Con la lista de DAPESA son mas de 140 mil productos: cada cambio de filtro
 * pide una pagina a /api/catalogo (lib/catalogo-web-db.js), que tambien cuenta
 * las casillas. Los filtros viven en la URL (q, cat, sub, oferta, foto, orden,
 * pagina, vehiculo) para compartir el enlace; ?grupo= de los enlaces viejos
 * del inicio sigue sirviendo.
 */

const POR_PAGINA = 24;
const ORDENES = ['relevancia', 'precio-asc', 'precio-desc', 'nombre'];
const TIPOS_A_LA_VISTA = 10;

// Primero las de ztellarcar (las del catalogo de Optimo), en su orden; despues
// los grupos propios de refautomex.
const ORDEN_DEPARTAMENTOS = [
  'suspensión', 'dirección', 'mazas y baleros', 'frenos', 'clutch', 'motor', 'filtros', 'enfriamiento',
  'iluminación', 'carrocería', 'eléctrico', 'transmisión', 'accesorios', 'industrial',
];

const lista = (valor) => String(valor ?? '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 30);

const FILTROS_VACIOS = { q: '', deps: [], tipos: [], oferta: false, foto: false, orden: 'relevancia', pagina: 1 };

const leerUrl = () => {
  const p = new URLSearchParams(window.location.search);
  const deps = lista(p.get('cat')).map(normalizeGrupo);
  // Enlaces viejos del inicio: ?grupo=Motor.
  if (p.get('grupo')) deps.push(normalizeGrupo(p.get('grupo')));
  const orden = p.get('orden');
  return {
    filtros: {
      q: (p.get('q') ?? '').slice(0, 120),
      deps: [...new Set(deps)],
      tipos: lista(p.get('sub')),
      oferta: p.get('oferta') === '1',
      foto: p.get('foto') === '1',
      orden: ORDENES.includes(orden) ? orden : 'relevancia',
      pagina: Math.max(1, Math.floor(Number(p.get('pagina')) || 1)),
    },
    vehiculo: vehiculoDeParametro(p.get('vehiculo')),
  };
};

const escribirUrl = (f, vehiculo) => {
  const p = new URLSearchParams();
  const lang = new URLSearchParams(window.location.search).get('lang');
  if (lang) p.set('lang', lang);
  if (f.q) p.set('q', f.q);
  if (f.deps.length) p.set('cat', f.deps.join(','));
  if (f.tipos.length) p.set('sub', f.tipos.join(','));
  if (f.oferta) p.set('oferta', '1');
  if (f.foto) p.set('foto', '1');
  if (f.orden !== 'relevancia') p.set('orden', f.orden);
  if (f.pagina > 1) p.set('pagina', String(f.pagina));
  if (vehiculo) p.set('vehiculo', vehiculoAParametro(vehiculo));
  const texto = p.toString();
  window.history.replaceState(null, '', `${window.location.pathname}${texto ? `?${texto}` : ''}`);
};

// Las paginas ya vistas y la siguiente, que se pide antes de que la toquen:
// un minuto en memoria, asi pasar de pagina (o volver) no espera al servidor.
// Las consultas van con los parametros ordenados para que la misma pagina
// tenga siempre la misma llave.
const VIDA_PAGINA_MS = 60_000;
const MAX_PAGINAS_GUARDADAS = 40;
const paginasGuardadas = new Map();

const conPagina = (consulta, n) => {
  const p = new URLSearchParams(consulta);
  if (n > 1) p.set('pagina', String(n));
  else p.delete('pagina');
  p.sort();
  return p.toString();
};

/** Lo de `consulta` si ya llego, para pintarlo sin esperar; si no, null. */
const paginaLista = (consulta) => {
  const hit = paginasGuardadas.get(consulta);
  return hit && Date.now() - hit.en < VIDA_PAGINA_MS ? hit.datos : null;
};

/** La pagina de `consulta` (/api/catalogo): una sola peticion aunque se pida varias veces. */
const pedirPagina = (consulta) => {
  const hit = paginasGuardadas.get(consulta);
  if (hit && Date.now() - hit.en < VIDA_PAGINA_MS) return hit.promesa;
  paginasGuardadas.delete(consulta);
  if (paginasGuardadas.size >= MAX_PAGINAS_GUARDADAS) paginasGuardadas.delete(paginasGuardadas.keys().next().value);
  const entrada = { en: Date.now(), datos: null, promesa: null };
  entrada.promesa = fetch(`/api/catalogo?${consulta}`, { headers: { Accept: 'application/json' } })
    .then(async (response) => {
      if (!response.ok) throw new Error(`Error ${response.status}: ${response.statusText}`);
      const datos = await response.json();
      entrada.datos = {
        ...datos,
        consulta,
        // `rutas` llega como array desde Postgres (json_agg) y como string
        // JSON desde el MySQL original: parseProductRoutes acepta las dos.
        productos: (datos.productos ?? []).map((p) => ({ ...p, precio: Number(p.precio), rutasParsed: parseProductRoutes(p.rutas) })),
      };
      return entrada.datos;
    });
  // Un error no se queda guardado: Reintentar vuelve a pedirla.
  entrada.promesa.catch(() => {
    if (paginasGuardadas.get(consulta) === entrada) paginasGuardadas.delete(consulta);
  });
  paginasGuardadas.set(consulta, entrada);
  return entrada.promesa;
};

export default function CardProducts() {
  const { t, i18n } = useTranslation();
  const lang = i18n?.language || 'es';
  const [respuesta, setRespuesta] = useState(null);
  const [error, setError] = useState(null);
  const [refreshIndex, setRefreshIndex] = useState(0);
  const [detalle, setDetalle] = useState(null);
  const [filtros, setFiltros] = useState(FILTROS_VACIOS);
  const [vehiculo, setVehiculo] = useState(null);
  const [listo, setListo] = useState(false);
  const [hojaAbierta, setHojaAbierta] = useState(false);
  const [garajeAbierto, setGarajeAbierto] = useState(false);
  const vehiculoGuardado = useVehiculo();
  const { totalUnits } = useCart();
  // Una marca justo antes de la barra: cuando sale por arriba, la barra ya esta pegada.
  const marca = useRef(null);
  const [pegada, setPegada] = useState(false);
  // La busqueda va al servidor: se espera a que deje de escribir.
  const [busqueda, setBusqueda] = useState('');
  useEffect(() => {
    const espera = setTimeout(() => setBusqueda(filtros.q.trim()), 300);
    return () => clearTimeout(espera);
  }, [filtros.q]);

  // Lo que esta en una promocion vigente se pinta y se agrega con su precio
  // de oferta (el mismo que cobra create-checkout-session).
  const { porParte, desfase } = useOfertas();

  // Los filtros salen de la URL al abrir y se escriben en ella al cambiar.
  useEffect(() => {
    const leido = leerUrl();
    setFiltros(leido.filtros);
    setBusqueda(leido.filtros.q.trim());
    setVehiculo(leido.vehiculo);
    setListo(true);
  }, []);
  useEffect(() => {
    if (listo) escribirUrl(filtros, vehiculo);
  }, [filtros, vehiculo, listo]);

  // Una pagina del catalogo con sus casillas (/api/catalogo). Si ya esta en
  // memoria se pinta de inmediato; si no, al cambiar de pagina salen
  // esqueletos y al cambiar un filtro se queda la anterior, atenuada.
  const consulta = useMemo(() => {
    const p = new URLSearchParams();
    if (busqueda) p.set('q', busqueda);
    if (filtros.deps.length) p.set('cat', filtros.deps.join(','));
    if (filtros.tipos.length) p.set('sub', filtros.tipos.join(','));
    if (filtros.oferta) p.set('oferta', '1');
    if (filtros.foto) p.set('foto', '1');
    if (filtros.orden !== 'relevancia') p.set('orden', filtros.orden);
    if (filtros.pagina > 1) p.set('pagina', String(filtros.pagina));
    if (vehiculo) p.set('vehiculo', vehiculoAParametro(vehiculo));
    p.sort();
    return p.toString();
  }, [busqueda, filtros.deps, filtros.tipos, filtros.oferta, filtros.foto, filtros.orden, filtros.pagina, vehiculo]);

  useEffect(() => {
    if (!listo) return undefined;
    let vigente = true;
    setError(null);
    pedirPagina(consulta)
      .then((datos) => {
        if (!vigente) return;
        setRespuesta(datos);
        // La siguiente se pide ya: "siguiente" no espera al servidor.
        if (datos.pagina < datos.paginas) pedirPagina(conPagina(consulta, datos.pagina + 1));
      })
      .catch((err) => {
        if (!vigente) return;
        console.error('Error fetching products:', err);
        setError(err);
      });
    return () => { vigente = false; };
  }, [consulta, listo, refreshIndex]);

  // Lo que se pinta: la pagina pedida si ya llego; si no, la anterior.
  const lista = listo ? paginaLista(consulta) : null;
  const mostrada = lista ?? respuesta;
  const cargando = !lista && !error;
  // Otra pagina que aun no llega: esqueletos, no los productos de la anterior.
  const esperandoPagina = cargando && mostrada !== null && mostrada.pagina !== filtros.pagina;

  useEffect(() => {
    const nodo = marca.current;
    if (!nodo) return undefined;
    // La barra se pega a 96px (top-24): la marca ya paso por arriba de esa linea.
    const observador = new IntersectionObserver(
      ([entrada]) => setPegada(!entrada.isIntersecting && entrada.boundingClientRect.top < 97),
      { rootMargin: '-97px 0px 0px 0px' }
    );
    observador.observe(nodo);
    return () => observador.disconnect();
  }, [mostrada === null]);

  // El boton "Vehiculo" del menu cambia el auto con la pagina ya abierta.
  useEffect(() => escucharVehiculo((nuevo) => {
    setVehiculo(nuevo);
    setFiltros((f) => ({ ...f, pagina: 1 }));
  }), []);

  const cambiar = (parche) => setFiltros((f) => ({ ...f, pagina: 1, ...parche }));
  const alternar = (valores, valor) => (valores.includes(valor) ? valores.filter((v) => v !== valor) : [...valores, valor]);
  const cambiarVehiculo = (nuevo) => {
    setVehiculo(nuevo);
    setFiltros((f) => ({ ...f, pagina: 1 }));
  };

  // Las casillas cuentan en el servidor: departamentos con busqueda, auto e
  // interruptores; tipos, ademas, con los departamentos elegidos.
  const departamentos = useMemo(() => {
    const cuenta = new Map((mostrada?.departamentos ?? []).map((d) => [d.valor, {
      valor: d.valor,
      etiqueta: d.valor === 'otros' ? t('catalog.others') : displayGrupo(d.grupo ?? d.valor),
      cuantos: d.n,
    }]));
    filtros.deps.forEach((d) => { if (!cuenta.has(d)) cuenta.set(d, { valor: d, etiqueta: displayGrupo(d), cuantos: 0 }); });
    const lugar = (v) => (ORDEN_DEPARTAMENTOS.indexOf(v) === -1 ? 99 : ORDEN_DEPARTAMENTOS.indexOf(v));
    return [...cuenta.values()].sort((a, b) => lugar(a.valor) - lugar(b.valor) || b.cuantos - a.cuantos);
  }, [mostrada, filtros.deps, t]);

  const tipos = useMemo(() => {
    const cuenta = new Map((mostrada?.tipos ?? []).map((tp) => [tp.valor, { valor: tp.valor, etiqueta: tp.valor, cuantos: tp.n }]));
    filtros.tipos.forEach((s) => { if (!cuenta.has(s)) cuenta.set(s, { valor: s, etiqueta: s, cuantos: 0 }); });
    return [...cuenta.values()].sort((a, b) => b.cuantos - a.cuantos || a.etiqueta.localeCompare(b.etiqueta, 'es'));
  }, [mostrada, filtros.tipos]);

  const total = mostrada?.total ?? 0;
  const paginas = mostrada?.paginas ?? 1;
  const pagina = Math.min(filtros.pagina, paginas);
  const visibles = useMemo(() => (mostrada?.productos ?? []).map((product) => conOferta(product, porParte)), [mostrada, porParte]);

  const irAPagina = (n) => {
    setFiltros((f) => ({ ...f, pagina: n }));
    // A la marca, no a la barra: pegada (sticky) la barra ya "se ve" y
    // scrollIntoView no movia nada; la pagina nueva quedaba arriba, fuera de vista.
    marca.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const etiquetaDep = (valor) => departamentos.find((d) => d.valor === valor)?.etiqueta ?? displayGrupo(valor);
  const fichas = [
    ...(vehiculo ? [{ clave: 'veh', texto: t('catalog.forVehicle', { vehicle: etiquetaVehiculo(vehiculo) }), quitar: () => cambiarVehiculo(null) }] : []),
    ...filtros.deps.map((d) => ({ clave: `d-${d}`, texto: etiquetaDep(d), quitar: () => cambiar({ deps: filtros.deps.filter((x) => x !== d), tipos: [] }) })),
    ...filtros.tipos.map((s) => ({ clave: `s-${s}`, texto: s, quitar: () => cambiar({ tipos: filtros.tipos.filter((x) => x !== s) }) })),
    ...(filtros.oferta ? [{ clave: 'oferta', texto: t('catalog.chipSale'), quitar: () => cambiar({ oferta: false }) }] : []),
    ...(filtros.foto ? [{ clave: 'foto', texto: t('catalog.chipPhoto'), quitar: () => cambiar({ foto: false }) }] : []),
    ...(filtros.q ? [{ clave: 'q', texto: `“${filtros.q}”`, quitar: () => cambiar({ q: '' }) }] : []),
  ];
  const limpiarTodo = () => {
    setFiltros(FILTROS_VACIOS);
    setVehiculo(null);
  };
  const conteo = t(total === 1 ? 'catalog.resultsOne' : 'catalog.resultsMany', { count: total.toLocaleString('es-MX') });

  const reintentar = () => setRefreshIndex((prev) => prev + 1);
  if (!mostrada) return error ? <AvisoError error={error} onReintentar={reintentar} /> : <Spinner />;

  const panel = (
    <PanelFiltros
      filtros={filtros}
      vehiculo={vehiculo}
      vehiculoGuardado={vehiculoGuardado}
      departamentos={departamentos}
      tipos={tipos}
      mostrarTipos={(filtros.deps.length > 0 || filtros.tipos.length > 0 || Boolean(filtros.q) || Boolean(vehiculo)) && tipos.length > 1}
      lang={lang}
      onDepartamento={(v) => cambiar({ deps: alternar(filtros.deps, v), tipos: [] })}
      onTipo={(v) => cambiar({ tipos: alternar(filtros.tipos, v) })}
      onOferta={(v) => cambiar({ oferta: v })}
      onFoto={(v) => cambiar({ foto: v })}
      onOrden={(v) => cambiar({ orden: v })}
      onVehiculo={cambiarVehiculo}
      onAgregarVehiculo={() => setGarajeAbierto(true)}
    />
  );

  return (
    <section className="relative isolate bg-[rgb(var(--color-card))] pb-24 pt-32">
      <div className="mx-auto max-w-7xl px-5 text-center sm:px-8">
        <h2 className="gradient-text-title py-1 text-4xl font-bold tracking-tight sm:text-5xl">{t('products.title')}</h2>
        <p className="mx-auto mt-3 max-w-2xl text-lg text-[rgb(var(--color-text))]/70">{t('products.subtitle')}</p>
      </div>

      {/* La barra: busqueda, filtros (celular), cuantos, orden y carrito. Se queda bajo el menu al bajar.
          z-30: arriba de la etiqueta del grupo y los tres puntos de las tarjetas (z-10). Fondo
          opaco como ztellarcar y, ya pegada, una franja del mismo color cubre el hueco alrededor
          del menu flotante: los productos no se asoman al desplazarse. */}
      {/* scroll-mt: 96px (top-24) menos la marca y el mt-10 de la barra; al pasar de pagina la barra queda justo donde se pega. */}
      <div ref={marca} aria-hidden="true" className="h-px scroll-mt-[55px]" />
      <div className={`sticky top-24 z-30 mb-8 mt-10 w-full border-y border-[rgb(var(--color-text))]/10 bg-[rgb(var(--color-bg))] transition-shadow ${pegada ? 'shadow-md shadow-black/5' : ''}`}>
        {pegada && <div aria-hidden="true" className="absolute inset-x-0 bottom-full h-[100vh] bg-[rgb(var(--color-card))]" />}
        <div className="mx-auto w-full max-w-7xl px-4 py-2.5 sm:px-8 sm:py-3">
          <div className="flex items-center gap-2">
            <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-full border border-[rgb(var(--color-text))]/15 bg-[rgb(var(--color-bg))]/80 px-4 transition-colors focus-within:border-[rgb(var(--color-text))] sm:h-12 sm:max-w-md">
              <FaMagnifyingGlass className="size-4 shrink-0 text-[rgb(var(--color-text))]/50" aria-hidden="true" />
              <span className="sr-only">{t('catalog.searchLabel')}</span>
              <input
                value={filtros.q}
                onChange={(e) => cambiar({ q: e.target.value.slice(0, 120) })}
                placeholder={t('catalog.searchPlaceholder')}
                enterKeyHint="search"
                autoComplete="off"
                spellCheck={false}
                onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                className="min-w-0 flex-1 bg-transparent text-sm text-[rgb(var(--color-text))] outline-none placeholder:text-[rgb(var(--color-text))]/50"
              />
              {filtros.q && (
                <button type="button" onClick={() => cambiar({ q: '' })} aria-label={t('catalog.clearSearch')} className="text-[rgb(var(--color-text))]/40 hover:text-[rgb(var(--color-text))]">
                  <FaXmark className="size-4" />
                </button>
              )}
            </label>
            <button
              type="button"
              onClick={() => setHojaAbierta(true)}
              aria-label={t('catalog.filtersAria')}
              className="relative grid size-11 shrink-0 place-items-center rounded-full border border-[rgb(var(--color-text))]/15 bg-[rgb(var(--color-bg))]/80 text-[rgb(var(--color-text))] sm:flex sm:h-12 sm:w-auto sm:gap-2 sm:px-4 sm:text-sm lg:hidden"
            >
              <FaSliders className="size-4" />
              <span className="hidden sm:inline">{t('catalog.filters')}</span>
              {fichas.length > 0 && (
                <span className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-[rgb(var(--color-text))] text-[11px] text-[rgb(var(--color-bg))] sm:static">
                  {fichas.length}
                </span>
              )}
            </button>
            <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-4">
              <p className="hidden text-sm text-[rgb(var(--color-text))]/60 md:block" aria-live="polite">{conteo}</p>
              <label className="relative hidden sm:block">
                <span className="sr-only">{t('catalog.sortLabel')}</span>
                <select
                  value={filtros.orden}
                  onChange={(e) => cambiar({ orden: e.target.value })}
                  className="h-12 cursor-pointer appearance-none rounded-full border border-[rgb(var(--color-text))]/15 bg-[rgb(var(--color-bg))]/80 pl-4 pr-10 text-sm text-[rgb(var(--color-text))] outline-none hover:border-[rgb(var(--color-text))]/40 [&>option]:text-black"
                >
                  {ORDENES.map((o) => <option key={o} value={o}>{t(`catalog.sort.${o}`)}</option>)}
                </select>
                <FaChevronDown className="pointer-events-none absolute right-4 top-1/2 size-3 -translate-y-1/2 text-[rgb(var(--color-text))]/40" />
              </label>
              <button
                type="button"
                onClick={carritoUi.abrir}
                aria-label={t('catalog.openCart', { count: totalUnits })}
                className="flex h-11 items-center gap-2 rounded-full bg-[rgb(var(--color-text))] px-4 text-sm text-[rgb(var(--color-bg))] transition hover:opacity-90 sm:h-12"
              >
                <FaBagShopping className="size-4" />
                <span className="font-mono text-xs tabular-nums">{totalUnits}</span>
              </button>
            </div>
          </div>
          {fichas.length > 0 && (
            <motion.ul layout className="mt-3 flex flex-wrap items-center gap-1.5">
              <AnimatePresence initial={false}>
                {fichas.map((f) => (
                  <motion.li key={f.clave} layout initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }}>
                    <button
                      type="button"
                      onClick={f.quitar}
                      className="flex items-center gap-1.5 rounded-full bg-[rgb(var(--color-text))] py-1.5 pl-3 pr-2 text-xs text-[rgb(var(--color-bg))] transition hover:opacity-85"
                    >
                      {f.texto}
                      <FaXmark className="size-3 opacity-60" />
                    </button>
                  </motion.li>
                ))}
              </AnimatePresence>
              <li>
                <button type="button" onClick={limpiarTodo} className="px-2 text-xs text-[rgb(var(--color-text))]/60 underline-offset-4 hover:text-[rgb(var(--color-text))] hover:underline">
                  {t('catalog.clearAll')}
                </button>
              </li>
            </motion.ul>
          )}
        </div>
      </div>

      <div className="mx-auto w-full max-w-7xl px-5 sm:px-8">
        <div className="grid gap-10 lg:grid-cols-[250px_1fr]">
          <aside className="hidden lg:block">
            <div className="sticky top-52 max-h-[calc(100dvh-14rem)] overflow-y-auto pr-2">{panel}</div>
          </aside>
          <div>
            <p className="mb-4 text-sm text-[rgb(var(--color-text))]/60 md:hidden">{conteo}</p>
            {error ? (
              <AvisoError error={error} onReintentar={reintentar} />
            ) : esperandoPagina ? (
              <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true">
                {Array.from({ length: POR_PAGINA }, (_, i) => <li key={i}><TarjetaVacia /></li>)}
              </ul>
            ) : visibles.length === 0 ? (
              <div className="flex flex-col items-center rounded-3xl border border-[rgb(var(--color-text))]/10 px-6 py-20 text-center">
                <PiMagnifyingGlassBold className="size-16 text-[rgb(var(--color-text))]/25" aria-hidden="true" />
                <p className="mt-6 text-2xl font-bold text-[rgb(var(--color-text))]">{t('catalog.emptyTitle')}</p>
                <p className="mt-2 max-w-sm text-[rgb(var(--color-text))]/60">{t('catalog.emptyHint')}</p>
                <button type="button" onClick={limpiarTodo} className="mt-8 rounded-full bg-[rgb(var(--color-galaxy))] px-6 py-3 text-sm font-bold text-[rgb(var(--color-text))]">
                  {t('catalog.clearFilters')}
                </button>
              </div>
            ) : (
              // La entrada se anima cuando llegan los productos, no al tocar
              // la pagina (antes entraba animada la anterior).
              <motion.ul
                key={mostrada.consulta}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3 }}
                className={`grid grid-cols-1 gap-5 transition-opacity sm:grid-cols-2 xl:grid-cols-3 ${cargando ? 'opacity-60' : ''}`}
                aria-busy={cargando}
              >
                {visibles.map((product) => (
                  <li key={product.num_parte}>
                    <ProductCard product={product} onOpenDetails={setDetalle} desfase={desfase} animado={false} className="h-full" />
                  </li>
                ))}
              </motion.ul>
            )}
            {paginas > 1 && <Paginacion pagina={pagina} paginas={paginas} onIr={irAPagina} />}
          </div>
        </div>
      </div>

      {/* Filtros en el celular: una hoja que sube y se cierra deslizando hacia
          abajo. Va en un portal: dentro de la seccion (isolate) quedaba debajo
          de los botones flotantes del encabezado. */}
      <PopPortal>
      <AnimatePresence>
        {hojaAbierta && (
          <div className="fixed inset-0 z-[1250] lg:hidden" role="dialog" aria-modal="true" aria-label={t('catalog.filters')}>
            <motion.div className="absolute inset-0 bg-slate-950/50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setHojaAbierta(false)} />
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              drag="y"
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0, bottom: 0.6 }}
              onDragEnd={(_, info) => { if (info.offset.y > 120) setHojaAbierta(false); }}
              className="absolute inset-x-0 bottom-0 max-h-[88svh] overflow-y-auto rounded-t-3xl bg-[rgb(var(--color-bg))] px-5 pb-8 pt-3 text-[rgb(var(--color-text))]"
            >
              <div className="mx-auto mb-5 h-1 w-10 rounded-full bg-[rgb(var(--color-text))]/15" />
              <div className="mb-6 flex items-center justify-between">
                <p className="text-2xl font-bold">{t('catalog.filters')}</p>
                <button type="button" onClick={() => setHojaAbierta(false)} aria-label={t('catalog.closeFilters')} className="grid size-10 place-items-center rounded-full hover:bg-[rgb(var(--color-text))]/10">
                  <FaXmark className="size-5" />
                </button>
              </div>
              {panel}
              <button
                type="button"
                onClick={() => setHojaAbierta(false)}
                className="sticky bottom-0 mt-8 h-12 w-full rounded-full bg-[rgb(var(--color-galaxy))] font-bold text-[rgb(var(--color-text))] shadow-lg"
              >
                {t('catalog.seeN', { results: conteo })}
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      </PopPortal>

      <VehicleGarage abierto={garajeAbierto} onCerrar={() => setGarajeAbierto(false)} lang={lang} />
      <ProductDetailsModal product={detalle} onClose={() => setDetalle(null)} />
    </section>
  );
}

function AvisoError({ error, onReintentar }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-4 px-6 py-20 text-center text-[rgb(var(--color-text))]">
      <p className="text-lg font-semibold">{t('common.errorProducts')}</p>
      {error?.message && <p className="break-words text-sm text-[rgb(var(--color-text))]/70">{error.message}</p>}
      <button
        type="button"
        onClick={onReintentar}
        className="inline-flex items-center rounded-full bg-[rgb(var(--color-text))] px-6 py-2 text-sm font-semibold text-[rgb(var(--color-card))] shadow transition hover:opacity-90"
      >
        {t('common.retry')}
      </button>
    </div>
  );
}

/** El lugar de una tarjeta mientras llega su pagina (la forma de ProductCard). */
function TarjetaVacia() {
  const barra = 'animate-pulse rounded-full bg-[rgb(var(--color-text))]/10';
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-3xl bg-[rgb(var(--color-card))] shadow-lg" aria-hidden="true">
      <div className="aspect-square w-full animate-pulse bg-[rgb(var(--color-text))]/5" />
      <div className="flex flex-1 flex-col items-center gap-3 p-4">
        <div className={`h-4 w-4/5 ${barra}`} />
        <div className={`h-4 w-1/2 ${barra}`} />
        <div className="mt-6 flex w-full items-center justify-between border-t border-[rgb(var(--color-text))]/10 pt-4">
          <div className={`h-3 w-20 ${barra}`} />
          <div className={`size-11 ${barra}`} />
        </div>
      </div>
    </div>
  );
}

/** 1 … 4 5 6 … 20, con anterior y siguiente (la de ztellarcar). */
function Paginacion({ pagina, paginas, onIr }) {
  const { t } = useTranslation();
  const mostradas = [...new Set([1, pagina - 1, pagina, pagina + 1, paginas].filter((p) => p >= 1 && p <= paginas))].sort((a, b) => a - b);
  const celda = 'grid h-11 min-w-11 place-items-center rounded-full border px-3 text-sm tabular-nums transition-colors';
  const normal = 'border-[rgb(var(--color-text))]/15 text-[rgb(var(--color-text))] hover:border-[rgb(var(--color-text))]';
  return (
    <nav aria-label={t('catalog.pages')} className="mt-12 flex flex-wrap items-center justify-center gap-2">
      <button type="button" onClick={() => onIr(pagina - 1)} disabled={pagina <= 1} aria-label={t('catalog.prev')} className={`${celda} ${normal} disabled:opacity-30 disabled:hover:border-[rgb(var(--color-text))]/15`}>
        <FaChevronLeft className="size-3.5" />
      </button>
      {mostradas.map((p, i) => (
        <span key={p} className="flex items-center gap-2">
          {i > 0 && p - mostradas[i - 1] > 1 && <span className="px-1 text-[rgb(var(--color-text))]/40">…</span>}
          <button
            type="button"
            onClick={() => onIr(p)}
            aria-current={p === pagina ? 'page' : undefined}
            className={`${celda} ${p === pagina ? 'border-[rgb(var(--color-text))] bg-[rgb(var(--color-text))] text-[rgb(var(--color-bg))]' : normal}`}
          >
            {p}
          </button>
        </span>
      ))}
      <button type="button" onClick={() => onIr(pagina + 1)} disabled={pagina >= paginas} aria-label={t('catalog.next')} className={`${celda} ${normal} disabled:opacity-30 disabled:hover:border-[rgb(var(--color-text))]/15`}>
        <FaChevronRight className="size-3.5" />
      </button>
    </nav>
  );
}

function PanelFiltros({
  filtros, vehiculo, vehiculoGuardado, departamentos, tipos, mostrarTipos, lang,
  onDepartamento, onTipo, onOferta, onFoto, onOrden, onVehiculo, onAgregarVehiculo,
}) {
  const { t } = useTranslation();
  const mismoQueGuardado = vehiculoGuardado && vehiculo && etiquetaVehiculo(vehiculoGuardado) === etiquetaVehiculo(vehiculo);
  const enlaceKits = (v) => `/section/solutions?${new URLSearchParams({ lang, vehiculo: vehiculoAParametro(v) })}`;

  return (
    <div className="flex flex-col gap-8 text-[rgb(var(--color-text))]">
      <div className="rounded-2xl border border-[rgb(var(--color-text))]/10 p-4">
        <p className="flex items-center gap-2 text-sm font-bold">
          <PiCarProfileFill className="size-4 text-[rgb(var(--color-galaxy))]" aria-hidden="true" /> {t('catalog.myVehicle')}
        </p>
        {vehiculo ? (
          <>
            <p className="mt-1 text-xs text-[rgb(var(--color-text))]/60">{t('catalog.onlyFor', { vehicle: etiquetaVehiculo(vehiculo) })}</p>
            <Link href={enlaceKits(vehiculo)} className="mt-2 inline-block text-xs font-semibold underline underline-offset-4">
              {t('vehicle.kitsFor', { vehicle: etiquetaCorta(vehiculo) })}
            </Link>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
              <button type="button" onClick={() => onVehiculo(null)} className="text-[rgb(var(--color-text))]/70 underline underline-offset-4">
                {t('catalog.seeAll')}
              </button>
              {!mismoQueGuardado && vehiculoGuardado && (
                <button type="button" onClick={() => onVehiculo(vehiculoGuardado)} className="text-[rgb(var(--color-text))]/70 underline underline-offset-4">
                  {t('vehicle.useMine', { vehicle: etiquetaCorta(vehiculoGuardado) })}
                </button>
              )}
            </div>
          </>
        ) : vehiculoGuardado ? (
          <>
            <p className="mt-1 text-xs text-[rgb(var(--color-text))]/60">{etiquetaVehiculo(vehiculoGuardado)}</p>
            <Interruptor etiqueta={t('catalog.onlyMyCar')} activo={false} onCambiar={() => onVehiculo(vehiculoGuardado)} />
          </>
        ) : (
          <button type="button" onClick={onAgregarVehiculo} className="mt-2 text-xs text-[rgb(var(--color-text))]/70 underline underline-offset-4">
            {t('catalog.addVehicle')}
          </button>
        )}
      </div>

      <GrupoCasillas titulo={t('catalog.department')} opciones={departamentos} elegidas={filtros.deps} onAlternar={onDepartamento} />
      {mostrarTipos && (
        <GrupoCasillas titulo={t('catalog.partType')} opciones={tipos} elegidas={filtros.tipos} onAlternar={onTipo} limite={TIPOS_A_LA_VISTA} />
      )}

      <div className="flex flex-col border-t border-[rgb(var(--color-text))]/10 pt-2">
        <Interruptor etiqueta={t('catalog.onlySale')} activo={filtros.oferta} onCambiar={onOferta} />
        <Interruptor etiqueta={t('catalog.onlyPhoto')} activo={filtros.foto} onCambiar={onFoto} />
      </div>

      <fieldset className="border-t border-[rgb(var(--color-text))]/10 pt-5 sm:hidden">
        <legend className="sr-only">{t('catalog.sortLabel')}</legend>
        <p className="mb-3 text-sm font-bold">{t('catalog.sortLabel')}</p>
        {ORDENES.map((o) => (
          <label key={o} className="flex cursor-pointer items-center gap-3 py-1.5 text-sm">
            <input type="radio" name="orden" checked={filtros.orden === o} onChange={() => onOrden(o)} className="size-4 accent-[rgb(var(--color-galaxy))]" />
            {t(`catalog.sort.${o}`)}
          </label>
        ))}
      </fieldset>
    </div>
  );
}

function GrupoCasillas({ titulo, opciones, elegidas, onAlternar, limite }) {
  const { t } = useTranslation();
  const [todas, setTodas] = useState(false);
  const lista = !limite || todas ? opciones : opciones.filter((o, i) => i < limite || elegidas.includes(o.valor));
  return (
    <fieldset className="border-t border-[rgb(var(--color-text))]/10 pt-5">
      <legend className="sr-only">{titulo}</legend>
      <p className="mb-3 text-sm font-bold">{titulo}</p>
      <div className="flex flex-col">
        {lista.map((o) => (
          <Casilla key={o.valor} etiqueta={o.etiqueta} cuantos={o.cuantos} activa={elegidas.includes(o.valor)} onCambiar={() => onAlternar(o.valor)} />
        ))}
      </div>
      {limite && opciones.length > limite && (
        <button type="button" onClick={() => setTodas(!todas)} className="mt-2 text-xs text-[rgb(var(--color-text))]/60 underline underline-offset-4">
          {todas ? t('catalog.seeLess') : t('catalog.seeAllN', { count: opciones.length })}
        </button>
      )}
    </fieldset>
  );
}

function Casilla({ etiqueta, cuantos, activa, onCambiar }) {
  return (
    <label className="flex cursor-pointer items-center gap-3 py-1.5 text-sm">
      <input type="checkbox" checked={activa} onChange={onCambiar} className="peer sr-only" />
      <span
        className={`grid size-4 shrink-0 place-items-center rounded border transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-[rgb(var(--color-galaxy))] peer-focus-visible:ring-offset-2 ${activa
          ? 'border-[rgb(var(--color-text))] bg-[rgb(var(--color-text))] text-[rgb(var(--color-bg))]'
          : 'border-[rgb(var(--color-text))]/30 bg-[rgb(var(--color-bg))]'}`}
      >
        {activa && <FaCheck className="size-2.5" />}
      </span>
      <span className={`flex-1 ${activa ? 'font-semibold' : 'text-[rgb(var(--color-text))]/75'}`}>{etiqueta}</span>
      <span className="font-mono text-xs tabular-nums text-[rgb(var(--color-text))]/40">{cuantos.toLocaleString('es-MX')}</span>
    </label>
  );
}

function Interruptor({ etiqueta, activo, onCambiar }) {
  return (
    <label className="mt-3 flex cursor-pointer items-center justify-between gap-3 text-sm">
      {etiqueta}
      <input type="checkbox" checked={activo} onChange={(e) => onCambiar(e.target.checked)} className="peer sr-only" />
      <span
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-[rgb(var(--color-galaxy))] peer-focus-visible:ring-offset-2 ${activo ? 'bg-[rgb(var(--color-galaxy))]' : 'bg-[rgb(var(--color-text))]/15'}`}
      >
        <motion.span
          layout
          transition={{ type: 'spring', stiffness: 600, damping: 35 }}
          className={`absolute top-1 size-4 rounded-full bg-white shadow ${activo ? 'right-1' : 'left-1'}`}
        />
      </span>
    </label>
  );
}
