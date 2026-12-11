'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { loadStripe } from '@stripe/stripe-js';
import { MdShoppingCart } from 'react-icons/md';
import {
  FaCreditCard,
  FaCircleCheck,
  FaClipboardList,
  FaLock,
  FaPhone,
  FaTruckFast,
  FaWhatsapp,
  FaTag,
  FaUser,
  FaCheck,
} from 'react-icons/fa6';
import { obtenerIdToken } from '@/app/lib/cognito-manager';
import { COMPRA_MINIMA, DIAS_ENTREGA, TARIFAS, claseEnvio, cotizarEnvio, enviaA, esCodigoPostal } from '@/app/lib/envio';
import { enlaceWhatsappTienda } from '@/app/lib/soluciones';
import { descuentoDe, limpiarCodigo } from '@/app/lib/cupones';
import { useVehiculo } from '@/app/lib/use-vehiculo';
import { etiquetaVehiculo } from '@/app/lib/vehiculos';
import { useCart } from '@/app/lib/shopping-context';
import { medir } from '@/app/lib/metricas';
import { conOferta, useOfertas } from '@/app/lib/ofertas-tienda';
import { getStorageValue } from '@/app/lib/storage-values';
import { resolveMainProductImage } from '@/app/lib/product-images';
import { useTranslation } from '@/app/lib/text/text-provider';
import OrderProgress from '@/app/components/principal/account/order-progress';
import QtyStepper from '@/app/components/principal/cart/qty-stepper';
import { MAX_QTY } from '@/app/components/principal/products/product-card';

let stripePromise;
const getStripe = () => {
  const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
  if (!publishableKey) return null;
  if (!stripePromise) {
    stripePromise = loadStripe(publishableKey);
  }
  return stripePromise;
};

const currencyFormatter = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
});

// Al volver de Stripe el webhook puede tardar unos segundos en registrar la
// venta: se pregunta cada FOLIO_POLL_MS hasta FOLIO_POLL_TRIES veces por el
// folio definitivo (W-...); mientras, se muestra el del pago (P-...).
const FOLIO_POLL_MS = 2500;
const FOLIO_POLL_TRIES = 8;

// El C.P. de entrega se recuerda en el navegador para la siguiente compra.
const LLAVE_CP = 'refautomex.cp';
const leerCp = () => {
  try {
    return window.localStorage.getItem(LLAVE_CP) || '';
  } catch {
    return '';
  }
};
const pesos = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 });

const normalizeCartItem = (item, fallbackName) => {
  const price = Number(item.precio ?? item.price ?? 0) || 0;
  const quantity = Number(item.quantity ?? item.qty ?? 1) || 1;
  // Un carrito guardado en localStorage antes del arreglo de `rutas` trae
  // rutasParsed vacio y el rutas bueno: resolveMainProductImage mira ambos.
  const image = resolveMainProductImage(item);
  return {
    ...item,
    normalizedPrice: price,
    normalizedQuantity: quantity,
    normalizedImage: image,
    normalizedName: item.descripcion || item.name || fallbackName,
    normalizedDescription: item.descripcion || item.description || '',
  };
};

