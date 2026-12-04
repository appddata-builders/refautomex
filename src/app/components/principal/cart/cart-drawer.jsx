'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import { FaTrashCan, FaXmark } from 'react-icons/fa6';
import { PiShoppingCartSimpleFill } from 'react-icons/pi';
import QtyStepper from '@/app/components/principal/cart/qty-stepper';
import { MAX_QTY } from '@/app/components/principal/products/product-card';
import { carritoUi, useCarritoUi } from '@/app/lib/carrito-ui';
import { CLASES, COMPRA_MINIMA, TARIFAS, claseEnvio, cotizarEnvio } from '@/app/lib/envio';
import { resolveMainProductImage } from '@/app/lib/product-images';
import { useCart } from '@/app/lib/shopping-context';
import { useVehiculo } from '@/app/lib/use-vehiculo';
import { etiquetaCorta, vehiculoAParametro } from '@/app/lib/vehiculos';
import { useTranslation } from '@/app/lib/text/text-provider';

const pesos = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 });
const pesosExactos = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });

/**
 * El carrito lateral de ztellarcar (components/cart-drawer.tsx): se abre con
 * el icono del carrito. Arriba cuanto falta para el envio gratis; en cada
 * renglon la cantidad (aqui, no en la tarjeta) y quitar; abajo la compra
 * minima, el subtotal y "Ir a pagar", que lleva a la pagina de cobro (C.P. y
 * Stripe). Los precios son los del carrito; la pagina de cobro los vuelve a
 * leer de la base antes de cobrar.
 */
