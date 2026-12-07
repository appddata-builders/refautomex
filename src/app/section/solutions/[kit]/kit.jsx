'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { PiCaretRight, PiCheckCircleFill, PiShoppingCartSimpleFill, PiWhatsappLogoFill } from 'react-icons/pi';
import MetaHead from '@/app/components/meta-head';
import KitTiles, { ICONO_KIT } from '@/app/components/principal/solutions/kit-tiles';
import VehicleBar from '@/app/components/principal/solutions/vehicle-bar';
import Spinner from '@/app/components/principal/spinner';
import { formatoPrecio } from '@/app/lib/ofertas-tienda';
import { resolveMainProductImage } from '@/app/lib/product-images';
import { useCart } from '@/app/lib/shopping-context';
import { KITS, armarKit, buscarKit, enlaceWhatsappTienda } from '@/app/lib/soluciones';
import { useArbolVehiculos, useCatalogoTienda } from '@/app/lib/use-catalogo-tienda';
import { guardarVehiculo, useVehiculo } from '@/app/lib/use-vehiculo';
import { etiquetaVehiculo, vehiculoAParametro, vehiculoDeParametro } from '@/app/lib/vehiculos';
import { useTranslation } from '@/app/lib/text/text-provider';

const SINTOMAS = [1, 2, 3, 4];

/**
 * Un kit (Soluciones > Kit de frenos, por ejemplo): para que sirve, el armado
 * para el auto del cliente con las piezas de la tienda, y lo que la tienda no
 * tiene en linea se cotiza por WhatsApp.
 */
export default function Kit({ slug, vehiculoParam = '' }) {
    const { t, i18n } = useTranslation();
    const lang = i18n?.language || 'es';
    const kit = buscarKit(slug);
    const guardado = useVehiculo();
    const [elegido, setElegido] = useState(() => vehiculoDeParametro(vehiculoParam));
    const vehiculo = elegido ?? guardado;
    const { productos, cargando, error, reintentar } = useCatalogoTienda(vehiculo);
    const arbol = useArbolVehiculos();

    const elegir = (nuevo) => {
        setElegido(nuevo);
        guardarVehiculo(nuevo);
        const params = new URLSearchParams(window.location.search);
        params.set('vehiculo', vehiculoAParametro(nuevo));
        window.history.replaceState(null, '', `${window.location.pathname}?${params}`);
    };

    const nombre = t(`solutions.kits.${slug}.name`);
    const Icono = ICONO_KIT[slug];
    const listo = vehiculo?.anio && !cargando && !error;

    return (
        <section className="relative isolate min-h-screen bg-[rgb(var(--color-card))] pt-32">
            <MetaHead title={nombre} />
            <div className="absolute inset-0 -z-10 bg-linear-to-br from-[rgb(var(--color-card))] via-[rgb(var(--color-gray))] to-[rgb(var(--color-bg))]" />
            <div className="mx-auto max-w-6xl px-4 pb-20 sm:px-6 lg:px-8">
                <nav aria-label={t('solutions.breadcrumb')} className="flex items-center gap-1.5 text-sm text-[rgb(var(--color-text))]/60">
                    <Link href={`/section/solutions?lang=${lang}`} className="hover:underline">{t('navbar.solutions')}</Link>
                    <PiCaretRight className="size-3" aria-hidden="true" />
                    <span className="text-[rgb(var(--color-text))]">{nombre}</span>
                </nav>
                <div className="mt-6 flex items-start gap-5">
                    <span className="hidden size-16 shrink-0 place-items-center rounded-full bg-[rgb(var(--color-galaxy))]/25 text-[rgb(var(--color-text))] sm:grid">
                        <Icono className="size-8" aria-hidden="true" />
                    </span>
                    <div>
                        <p className="text-xs font-bold uppercase tracking-[0.25em] text-[rgb(var(--color-text))]/55">
                            {t('solutions.eyebrow')} · {t(`solutions.kits.${slug}.short`)}
                        </p>
                        <h1 className="mt-3 text-balance py-1 text-4xl font-bold tracking-tight gradient-text-title sm:text-5xl">{nombre}</h1>
                        <p className="mt-3 max-w-2xl text-lg text-[rgb(var(--color-text))]/70">{t(`solutions.kits.${slug}.pitch`)}</p>
                    </div>
                </div>

                <div className="mt-10">
                    <VehicleBar
                        vehiculo={vehiculo}
                        arbol={arbol}
                        onElegir={elegir}
                        submitLabel={t('solutions.seeMyKit')}
                    />
                </div>

                {vehiculo?.anio && cargando && <Spinner />}
                {vehiculo?.anio && error && (
                    <div role="alert" className="mt-8 rounded-2xl bg-[rgb(var(--color-bg))] p-6 text-center text-[rgb(var(--color-text))]">
                        <p className="font-semibold">{t('common.errorProducts')}</p>
                        <button type="button" onClick={reintentar} className="mt-3 font-semibold underline">{t('common.retry')}</button>
                    </div>
                )}
                {listo && (
                    <KitBuilder
                        key={`${slug}-${etiquetaVehiculo(vehiculo)}`}
                        kit={kit}
                        vehiculo={vehiculo}
                        productos={productos}
                        lang={lang}
                    />
                )}
            </div>

            <Explainer slug={slug} kit={kit} />

            <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:px-8">
                <h2 className="text-3xl font-bold tracking-tight text-[rgb(var(--color-text))]">{t('solutions.otherKits')}</h2>
                <div className="mt-8">
                    <KitTiles
                        kits={KITS.filter((item) => item.slug !== slug)}
                        href={(item) => `/section/solutions/${item.slug}?${new URLSearchParams({
                            lang,
                            ...(vehiculo ? { vehiculo: vehiculoAParametro(vehiculo) } : {}),
                        })}`}
                    />
                </div>
            </div>
        </section>
    );
}