export default function Checkout() {
  const { t } = useTranslation();
  const searchParams = useSearchParams();
  const { items: cart, setCart, removeItem, clearCart, updateCartItemQuantity } = useCart();
  const statusParam = searchParams.get('status');
  const successParam = searchParams.get('success');
  const redirectStatus = searchParams.get('redirect_status');
  const isSuccessStatus =
    statusParam === 'success' || successParam === 'true' || redirectStatus === 'succeeded';
  const sessionId = searchParams.get('session_id');
  const lang = searchParams.get('lang') || 'es';

  // { friendlyFolio, recorded, amount, items, etapa, paso } del pago recien hecho.
  const [paidOrder, setPaidOrder] = useState(null);
  const [folioMessage, setFolioMessage] = useState(null);
  const [lookupFolio, setLookupFolio] = useState('');
  const [lookupResult, setLookupResult] = useState(null);
  const [lookupError, setLookupError] = useState(null);
  const [isLookupLoading, setIsLookupLoading] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  const cognitoUserSession = getStorageValue('CognitoUserSession');
  const username = cognitoUserSession?.idToken?.payload?.['cognito:username'];
  const userData = username ? getStorageValue(`user_${username}`) : null;

  const normalizedCart = useMemo(
    () => cart.map((item) => normalizeCartItem(item, t('checkout.productFallback'))),
    [cart, t]
  );

  const saleItems = useMemo(() =>
    normalizedCart.map((product) => {
      const quantity = product.normalizedQuantity || 1;
      const unitPrice = product.normalizedPrice || 0;
      const subtotal = unitPrice * quantity;
      const aIva = unitPrice / 1.16;
      return {
        refaccion: product.num_parte || product.id || product.normalizedName,
        descripcion: product.normalizedName,
        cantidad: quantity,
        aIva: aIva,
        precio: unitPrice,
        monto: subtotal,
        existencia: product.existencia || 0,
        isSeminew: product.isSeminew ? 'S' : 'N',
        isEditable: false,
        isPedido: true,
      };
    }),
    [normalizedCart]
  );

  // El carrito guarda el precio de cuando se agrego. Antes de cobrar se pone
  // el de hoy: el de WEB y, si sigue vigente, el de oferta. Asi el total que
  // se ve es el que cobra Stripe aunque una oferta haya terminado (o empezado)
  // con el producto ya en el carrito.
  const { porParte, cargando: cargandoOfertas } = useOfertas();
  const [preciosWeb, setPreciosWeb] = useState(null);
  // num_parte -> tamano de paquete (chico, mediano, voluminoso), de la misma consulta.
  const [clasesWeb, setClasesWeb] = useState(() => new Map());
  const [preciosCambiados, setPreciosCambiados] = useState(0);
  const [cp, setCp] = useState('');
  const vehiculo = useVehiculo();
  const [cupon, setCupon] = useState(null);
  const [codigoCupon, setCodigoCupon] = useState('');
  const [cuponAbierto, setCuponAbierto] = useState(false);
  const [cuponError, setCuponError] = useState('');
  const [aplicandoCupon, setAplicandoCupon] = useState(false);
  useEffect(() => { setCp(leerCp()); }, []);
  // Embudo del panel: abrio el pago con algo que pagar (no al volver de Stripe).
  const hayQuePagar = cart.length > 0 && !isSuccessStatus;
  useEffect(() => {
    if (hayQuePagar) medir('pago');
  }, [hayQuePagar]);
  const cambiarCp = (valor) => {
    const limpio = valor.replace(/\D/g, '').slice(0, 5);
    setCp(limpio);
    try {
      window.localStorage.setItem(LLAVE_CP, limpio);
    } catch {
      // Sin almacenamiento solo no se recuerda.
    }
  };

  // Precio vigente y tamano de envio de lo que hay en el carrito, y solo de
  // eso: el catalogo completo pesa decenas de MB (/api/catalogo?partes=).
  const partesDelCarrito = useMemo(() => [...new Set(cart.map((item) => item.num_parte).filter(Boolean))].sort().join(','), [cart]);
  useEffect(() => {
    if (isSuccessStatus || !partesDelCarrito) return undefined;
    const controller = new AbortController();
    fetch(`/api/catalogo?partes=${encodeURIComponent(partesDelCarrito)}`, { cache: 'no-store', signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => {
        if (!payload) return;
        const productos = payload.productos || [];
        setPreciosWeb(new Map(productos.map((product) => [product.num_parte, Number(product.precio)])));
        setClasesWeb(new Map(productos.map((product) => [product.num_parte, claseEnvio(product)])));
      })
      .catch(() => {
        // Sin precios nuevos se queda el del carrito; el cobro igual usa los de la base.
      });
    return () => controller.abort();
  }, [isSuccessStatus, partesDelCarrito]);

  useEffect(() => {
    if (!preciosWeb || cargandoOfertas || isSuccessStatus || !cart.length) return;
    let cambios = 0;
    const siguiente = cart.map((item) => {
      const regular = preciosWeb.get(item.num_parte);
      if (!(regular > 0)) return item;
      const { precioRegular: _regular, oferta: _oferta, ...resto } = item;
      const actual = conOferta({ ...resto, precio: regular }, porParte);
      const igual = Math.abs(Number(actual.precio) - Number(item.precio)) < 0.005
        && Boolean(actual.oferta) === Boolean(item.oferta);
      if (igual) return item;
      cambios += 1;
      return actual;
    });
    if (cambios) {
      setCart(siguiente);
      setPreciosCambiados(cambios);
    }
  }, [preciosWeb, porParte, cargandoOfertas, isSuccessStatus, cart, setCart]);

  useEffect(() => {
    if (!isSuccessStatus) return;
    clearCart();
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem('cart');
    }
  }, [isSuccessStatus, clearCart]);

  useEffect(() => {
    if (!isSuccessStatus || !sessionId) return;
    const controller = new AbortController();
    let timer = null;
    let tries = 0;
    setPaidOrder(null);
    setFolioMessage(null);
    const ask = async () => {
      tries += 1;
      try {
        const response = await fetch(`/api/orders/folio?session_id=${encodeURIComponent(sessionId)}`, {
          signal: controller.signal,
          cache: 'no-store',
        });
        if (!response.ok) throw new Error(t('checkout.folioNoDetail'));
        const payload = await response.json();
        setPaidOrder(payload);
        if (!payload.recorded && tries < FOLIO_POLL_TRIES) timer = setTimeout(ask, FOLIO_POLL_MS);
      } catch (err) {
        if (err.name === 'AbortError') return;
        setFolioMessage(err instanceof Error ? err.message : t('checkout.folioFallback'));
      }
    };
    ask();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [sessionId, isSuccessStatus]);

  // Los precios ya incluyen IVA; solo lo desglosamos sin recargarlo.
  const subtotal = normalizedCart.reduce(
    (acc, product) => acc + product.normalizedPrice * product.normalizedQuantity,
    0
  );

  // Envio y compra minima, como ztellarcar (lib/envio.js). El servidor los
  // vuelve a calcular con la base antes de cobrar.
  const envio = cotizarEnvio(
    normalizedCart.map((item) => ({
      clase: clasesWeb.get(item.num_parte) ?? claseEnvio(item),
      cantidad: item.normalizedQuantity,
    })),
    subtotal
  );
  const cpCompleto = esCodigoPostal(cp);
  const enZona = enviaA(cp);
  const faltaMinimo = Math.max(0, COMPRA_MINIMA - subtotal);
  const descuento = descuentoDe(cupon, subtotal);
  const total = subtotal - descuento + (enZona ? envio.costo : 0);
  const ahorroOfertas = normalizedCart.reduce(
    (suma, item) => suma + (item.oferta ? Math.max(0, Number(item.precioRegular) - item.normalizedPrice) * item.normalizedQuantity : 0),
    0
  );

  // El cupon se revisa con Stripe (/api/cupones) y el cobro lo vuelve a revisar.
  const aplicarCupon = async () => {
    const codigo = limpiarCodigo(codigoCupon);
    if (!codigo || aplicandoCupon) return;
    setAplicandoCupon(true);
    try {
      const respuesta = await fetch(`/api/cupones?codigo=${encodeURIComponent(codigo)}`, { cache: 'no-store' });
      const datos = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok || !datos.cupon) {
        setCuponError(datos.error || t('checkout.couponError'));
        return;
      }
      setCupon(datos.cupon);
      setCodigoCupon('');
      setCuponError('');
    } catch {
      setCuponError(t('checkout.couponError'));
    } finally {
      setAplicandoCupon(false);
    }
  };
  const puedePagar = normalizedCart.length > 0 && enZona && faltaMinimo === 0;
  const notaEnvio = (() => {
    const tarifa = TARIFAS[envio.clase];
    if (envio.clase === 'voluminoso') return t('checkout.shipNoteBulky', { fee: pesos.format(tarifa.cuota), pieces: envio.piezas });
    if (envio.costo === 0) return t('checkout.shipNoteFree');
    return t(envio.clase === 'mediano' ? 'checkout.shipNoteMedium' : 'checkout.shipNoteSmall', {
      fee: pesos.format(tarifa.cuota),
      from: pesos.format(tarifa.gratisDesde),
    });
  })();

  const handleLookup = async (event) => {
    event.preventDefault();
    const trimmed = lookupFolio.trim();
    if (!trimmed) {
      setLookupError(t('checkout.folioInvalid'));
      return;
    }
    setIsLookupLoading(true);
    setLookupResult(null);
    setLookupError(null);
    try {
      const response = await fetch(
        `/api/orders/friendly?folio=${encodeURIComponent(trimmed.toUpperCase())}`
      );
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload?.error ?? t('checkout.folioNotFound'));
      }
      setLookupResult(payload);
    } catch (err) {
      setLookupResult(null);
      setLookupError(
        err instanceof Error ? err.message : t('checkout.folioError')
      );
    } finally {
      setIsLookupLoading(false);
    }
  };

  const startCheckout = async () => {
    if (!puedePagar || isLoading) return;
    setIsLoading(true);
    setError(null);
    try {
      const lineItems = saleItems
        .map((item) => ({
          descripcion: item.descripcion,
          precio: Math.round(item.precio * 100),
          quantity: item.cantidad,
          metadata: {
            refaccion: String(item.refaccion || ''),
            descripcion: String(item.descripcion || ''),
            cantidad: String(item.cantidad || ''),
            aIva: item.aIva?.toFixed ? item.aIva.toFixed(2) : String(item.aIva || ''),
            precio: item.precio?.toFixed ? item.precio.toFixed(2) : String(item.precio || ''),
            monto: item.monto?.toFixed ? item.monto.toFixed(2) : String(item.monto || ''),
            existencia: String(item.existencia || 0),
            isSeminew: item.isSeminew || 'N',
            isEditable: item.isEditable ? 'true' : 'false',
            isPedido: item.isPedido ? 'true' : 'false',
          },
        }))
        .filter((item) => item.precio > 0 && item.quantity > 0);

      if (!lineItems.length) {
        throw new Error(t('checkout.noValidItems'));
      }

      // Con sesion, el pedido queda en Mis pedidos: el servidor saca al cliente
      // del token. Sin ella (o si no se renueva) se compra como invitado.
      const token = userData ? await obtenerIdToken().catch(() => null) : null;
      const response = await fetch('/api/create-checkout-session', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          lineItems,
          envio: { cp },
          cupon: cupon?.codigo || '',
          contact: {
            name: userData?.nombre || '',
            email: userData?.email || '',
            address: userData?.domicilio || '',
          },
          orderContext: {
            userId: userData?.idusuario || '',
            clientName: userData?.nombre || t('checkout.webClient'),
            clientEmail: userData?.email || '',
            paymentMethodId: 3,
            orderType: 'W',
            notes: '',
          },
        }),
      });

      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload?.message ?? t('checkout.startError'));
      }

      if (payload.url) {
        window.location.href = payload.url;
        return;
      }

      if (!payload.sessionId) {
        throw new Error(t('checkout.sessionError'));
      }

      const stripe = await getStripe();
      if (!stripe) {
        throw new Error(t('checkout.stripeMissing'));
      }

      const result = await stripe.redirectToCheckout({
        sessionId: payload.sessionId,
      });

      if (result.error) {
        throw new Error(result.error.message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('checkout.payError'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <section className="relative isolate py-24 sm:py-32 bg-[rgb(var(--color-card))]">
      <div className="mx-auto max-w-7xl px-6 lg:px-8">
        <div className="text-center mb-10">
          <h2 className="text-4xl font-bold tracking-tight gradient-text-title py-1">
            <MdShoppingCart className="inline-block w-10 h-10 mr-2 text-[rgb(var(--color-galaxy))]" />
            {t('checkout.title')}
          </h2>
          <p className="mt-4 text-lg text-[rgb(var(--color-text))]/70">
            {t('checkout.subtitle')}
          </p>
        </div>

        {statusParam === 'cancelled' && (
          <div className="mb-6 rounded-2xl border border-amber-400/40 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            {t('checkout.cancelled')}
          </div>
        )}

        {statusParam === 'success' && (
          <div className="mb-10 space-y-5 rounded-3xl bg-[rgb(var(--color-bg))] p-6 shadow shadow-[rgb(var(--color-galaxy))] sm:p-8">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-emerald-500 text-white shadow">
                <FaCircleCheck className="size-7" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-lg font-semibold text-[rgb(var(--color-text))]">
                  {t('checkout.paidTitle')}{' '}
                  <span className="inline-flex items-center rounded-full bg-emerald-500/15 px-3 py-0.5 font-bold tabular-nums text-emerald-700">
                    {paidOrder?.friendlyFolio ?? t('checkout.folioPending')}
                  </span>
                </p>
                <p className="text-sm text-[rgb(var(--color-text))]/70">
                  {paidOrder && !paidOrder.recorded ? t('checkout.successRecording') : t('checkout.paidHint')}
                </p>
                <p className="text-sm text-[rgb(var(--color-text))]/70">{t('checkout.successContact')}</p>
              </div>
              {userData && (
                <Link
                  href={`/section/refautomex?load=history&lang=${lang}`}
                  className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-[rgb(var(--color-text-base))] px-5 text-sm font-semibold text-[rgb(var(--color-text))] shadow shadow-[rgb(var(--color-galaxy))] transition hover:bg-[rgb(var(--color-refautomex))] hover:text-slate-900"
                >
                  <FaClipboardList className="size-4" aria-hidden="true" />
                  {t('checkout.viewMyOrders')}
                </Link>
              )}
            </div>
            {paidOrder && (
              <>
                <OrderProgress etapa={paidOrder.etapa} paso={paidOrder.paso} />
                {(paidOrder.items ?? []).length > 0 && (
                  <ul className="space-y-2 border-t border-[rgb(var(--color-text))]/10 pt-4 text-sm text-[rgb(var(--color-text))]/80">
                    {paidOrder.items.map((item, idx) => (
                      <li key={`pagado-${idx}`} className="flex justify-between gap-3">
                        <span className="truncate font-medium">{item.description}</span>
                        <span className="whitespace-nowrap tabular-nums">
                          {item.quantity} · {currencyFormatter.format((item.total || 0) / 100)}
                        </span>
                      </li>
                    ))}
                    <li className="flex justify-between gap-3 border-t border-[rgb(var(--color-text))]/10 pt-2 font-semibold text-[rgb(var(--color-text))]">
                      <span>{t('checkout.total')}</span>
                      <span className="tabular-nums text-[rgb(var(--color-success))]">{currencyFormatter.format((paidOrder.amount || 0) / 100)}</span>
                    </li>
                  </ul>
                )}
              </>
            )}
            {folioMessage && <p className="text-xs text-amber-700">{folioMessage}</p>}
          </div>
        )}

        {/* Como ztellarcar: los pasos a la izquierda y el resumen del pedido,
            oscuro y fijo, a la derecha. Nombre, telefono y direccion los pide
            Stripe; aqui solo el C.P., que decide el envio. */}
        {!isSuccessStatus && normalizedCart.length === 0 && (
          <div className="mx-auto flex max-w-xl flex-col items-center px-6 py-16 text-center text-[rgb(var(--color-text))]">
            <MdShoppingCart className="size-20 text-[rgb(var(--color-galaxy))]" aria-hidden="true" />
            <h2 className="mt-8 text-3xl font-bold">{t('checkout.emptyTitle')}</h2>
            <p className="mt-2 text-[rgb(var(--color-text))]/60">{t('checkout.emptyHint')}</p>
            <Link href={`/section/products?lang=${lang}`} className="mt-8 rounded-full bg-[rgb(var(--color-galaxy))] px-6 py-3 font-bold">
              {t('checkout.goShop')}
            </Link>
          </div>
        )}

        {!isSuccessStatus && normalizedCart.length > 0 && (
          <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_420px]">
            <div className="flex flex-col border-t border-[rgb(var(--color-text))]/10 text-[rgb(var(--color-text))]">
              <Paso n={1} titulo={t('checkout.stepContact')}>
                {userData ? (
                  <p className="flex items-center gap-2 text-sm text-[rgb(var(--color-text))]/65">
                    <FaUser className="size-4" aria-hidden="true" />
                    {t('checkout.contactAccount', { name: userData.nombre || userData.email || '' })}
                  </p>
                ) : (
                  <p className="text-sm text-[rgb(var(--color-text))]/65">
                    {t('checkout.contactGuestBefore')}{' '}
                    <Link href={`/section/account?load=log-in&lang=${lang}`} className="font-semibold text-[rgb(var(--color-text))] underline underline-offset-4">
                      {t('checkout.contactSignIn')}
                    </Link>{' '}
                    {t('checkout.contactGuestAfter')}
                  </p>
                )}
              </Paso>

              <Paso n={2} titulo={t('checkout.stepDelivery')}>
                <CampoFlotante
                  etiqueta={t('checkout.zip')}
                  value={cp}
                  onChange={(event) => cambiarCp(event.target.value)}
                  inputMode="numeric"
                  autoComplete="postal-code"
                  maxLength={5}
                  className="sm:max-w-xs"
                />
                <p className="mt-3 text-sm text-[rgb(var(--color-text))]/60">{t('checkout.deliveryHint')}</p>
                {cpCompleto && !enZona && (
                  <div role="status" className="mt-4 rounded-2xl border border-amber-400/50 bg-amber-400/10 px-4 py-4 text-sm">
                    <p className="font-semibold">{t('checkout.outOfZoneTitle')}</p>
                    <p className="mt-1 text-[rgb(var(--color-text))]/70">{t('checkout.outOfZoneBody', { zip: cp })}</p>
                    <a
                      href={enlaceWhatsappTienda(t('checkout.outOfZoneWhatsapp', { zip: cp, items: normalizedCart.map((item) => `${item.normalizedQuantity} × ${item.num_parte}`).join(', ') }))}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-3 inline-flex items-center gap-2 font-semibold underline underline-offset-4"
                    >
                      <FaWhatsapp className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                      {t('checkout.quoteWhatsapp')}
                    </a>
                  </div>
                )}
              </Paso>

              <Paso n={3} titulo={t('checkout.stepShipping')}>
                <p className="mb-4 text-sm text-[rgb(var(--color-text))]/60">{t('checkout.shippingIntro', { days: DIAS_ENTREGA })}</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Opcion
                    icono={FaTruckFast}
                    titulo={t('checkout.shippingStandard', { days: DIAS_ENTREGA })}
                    aparte={!enZona ? t('checkout.shippingPending') : envio.costo === 0 ? t('checkout.shippingFree') : pesos.format(envio.costo)}
                  />
                </div>
                {envio.clase !== 'chico' && <p className="mt-3 text-sm text-[rgb(var(--color-text))]/60">{notaEnvio}</p>}
              </Paso>

              <Paso n={4} titulo={t('checkout.stepPayment')}>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Opcion icono={FaCreditCard} titulo={t('checkout.payCard')} aparte={t('checkout.payCardAside')} />
                </div>
                <p className="mt-4 flex items-center gap-2 text-sm text-[rgb(var(--color-text))]/55">
                  <FaLock className="size-4 shrink-0" aria-hidden="true" />
                  {t('checkout.payNote')}
                </p>
                <p className="mt-2 flex items-center gap-2 text-sm text-[rgb(var(--color-text))]/55">
                  <FaPhone className="size-4 shrink-0" aria-hidden="true" />
                  {t('checkout.contactInfo')}
                </p>
              </Paso>
            </div>

            {/* El resumen: nunca mas alto que la pantalla mientras esta fijo; solo la lista se desplaza. */}
            <aside className="lg:sticky lg:top-28 lg:flex lg:max-h-[calc(100svh-8rem)] lg:flex-col">
              <div className="rounded-3xl bg-[rgb(var(--color-text))] p-6 text-[rgb(var(--color-bg))] shadow-xl sm:p-8 lg:flex lg:min-h-0 lg:flex-col">
                <h2 className="text-2xl font-bold">{t('checkout.summaryTitle')}</h2>
                {vehiculo && <p className="mt-1 text-sm text-[rgb(var(--color-bg))]/55">{t('checkout.forVehicle', { vehicle: etiquetaVehiculo(vehiculo) })}</p>}

                <ul className="mt-5 flex max-h-80 flex-col gap-3 overflow-y-auto pr-1 lg:max-h-none lg:min-h-16">
                  <AnimatePresence initial={false}>
                    {normalizedCart.map((product) => (
                      <motion.li key={product.num_parte || product.id} layout exit={{ opacity: 0, height: 0 }} className="flex items-center gap-3">
                        <img src={product.normalizedImage} alt="" className="size-14 shrink-0 rounded-xl bg-white object-contain p-1" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold" title={product.normalizedName}>{product.normalizedName}</p>
                          <div className="mt-1 flex items-center justify-between gap-2">
                            {/* En 0 se quita, como en ztellarcar. */}
                            <QtyStepper
                              tono="oscuro"
                              min={0}
                              max={MAX_QTY}
                              value={product.normalizedQuantity}
                              onChange={(n) => (n === 0 ? removeItem(product) : updateCartItemQuantity(product, n))}
                            />
                            <span className="flex flex-col items-end text-sm tabular-nums">
                              {product.oferta && (
                                <span className="text-[11px] text-[rgb(var(--color-bg))]/45 line-through">
                                  {currencyFormatter.format(product.precioRegular * product.normalizedQuantity)}
                                </span>
                              )}
                              {currencyFormatter.format(product.normalizedPrice * product.normalizedQuantity)}
                            </span>
                          </div>
                        </div>
                      </motion.li>
                    ))}
                  </AnimatePresence>
                </ul>

                {/* Cupon de descuento (codigo de promocion de Stripe). */}
                <div className="mt-5 border-t border-[rgb(var(--color-bg))]/10 pt-5">
                  {cupon ? (
                    <div className="rounded-2xl border border-[rgb(var(--color-bg))]/20 px-4 py-3 text-sm">
                      <div className="flex items-start justify-between gap-3">
                        <span className="flex min-w-0 items-start gap-2">
                          <FaTag className="mt-0.5 size-4 shrink-0 text-[rgb(var(--color-galaxy))]" aria-hidden="true" />
                          <span className="min-w-0">
                            <span className="block">{t('checkout.couponApplied')} <strong className="whitespace-nowrap font-mono">{cupon.codigo}</strong></span>
                            <span className="block text-xs text-[rgb(var(--color-bg))]/55">
                              {cupon.tipo === 'porcentaje'
                                ? t('checkout.couponPercent', { value: cupon.valor })
                                : t('checkout.couponAmount', { value: pesos.format(cupon.valor) })}
                            </span>
                          </span>
                        </span>
                        <button type="button" onClick={() => setCupon(null)} className="shrink-0 text-xs text-[rgb(var(--color-bg))]/70 underline underline-offset-4">
                          {t('checkout.couponRemove')}
                        </button>
                      </div>
                      {descuento === 0 && subtotal < cupon.minimo && (
                        <p className="mt-1.5 text-xs text-[rgb(var(--color-bg))]/55">{t('checkout.couponMin', { min: pesos.format(cupon.minimo) })}</p>
                      )}
                    </div>
                  ) : !cuponAbierto ? (
                    <button type="button" onClick={() => setCuponAbierto(true)} className="flex items-center gap-2 text-sm text-[rgb(var(--color-bg))]/70 transition-colors hover:text-[rgb(var(--color-bg))]">
                      <FaTag className="size-4 text-[rgb(var(--color-galaxy))]" aria-hidden="true" />
                      <span className="underline underline-offset-4">{t('checkout.couponAsk')}</span>
                    </button>
                  ) : (
                    <div className="flex gap-2">
                      <label className="sr-only" htmlFor="cupon">{t('checkout.couponLabel')}</label>
                      <input
                        id="cupon"
                        autoFocus
                        value={codigoCupon}
                        onChange={(e) => { setCodigoCupon(e.target.value); setCuponError(''); }}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); aplicarCupon(); } }}
                        placeholder={t('checkout.couponLabel')}
                        className={`h-12 min-w-0 flex-1 rounded-full border bg-transparent px-4 font-mono text-sm uppercase outline-none placeholder:font-sans placeholder:normal-case placeholder:text-[rgb(var(--color-bg))]/35 focus:border-[rgb(var(--color-bg))] ${cuponError ? 'border-red-400' : 'border-[rgb(var(--color-bg))]/20'}`}
                      />
                      <button
                        type="button"
                        onClick={aplicarCupon}
                        disabled={aplicandoCupon || !codigoCupon.trim()}
                        className="h-12 rounded-full bg-[rgb(var(--color-bg))] px-5 text-sm font-semibold text-[rgb(var(--color-text))] transition hover:opacity-90 disabled:opacity-60"
                      >
                        {aplicandoCupon ? '…' : t('checkout.couponApply')}
                      </button>
                    </div>
                  )}
                  {cuponError && <p className="mt-2 text-xs text-red-300">{cuponError}</p>}
                </div>

                <dl className="mt-5 flex flex-col gap-2 text-sm">
                  <Renglon etiqueta={t('checkout.subtotal')} valor={currencyFormatter.format(subtotal)} />
                  {descuento > 0 && <Renglon etiqueta={t('checkout.discount')} valor={`-${currencyFormatter.format(descuento)}`} dorado />}
                  <Renglon
                    etiqueta={t('checkout.shipping')}
                    valor={!cpCompleto ? t('checkout.shippingPending') : !enZona ? t('checkout.outOfZoneShort') : envio.costo === 0 ? t('checkout.shippingFree') : currencyFormatter.format(envio.costo)}
                  />
                  <div className="mt-3 flex items-baseline justify-between border-t border-[rgb(var(--color-bg))]/15 pt-4">
                    <dt className="text-[rgb(var(--color-bg))]/60">{t('checkout.total')}</dt>
                    <dd className="text-4xl font-extrabold tabular-nums">{currencyFormatter.format(total)}</dd>
                  </div>
                  <p className="text-right text-xs text-[rgb(var(--color-bg))]/45">
                    {t('checkout.taxIncluded')}
                    {ahorroOfertas > 0 && (
                      <>
                        {' · '}
                        <span className="text-[rgb(var(--color-bg))]/75">{t('checkout.savingsOffers', { amount: currencyFormatter.format(ahorroOfertas) })}</span>
                      </>
                    )}
                  </p>
                </dl>

                {preciosCambiados > 0 && (
                  <p role="status" className="mt-5 rounded-2xl border border-amber-300/40 bg-amber-400/10 px-4 py-3 text-sm">
                    {t(preciosCambiados === 1 ? 'checkout.pricesUpdatedOne' : 'checkout.pricesUpdated', { count: preciosCambiados })}
                  </p>
                )}
                {error && (
                  <p role="alert" className="mt-5 rounded-2xl border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">{error}</p>
                )}
                {faltaMinimo > 0 && (
                  <p role="alert" className="mt-5 rounded-2xl border border-amber-300/40 bg-amber-400/10 px-4 py-3 text-sm">
                    {t('checkout.minOrder', { min: pesos.format(COMPRA_MINIMA), left: pesos.format(faltaMinimo) })}{' '}
                    <Link href={`/section/solutions?lang=${lang}`} className="font-semibold underline underline-offset-4">{t('cart.seeKits')}</Link>
                  </p>
                )}

                <button
                  type="button"
                  disabled={!puedePagar || isLoading}
                  onClick={startCheckout}
                  className="mt-6 flex h-14 w-full items-center justify-center gap-2 rounded-full bg-[rgb(var(--color-galaxy))] text-base font-bold text-[rgb(var(--color-text))] shadow-lg transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0"
                >
                  <FaCreditCard className="size-5" aria-hidden="true" />
                  {!cpCompleto
                    ? t('checkout.zipNeeded')
                    : !enZona
                      ? t('checkout.outOfZoneButton')
                      : isLoading
                        ? t('checkout.redirecting')
                        : t('checkout.payButton', { total: currencyFormatter.format(total) })}
                </button>
              </div>
            </aside>
          </div>
        )}

        <div className="border border-slate-400/40 mt-12"></div>

        <div className="mt-16 max-w-7xl mx-auto">
          <div className="rounded-3xl bg-[rgb(var(--color-bg))] p-8 shadow shadow-[rgb(var(--color-galaxy))]">
            <h3 className="text-2xl font-semibold gradient-text-title text-center py-1">
              {t('checkout.lookupTitle')}
            </h3>
            <p className="mt-2 text-sm text-[rgb(var(--color-text))]/70">
              {t('checkout.lookupHint')}
            </p>
            <form className="mt-6 flex flex-col sm:flex-row gap-4" onSubmit={handleLookup}>
              <input
                name="folio"
                value={lookupFolio}
                onChange={(event) => setLookupFolio(event.target.value.toUpperCase())}
                placeholder={t('checkout.lookupPlaceholder')}
                className="flex-1 rounded-2xl border border-[rgb(var(--color-text))]/20 bg-transparent px-4 py-3 text-sm text-[rgb(var(--color-text))] focus:border-cyan-400 focus:outline-none uppercase"
              />
              <button
                type="submit"
                disabled={isLookupLoading}
                className="rounded-2xl bg-[rgb(var(--color-text-base))] text-[rgb(var(--color-text))] px-6 py-3 text-sm font-semibold shadow shadow-[rgb(var(--color-galaxy))] transition hover:bg-[rgb(var(--color-refautomex))] hover:text-[rgb(var(--color-text-base))] disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isLookupLoading ? t('checkout.searching') : t('checkout.lookupSubmit')}
              </button>
            </form>
            {lookupError && <p className="mt-4 text-sm text-red-600">{lookupError}</p>}
            {lookupResult && (
              <article className="mt-6 rounded-2xl border border-[rgb(var(--color-text))]/15 bg-[rgb(var(--color-card))] p-6 shadow">
                <div className="flex flex-wrap justify-between gap-3 border-b border-[rgb(var(--color-text))]/10 pb-4">
                  <div>
                    <p className="text-xs uppercase font-semibold text-[rgb(var(--color-text))]/60">
                      {t('checkout.shortFolio')}
                    </p>
                    <p className="text-lg font-bold linear-text-title">
                      {lookupResult.friendlyFolio}
                    </p>
                  </div>
                  <div className="text-right text-sm text-[rgb(var(--color-text))]/80">
                    <p className="font-semibold text-[rgb(var(--color-text))]">{t('checkout.amount')}</p>
                    <p className="tabular-nums">{currencyFormatter.format((lookupResult.amount || 0) / 100)}</p>
                  </div>
                </div>
                <div className="py-4">
                  <OrderProgress etapa={lookupResult.etapa} paso={lookupResult.paso} />
                </div>
                {lookupResult.email && (
                  <p className="pb-2 text-sm text-[rgb(var(--color-text))]/70">
                    <span className="font-semibold text-[rgb(var(--color-text))]">{t('account.mail')}: </span>
                    {lookupResult.email}
                  </p>
                )}
                {lookupResult.fulfillmentNote && (
                  <div className="mt-4 rounded-2xl border border-[rgb(var(--color-text))]/10 bg-[rgb(var(--color-card))] px-4 py-3 text-sm text-[rgb(var(--color-text))]/80">
                    <p className="text-xs uppercase font-semibold text-[rgb(var(--color-text))]/60 mb-1">
                      {t('checkout.note')}
                    </p>
                    <p>{lookupResult.fulfillmentNote}</p>
                  </div>
                )}
                <div className="py-4 border-t border-[rgb(var(--color-text))]/10">
                  <p className="text-xs font-semibold uppercase text-[rgb(var(--color-text))]/60 mb-2">
                    {t('checkout.items')}
                  </p>
                  <ul className="space-y-2 text-sm text-[rgb(var(--color-text))]/80">
                    {(lookupResult.items ?? []).map((item, idx) => (
                      <li
                        key={`${lookupResult.friendlyFolio}-item-${idx}`}
                        className="flex justify-between gap-3"
                      >
                        <span className="font-medium truncate">{item.description}</span>
                        <span className="whitespace-nowrap">
                          {item.quantity} x{' '}
                          {currencyFormatter.format((item.total || 0) / 100)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </article>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

/** Un paso numerado del lado izquierdo, como en ztellarcar. */
function Paso({ n, titulo, children }) {
  return (
    <section className="border-b border-[rgb(var(--color-text))]/10 py-8">
      <h2 className="mb-6 flex items-center gap-3 text-xl font-bold">
        <span className="grid size-8 place-items-center rounded-full bg-[rgb(var(--color-text))] font-mono text-xs text-[rgb(var(--color-bg))]">{n}</span>
        {titulo}
      </h2>
      {children}
    </section>
  );
}

/** Campo con la etiqueta adentro, que sube al escribir. */
function CampoFlotante({ etiqueta, className = '', ...resto }) {
  return (
    <label className={`relative block ${className}`}>
      <input
        {...resto}
        placeholder=" "
        className="peer h-14 w-full rounded-2xl border border-[rgb(var(--color-text))]/15 bg-[rgb(var(--color-bg))] px-4 pt-4 text-[15px] tabular-nums text-[rgb(var(--color-text))] outline-none transition focus:border-[rgb(var(--color-text))]"
      />
      <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sm text-[rgb(var(--color-text))]/50 transition-all peer-focus:top-3.5 peer-focus:text-[11px] peer-[:not(:placeholder-shown)]:top-3.5 peer-[:not(:placeholder-shown)]:text-[11px]">
        {etiqueta}
      </span>
    </label>
  );
}

/** Una opcion elegida (envio estandar, tarjeta): por ahora es la unica de cada paso. */
function Opcion({ icono: Icono, titulo, aparte }) {
  return (
    <div className="relative flex items-center gap-3 rounded-2xl border border-[rgb(var(--color-text))] bg-[rgb(var(--color-text))] p-4 text-[rgb(var(--color-bg))]">
      <Icono className="size-5 shrink-0 text-[rgb(var(--color-galaxy))]" aria-hidden="true" />
      <span className="flex-1 text-sm font-semibold">{titulo}</span>
      <span className="text-xs text-[rgb(var(--color-bg))]/70">{aparte}</span>
      <span className="absolute -right-2 -top-2 grid size-6 place-items-center rounded-full bg-[rgb(var(--color-galaxy))] text-[rgb(var(--color-text))]">
        <FaCheck className="size-3" aria-hidden="true" />
      </span>
    </div>
  );
}

function Renglon({ etiqueta, valor, dorado }) {
  return (
    <div className="flex justify-between">
      <dt className="text-[rgb(var(--color-bg))]/60">{etiqueta}</dt>
      <dd className={`tabular-nums ${dorado ? 'text-[rgb(var(--color-galaxy))]' : ''}`}>{valor}</dd>
    </div>
  );
}