export default function CartDrawer({ lang = 'es' }) {
    const { t } = useTranslation();
    const { abierto } = useCarritoUi();
    const { cart, updateCartItemQuantity, removeFromCart } = useCart();
    const vehiculo = useVehiculo();

    const lineas = cart.map((item) => {
        const cantidad = Number(item.quantity) || 1;
        const precio = Number(item.precio) || 0;
        return { item, cantidad, precio, total: precio * cantidad, regular: Number(item.precioRegular ?? precio) || precio };
    });
    const piezas = lineas.reduce((n, l) => n + l.cantidad, 0);
    const subtotal = lineas.reduce((n, l) => n + l.total, 0);
    const ahorro = lineas.reduce((n, l) => n + Math.max(0, l.regular - l.precio) * l.cantidad, 0);
    const envio = cotizarEnvio(lineas.map((l) => ({ clase: claseEnvio(l.item), cantidad: l.cantidad })), subtotal);
    const tarifa = TARIFAS[envio.clase];
    const avance = tarifa.gratisDesde ? Math.min(1, subtotal / tarifa.gratisDesde) : 0;
    const faltaMinimo = Math.max(0, COMPRA_MINIMA - subtotal);
    const notaEnvio = envio.clase === 'voluminoso'
        ? t('checkout.shipNoteBulky', { fee: pesos.format(tarifa.cuota), pieces: envio.piezas })
        : envio.costo === 0
            ? t('checkout.shipNoteFree')
            : t(envio.clase === 'mediano' ? 'checkout.shipNoteMedium' : 'checkout.shipNoteSmall', { fee: pesos.format(tarifa.cuota), from: pesos.format(tarifa.gratisDesde) });

    // Escape cierra y, abierto, la pagina de atras no se desplaza.
    useEffect(() => {
        if (!abierto) return undefined;
        const alEscape = (e) => { if (e.key === 'Escape') carritoUi.cerrar(); };
        const raiz = document.documentElement;
        const antes = raiz.style.overflow;
        raiz.style.overflow = 'hidden';
        window.addEventListener('keydown', alEscape);
        return () => {
            raiz.style.overflow = antes;
            window.removeEventListener('keydown', alEscape);
        };
    }, [abierto]);

    const leyenda = (clase) => {
        const r = TARIFAS[clase];
        return r.porPieza
            ? t('cart.legendBulky', { fee: pesos.format(r.cuota) })
            : t(`cart.legend.${clase}`, { from: pesos.format(r.gratisDesde) });
    };

    return (
        <AnimatePresence>
            {abierto && (
                <div className="pointer-events-auto fixed inset-0 z-[1350]" role="dialog" aria-modal="true" aria-label={t('cart.title')}>
                    <motion.div
                        className="absolute inset-0 bg-slate-950/50"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        onClick={carritoUi.cerrar}
                    />
                    <motion.div
                        initial={{ x: '100%' }}
                        animate={{ x: 0 }}
                        exit={{ x: '100%' }}
                        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                        className="absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-[rgb(var(--color-bg))] text-[rgb(var(--color-text))] shadow-2xl"
                    >
                        <div className="flex h-16 items-center justify-between border-b border-[rgb(var(--color-text))]/10 px-6">
                            <h2 className="text-lg font-bold">
                                {t('cart.title')} <span className="font-mono text-sm font-normal text-[rgb(var(--color-text))]/50">({piezas})</span>
                            </h2>
                            <button type="button" onClick={carritoUi.cerrar} aria-label={t('cart.close')} className="grid size-10 place-items-center rounded-full transition hover:bg-[rgb(var(--color-text))]/10">
                                <FaXmark className="size-5" />
                            </button>
                        </div>

                        {/* Cuanto falta para el envio gratis, segun el paquete mas grande del pedido. */}
                        <div className="border-b border-[rgb(var(--color-text))]/10 px-6 py-4">
                            <p className="text-sm text-[rgb(var(--color-text))]/75">
                                {envio.faltaParaGratis === null ? (
                                    t('cart.bulkyNote', { fee: pesos.format(TARIFAS.voluminoso.cuota) })
                                ) : envio.faltaParaGratis > 0 ? (
                                    <>
                                        {t('cart.freeLeftHead')}{' '}
                                        <strong className="font-bold tabular-nums text-[rgb(var(--color-text))]">{pesos.format(envio.faltaParaGratis)}</strong>{' '}
                                        {t('cart.freeLeftTail')}
                                        {envio.clase === 'mediano' && ` ${t('cart.freeLeftMedium')}`}
                                    </>
                                ) : (
                                    <span className="font-semibold text-[rgb(var(--color-text))]">{t('cart.freeDone')}</span>
                                )}
                            </p>
                            {envio.faltaParaGratis !== null && (
                                <div className="relative mt-3 h-1 overflow-hidden rounded-full bg-[rgb(var(--color-text))]/10">
                                    <motion.div
                                        className="absolute inset-y-0 left-0 rounded-full bg-[rgb(var(--color-galaxy))]"
                                        initial={false}
                                        animate={{ width: `${avance * 100}%` }}
                                        transition={{ type: 'spring', stiffness: 120, damping: 20 }}
                                    />
                                </div>
                            )}
                            <p className="mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px] text-[rgb(var(--color-text))]/55">
                                <span>{t('cart.bySize')}</span>
                                {CLASES.map((clase) => (
                                    <span
                                        key={clase}
                                        className={`rounded-full border px-2 py-0.5 ${lineas.length > 0 && envio.clase === clase ? 'border-[rgb(var(--color-text))] text-[rgb(var(--color-text))]' : 'border-[rgb(var(--color-text))]/15'}`}
                                    >
                                        {leyenda(clase)}
                                    </span>
                                ))}
                            </p>
                        </div>

                        <div className="flex-1 overflow-y-auto">
                            {lineas.length === 0 ? (
                                <div className="flex h-full flex-col items-center justify-center px-8 py-16 text-center">
                                    <PiShoppingCartSimpleFill className="size-16 text-[rgb(var(--color-galaxy))]" aria-hidden="true" />
                                    <p className="mt-6 text-2xl font-bold">{t('cart.empty')}</p>
                                    <p className="mt-2 text-sm text-[rgb(var(--color-text))]/60">{t('cart.emptyHint')}</p>
                                    <Link
                                        href={`/section/products?lang=${lang}`}
                                        onClick={carritoUi.cerrar}
                                        className="mt-8 rounded-full bg-[rgb(var(--color-galaxy))] px-6 py-3 text-sm font-bold"
                                    >
                                        {t('cart.explore')}
                                    </Link>
                                </div>
                            ) : (
                                <ul className="flex flex-col">
                                    <AnimatePresence initial={false}>
                                        {lineas.map(({ item, cantidad, total, regular, precio }) => (
                                            <motion.li
                                                key={item.num_parte}
                                                layout
                                                initial={{ opacity: 0, height: 0 }}
                                                animate={{ opacity: 1, height: 'auto' }}
                                                exit={{ opacity: 0, height: 0, transition: { duration: 0.25 } }}
                                                className="overflow-hidden border-b border-[rgb(var(--color-text))]/10"
                                            >
                                                <div className="flex gap-4 px-6 py-5">
                                                    <img
                                                        src={resolveMainProductImage(item)}
                                                        alt=""
                                                        loading="lazy"
                                                        className="size-20 shrink-0 rounded-xl border border-[rgb(var(--color-text))]/10 bg-white object-contain p-1.5"
                                                    />
                                                    <div className="flex min-w-0 flex-1 flex-col">
                                                        <p className="text-xs text-[rgb(var(--color-text))]/50">
                                                            {[item.num_parte, item.grupo].filter(Boolean).join(' · ')}
                                                        </p>
                                                        <p className="line-clamp-2 text-sm font-semibold leading-snug" title={item.descripcion}>
                                                            {item.descripcion}
                                                        </p>
                                                        <div className="mt-auto flex items-center justify-between pt-3">
                                                            <QtyStepper
                                                                value={cantidad}
                                                                max={MAX_QTY}
                                                                onChange={(n) => updateCartItemQuantity(item, n)}
                                                            />
                                                            <div className="flex items-center gap-1">
                                                                <span className="flex items-baseline gap-1.5 text-sm font-bold tabular-nums">
                                                                    {precio < regular && (
                                                                        <span className="text-xs font-normal text-[rgb(var(--color-text))]/45 line-through">{pesosExactos.format(regular * cantidad)}</span>
                                                                    )}
                                                                    {pesosExactos.format(total)}
                                                                </span>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => removeFromCart(item)}
                                                                    aria-label={t('cart.remove', { name: item.descripcion })}
                                                                    className="grid size-8 place-items-center rounded-full text-[rgb(var(--color-text))]/45 transition hover:bg-[rgb(var(--color-text))]/10 hover:text-red-500"
                                                                >
                                                                    <FaTrashCan className="size-3.5" />
                                                                </button>
                                                            </div>
                                                        </div>
                                                    </div>
                                                </div>
                                            </motion.li>
                                        ))}
                                    </AnimatePresence>
                                </ul>
                            )}
                        </div>

                        {lineas.length > 0 && (
                            <div className="border-t border-[rgb(var(--color-text))]/10 px-6 pb-6 pt-5">
                                {faltaMinimo > 0 && (
                                    <div role="status" className="mb-4 rounded-2xl border border-amber-400/50 bg-amber-400/10 px-4 py-3 text-sm">
                                        <p>{t('cart.minimum', { min: pesos.format(COMPRA_MINIMA) })}</p>
                                        <Link
                                            href={`/section/solutions?${new URLSearchParams({ lang, ...(vehiculo ? { vehiculo: vehiculoAParametro(vehiculo) } : {}) })}`}
                                            onClick={carritoUi.cerrar}
                                            className="mt-2 inline-block font-semibold underline underline-offset-4"
                                        >
                                            {vehiculo ? t('vehicle.kitsFor', { vehicle: etiquetaCorta(vehiculo) }) : t('cart.seeKits')}
                                        </Link>
                                    </div>
                                )}
                                {ahorro > 0 && (
                                    <p className="mb-2 flex justify-between text-sm text-[rgb(var(--color-text))]/60">
                                        <span>{t('cart.savings')}</span>
                                        <span className="tabular-nums">{pesosExactos.format(ahorro)}</span>
                                    </p>
                                )}
                                <p className="flex items-baseline justify-between">
                                    <span className="text-[rgb(var(--color-text))]/65">{t('cart.subtotal')}</span>
                                    <span className="text-3xl font-extrabold tabular-nums">{pesosExactos.format(subtotal)}</span>
                                </p>
                                <p className="mt-1 text-xs text-[rgb(var(--color-text))]/55">
                                    {t('cart.taxNote')} {notaEnvio} {t('cart.coupons')}
                                </p>
                                {faltaMinimo > 0 ? (
                                    <button type="button" disabled className="mt-5 h-12 w-full cursor-not-allowed rounded-full bg-[rgb(var(--color-text))]/15 font-bold text-[rgb(var(--color-text))]/60">
                                        {t('cart.minimumButton', { min: pesos.format(COMPRA_MINIMA) })}
                                    </button>
                                ) : (
                                    <Link
                                        href={`/section/shopping?lang=${lang}`}
                                        onClick={carritoUi.cerrar}
                                        className="mt-5 flex h-12 w-full items-center justify-center rounded-full bg-[rgb(var(--color-galaxy))] font-bold shadow-lg shadow-[rgb(var(--color-galaxy))]/40 transition hover:-translate-y-0.5"
                                    >
                                        {t('cart.checkout')}
                                    </Link>
                                )}
                                <button type="button" onClick={carritoUi.cerrar} className="mx-auto mt-4 block text-sm text-[rgb(var(--color-text))]/60 underline-offset-4 hover:underline">
                                    {t('cart.keepShopping')}
                                </button>
                            </div>
                        )}
                    </motion.div>
                </div>
            )}
        </AnimatePresence>
    );
}