/**
 * Las ranuras del kit para el auto. Cada una con su pieza (la mas barata
 * primero, se puede cambiar) y si va o no; lo que no hay en linea se lista
 * para pedirlo por WhatsApp.
 */
function KitBuilder({ kit, vehiculo, productos, lang }) {
    const { t } = useTranslation();
    const { addToCart } = useCart();
    const ranuras = useMemo(() => armarKit(kit, vehiculo, productos), [kit, vehiculo, productos]);
    const [incluidas, setIncluidas] = useState(() => Object.fromEntries(
        ranuras.map((r) => [r.id, r.on && r.opciones.length > 0])
    ));
    const [elecciones, setElecciones] = useState(() => Object.fromEntries(
        ranuras.filter((r) => r.opciones.length).map((r) => [r.id, r.opciones[0].clave])
    ));
    const [agregadas, setAgregadas] = useState(0);

    // una opcion es lo que va al carrito por esa ranura (una pieza, o la derecha con su izquierda)
    const elegidaDe = (ranura) => ranura.opciones.find((o) => o.clave === elecciones[ranura.id]) ?? ranura.opciones[0];
    const enCarrito = ranuras.filter((r) => incluidas[r.id] && r.opciones.length);
    const total = enCarrito.reduce((suma, r) => suma + elegidaDe(r).precio, 0);
    const piezas = enCarrito.reduce((suma, r) => suma + r.piezas, 0);
    const faltan = ranuras.filter((r) => !r.opciones.length && r.on);
    const nombreRanura = (r) => t(`solutions.kits.${kit.slug}.slots.${r.id}`);
    const nombreKit = t(`solutions.kits.${kit.slug}.name`);
    const auto = etiquetaVehiculo(vehiculo);

    const agregar = () => {
        enCarrito.forEach((r) => elegidaDe(r).lineas.forEach(([producto, cantidad]) => addToCart(producto, cantidad)));
        setAgregadas(piezas);
    };

    const mensaje = faltan.length
        ? t('solutions.whatsappMissing', { kit: nombreKit, vehicle: auto, parts: faltan.map(nombreRanura).join(', ') })
        : t('solutions.whatsappKit', { kit: nombreKit, vehicle: auto });

    return (
        <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_20rem]">
            <ul className="divide-y divide-[rgb(var(--color-text))]/10 overflow-hidden rounded-3xl border border-[rgb(var(--color-text))]/10 bg-[rgb(var(--color-bg))]/80">
                {ranuras.map((ranura) => {
                    const hay = ranura.opciones.length > 0;
                    const elegida = hay ? elegidaDe(ranura) : null;
                    const marcada = Boolean(incluidas[ranura.id]);
                    return (
                        <li key={ranura.id} className={`flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5 ${hay ? '' : 'opacity-70'}`}>
                            <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
                                <input
                                    type="checkbox"
                                    checked={marcada}
                                    disabled={!hay}
                                    onChange={(event) => setIncluidas((prev) => ({ ...prev, [ranura.id]: event.target.checked }))}
                                    className="mt-1 size-5 shrink-0 accent-[rgb(var(--color-galaxy))] disabled:cursor-not-allowed"
                                />
                                <span className="min-w-0">
                                    <span className="block font-semibold text-[rgb(var(--color-text))]">
                                        {nombreRanura(ranura)}
                                        <span className="ml-2 text-sm font-normal text-[rgb(var(--color-text))]/55">× {ranura.piezas}</span>
                                        {!ranura.on && <span className="ml-2 text-xs font-normal text-[rgb(var(--color-text))]/50">{t('solutions.optional')}</span>}
                                    </span>
                                    {ranura.pista && <span className="block text-sm text-[rgb(var(--color-text))]/55">{t(`solutions.kits.${kit.slug}.hints.${ranura.id}`)}</span>}
                                    {!hay && <span className="mt-1 block text-sm font-medium text-[rgb(var(--color-text))]/70">{t('solutions.notOnline')}</span>}
                                </span>
                            </label>
                            {hay && (
                                <div className="flex items-center gap-3 sm:w-[24rem]">
                                    <img
                                        src={resolveMainProductImage(elegida.producto)}
                                        alt=""
                                        loading="lazy"
                                        className="size-14 shrink-0 rounded-xl bg-white object-cover shadow-sm"
                                    />
                                    <div className="min-w-0 flex-1">
                                        {ranura.opciones.length > 1 ? (
                                            <select
                                                value={elegida.clave}
                                                onChange={(event) => setElecciones((prev) => ({ ...prev, [ranura.id]: event.target.value }))}
                                                aria-label={nombreRanura(ranura)}
                                                className="w-full truncate rounded-xl border border-[rgb(var(--color-text))]/15 bg-[rgb(var(--color-card))] px-2 py-2 text-sm text-[rgb(var(--color-text))] [&>option]:text-black"
                                            >
                                                {ranura.opciones.map((opcion) => (
                                                    <option key={opcion.clave} value={opcion.clave}>
                                                        {opcion.descripcion} · {formatoPrecio(opcion.precio)}
                                                    </option>
                                                ))}
                                            </select>
                                        ) : (
                                            <p className="line-clamp-2 text-sm text-[rgb(var(--color-text))]">{elegida.descripcion}</p>
                                        )}
                                        <p className="mt-1 text-xs text-[rgb(var(--color-text))]/55">{elegida.lineas.map(([p]) => p.num_parte).join(' + ')}</p>
                                    </div>
                                    <span className="shrink-0 text-right font-bold tabular-nums text-[rgb(var(--color-text))]">
                                        {formatoPrecio(elegida.precio)}
                                    </span>
                                </div>
                            )}
                        </li>
                    );
                })}
            </ul>

            <aside className="flex flex-col gap-4 self-start rounded-3xl bg-[rgb(var(--color-bg))]/90 p-5 shadow-lg shadow-[rgb(var(--color-galaxy))]/20 lg:sticky lg:top-32">
                <p className="text-sm text-[rgb(var(--color-text))]/60">{t('solutions.kitFor', { vehicle: auto })}</p>
                <p className="flex items-baseline justify-between text-[rgb(var(--color-text))]">
                    <span>{t('solutions.pieces', { count: piezas })}</span>
                    <span className="text-2xl font-bold tabular-nums">{formatoPrecio(total)}</span>
                </p>
                <p className="text-xs text-[rgb(var(--color-text))]/55">{t('solutions.taxIncluded')}</p>
                {agregadas > 0 ? (
                    <div role="status" className="rounded-2xl bg-emerald-500/15 p-3 text-sm text-[rgb(var(--color-text))]">
                        <p className="flex items-center gap-2 font-semibold">
                            <PiCheckCircleFill className="size-5 text-emerald-500" aria-hidden="true" />
                            {t('solutions.added', { count: agregadas })}
                        </p>
                        <Link href={`/section/shopping?lang=${lang}`} className="mt-2 inline-block font-semibold underline underline-offset-4">
                            {t('solutions.goToCart')}
                        </Link>
                    </div>
                ) : (
                    <button
                        type="button"
                        onClick={agregar}
                        disabled={!piezas}
                        className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[rgb(var(--color-galaxy))] px-5 font-bold text-[rgb(var(--color-text))] shadow-lg shadow-[rgb(var(--color-galaxy))]/40 transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none disabled:hover:translate-y-0"
                    >
                        <PiShoppingCartSimpleFill className="size-5" aria-hidden="true" />
                        {t('solutions.addToCart')}
                    </button>
                )}
                <div className="border-t border-[rgb(var(--color-text))]/10 pt-4">
                    <p className="text-sm text-[rgb(var(--color-text))]/70">
                        {faltan.length ? t('solutions.missingHint', { count: faltan.length }) : t('solutions.askHint')}
                    </p>
                    <a
                        href={enlaceWhatsappTienda(mensaje)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-3 inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-emerald-500 px-4 text-sm font-bold text-white shadow transition hover:bg-emerald-600"
                    >
                        <PiWhatsappLogoFill className="size-5" aria-hidden="true" />
                        {t('solutions.askWhatsapp')}
                    </a>
                </div>
            </aside>
        </div>
    );
}

