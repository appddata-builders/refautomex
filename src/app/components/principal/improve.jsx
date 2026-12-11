'use client';
import RefautomexLogo from '@/app/components/refautomex-logo';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Atropos from 'atropos/react';
import 'atropos/css';
import { PiCarProfileFill } from 'react-icons/pi';
import VehicleSelector from '@/app/components/principal/vehicle-selector';
import { guardarVehiculo, useVehiculo } from '@/app/lib/use-vehiculo';
import { etiquetaVehiculo, vehiculoAParametro } from '@/app/lib/vehiculos';
import { useTranslation } from '@/app/lib/text/text-provider';

/**
 * Busca por tu auto: marca, modelo y anio (como ztellarcar). Al elegirlo se
 * guarda en el navegador y abre Productos filtrado para ese auto. Debajo, los
 * modelos con mas piezas en la tienda como atajos. Los modelos los lee el
 * servidor al armar el inicio (tienda-inicio-db.js): solo salen los que tienen
 * piezas.
 */
export default function Improve({ tienda = { vehiculos: [], modelos: [] } }) {
    const { i18n, t } = useTranslation();
    const lang = i18n?.language || 'es';
    const router = useRouter();
    const vehiculo = useVehiculo();
    const productosPara = (v) => `/section/products?${new URLSearchParams({ lang, vehiculo: vehiculoAParametro(v) })}`;

    return (
        <section className='overflow-hidden bg-[rgb(var(--color-bg)/0.90)]'>
            <div className='flex min-h-screen flex-col items-center justify-center pb-16'>
                <div className="text-4xl sm:text-5xl md:text-6xl gradient-text-title mt-5 md:mt-10 p-2 mx-auto px-10 font-bold text-center">{t('index.beginning.title')}</div>
                <div className="text-xl md:text-3xl text-[rgb(var(--color-text))] md:p-1 p-3 mb-3 text-center font-semibold">{t('index.beginning.leyend')}</div>
                <Atropos className="overflow-visible max-w-[400px] mx-auto my-10"
                    activeOffset={10} shadowScale={0.8}>
                    <div className='overflow-hidden px-5 bg-[rgb(var(--color-text-base))]
                    '>
                        <RefautomexLogo classAttr=" h-48 md:h-60 w-auto object-contain p-3 mx-auto" />
                    </div>
                </Atropos>

                {/* Busca por tu auto, justo debajo del logo. */}
                {tienda.vehiculos?.length > 0 && (
                    <div id="vehiculo" className="w-full max-w-5xl scroll-mt-32 px-4 sm:px-6 lg:px-8">
                        <h2 className="flex items-center justify-center gap-2 text-sm font-bold uppercase tracking-[0.2em] text-[rgb(var(--color-text))]/60">
                            <PiCarProfileFill className="size-5 text-[rgb(var(--color-galaxy))]" aria-hidden="true" />
                            {t('index.find.byCar')}
                        </h2>
                        <p className="mx-auto mt-3 max-w-2xl text-center text-[rgb(var(--color-text))]/70">
                            {vehiculo ? (
                                <>
                                    {t('vehicle.shoppingFor')}{' '}
                                    <strong className="font-semibold text-[rgb(var(--color-text))]">{etiquetaVehiculo(vehiculo)}</strong>.{' '}
                                    <Link href={productosPara(vehiculo)} className="font-semibold underline underline-offset-4">
                                        {t('vehicle.seeParts')}
                                    </Link>
                                </>
                            ) : t('vehicle.homeHint')}
                        </p>
                        <div className="mt-6 rounded-3xl bg-[rgb(var(--color-card))]/80 p-4 shadow-lg shadow-[rgb(var(--color-galaxy))]/20 sm:p-6">
                            <VehicleSelector
                                key={vehiculo ? etiquetaVehiculo(vehiculo) : 'sin-auto'}
                                arbol={tienda.vehiculos}
                                inicial={vehiculo}
                                onSubmit={(elegido) => {
                                    guardarVehiculo(elegido);
                                    router.push(productosPara(elegido));
                                }}
                            />
                        </div>
                        {tienda.modelos?.length > 0 && (
                            <>
                                <p className="mt-8 text-center text-xs font-semibold uppercase tracking-[0.2em] text-[rgb(var(--color-text))]/50">
                                    {t('vehicle.popular')}
                                </p>
                                <ul className="mt-4 flex flex-wrap justify-center gap-3">
                                    {tienda.modelos.map((modelo) => (
                                        <li key={`${modelo.marca}-${modelo.modelo}`}>
                                            <Link
                                                href={productosPara(modelo)}
                                                className="inline-flex items-center gap-2 rounded-full bg-[rgb(var(--color-card))] px-5 py-2.5 text-lg font-semibold text-[rgb(var(--color-text))] shadow shadow-[rgb(var(--color-galaxy))] transition hover:-translate-y-0.5 hover:shadow-md"
                                            >
                                                {modelo.modelo}
                                                <span className="rounded-full bg-[rgb(var(--color-galaxy))]/25 px-2 text-xs tabular-nums">{modelo.cuantos}</span>
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                            </>
                        )}
                    </div>
                )}
            </div>
        </section>
    )
}