/** Que incluye, senales de que hace falta y cada cuando. */
function Explainer({ slug, kit }) {
    const { t } = useTranslation();
    return (
        <div className="bg-[rgb(var(--color-text))] py-20 text-[rgb(var(--color-bg))]">
            <div className="mx-auto grid max-w-6xl gap-12 px-4 sm:px-6 lg:grid-cols-3 lg:px-8">
                <div>
                    <p className="text-xs font-bold uppercase tracking-[0.25em] text-[rgb(var(--color-bg))]/60">{t('solutions.includes')}</p>
                    <ul className="mt-6 flex flex-col gap-3">
                        {kit.ranuras.map((ranura) => (
                            <li key={ranura.id} className="flex items-start gap-3">
                                <PiCheckCircleFill className={`mt-0.5 size-5 shrink-0 ${ranura.on ? 'text-[rgb(var(--color-galaxy))]' : 'text-[rgb(var(--color-bg))]/30'}`} aria-hidden="true" />
                                <span>
                                    {t(`solutions.kits.${slug}.slots.${ranura.id}`)}
                                    {!ranura.on && <span className="text-[rgb(var(--color-bg))]/50"> · {t('solutions.optional')}</span>}
                                </span>
                            </li>
                        ))}
                    </ul>
                </div>
                <div>
                    <p className="text-xs font-bold uppercase tracking-[0.25em] text-[rgb(var(--color-bg))]/60">{t('solutions.signs')}</p>
                    <ul className="mt-6 flex flex-col gap-3 text-[rgb(var(--color-bg))]/85">
                        {SINTOMAS.map((n) => (
                            <li key={n} className="flex items-start gap-3">
                                <span className="mt-2.5 size-1.5 shrink-0 rotate-45 bg-[rgb(var(--color-galaxy))]" aria-hidden="true" />
                                {t(`solutions.kits.${slug}.symptom${n}`)}
                            </li>
                        ))}
                    </ul>
                </div>
                <div>
                    <p className="text-xs font-bold uppercase tracking-[0.25em] text-[rgb(var(--color-bg))]/60">{t('solutions.when')}</p>
                    <p className="mt-6 leading-relaxed text-[rgb(var(--color-bg))]/80">{t(`solutions.kits.${slug}.interval`)}</p>
                </div>
            </div>
        </div>
    );
}
