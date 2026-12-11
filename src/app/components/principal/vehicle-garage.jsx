'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PiCarProfileFill, PiToolboxFill } from 'react-icons/pi';
import { FaXmark } from 'react-icons/fa6';
import PopPortal from '@/app/lib/pop-portal';
import VehicleSelector from '@/app/components/principal/vehicle-selector';
import { guardarVehiculo, useVehiculo } from '@/app/lib/use-vehiculo';
import { etiquetaCorta, etiquetaVehiculo, vehiculoAParametro } from '@/app/lib/vehiculos';
import { useTranslation } from '@/app/lib/text/text-provider';

// Los autos de la tienda se piden una vez por visita (/api/vehiculos).
let arbolPedido = null;
export const pedirArbol = () => {
    arbolPedido ??= fetch('/api/vehiculos')
        .then((r) => (r.ok ? r.json() : { vehiculos: [] }))
        .then((d) => d.vehiculos ?? [])
        .catch(() => {
            arbolPedido = null;
            return [];
        });
    return arbolPedido;
};

/**
 * El boton "Vehiculo" del menu (el garage de ztellarcar): elegir o cambiar el
 * auto, que guarda y abre Productos filtrado para el; quitarlo; ir a sus kits.
 */
export default function VehicleGarage({ abierto, onCerrar, lang = 'es' }) {
    const { t } = useTranslation();
    const router = useRouter();
    const vehiculo = useVehiculo();
    const [arbol, setArbol] = useState(null);

    useEffect(() => {
        if (!abierto) return undefined;
        let vigente = true;
        pedirArbol().then((datos) => { if (vigente) setArbol(datos); });
        const alEscape = (e) => { if (e.key === 'Escape') onCerrar(); };
        window.addEventListener('keydown', alEscape);
        return () => {
            vigente = false;
            window.removeEventListener('keydown', alEscape);
        };
    }, [abierto, onCerrar]);

    if (!abierto) return null;

    return (
        <PopPortal>
            <div className="fixed inset-0 z-[1300] flex items-start justify-center overflow-y-auto bg-slate-950/70 px-4 py-24 backdrop-blur-sm" onClick={onCerrar}>
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="garage-titulo"
                    onClick={(e) => e.stopPropagation()}
                    className="w-full max-w-lg rounded-3xl bg-[rgb(var(--color-bg))] p-5 text-[rgb(var(--color-text))] shadow-2xl sm:p-6"
                >
                    <div className="flex items-start justify-between gap-4">
                        <div>
                            <h2 id="garage-titulo" className="flex items-center gap-2 text-xl font-bold">
                                <PiCarProfileFill className="size-6 text-[rgb(var(--color-galaxy))]" aria-hidden="true" />
                                {t('vehicle.garageTitle')}
                            </h2>
                            <p className="mt-1 text-sm text-[rgb(var(--color-text))]/65">{t('vehicle.garageHint')}</p>
                        </div>
                        <button type="button" onClick={onCerrar} aria-label={t('common.close')} className="grid size-9 shrink-0 place-items-center rounded-full hover:bg-[rgb(var(--color-text))]/10">
                            <FaXmark className="size-4" />
                        </button>
                    </div>

                    {vehiculo?.anio && (
                        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[rgb(var(--color-galaxy))]/15 px-4 py-3">
                            <span>
                                <span className="block text-xs font-semibold uppercase tracking-[0.2em] text-[rgb(var(--color-text))]/55">{t('vehicle.yourCar')}</span>
                                <span className="font-bold">{etiquetaVehiculo(vehiculo)}</span>
                            </span>
                            <span className="flex flex-wrap gap-2">
                                <Link
                                    href={`/section/solutions?${new URLSearchParams({ lang, vehiculo: vehiculoAParametro(vehiculo) })}`}
                                    onClick={onCerrar}
                                    className="inline-flex items-center gap-1.5 rounded-full bg-[rgb(var(--color-galaxy))] px-3 py-1.5 text-xs font-semibold"
                                >
                                    <PiToolboxFill className="size-4" aria-hidden="true" />
                                    {t('vehicle.kitsFor', { vehicle: etiquetaCorta(vehiculo) })}
                                </Link>
                                <button
                                    type="button"
                                    onClick={() => guardarVehiculo(null)}
                                    className="rounded-full border border-[rgb(var(--color-text))]/20 px-3 py-1.5 text-xs font-semibold"
                                >
                                    {t('vehicle.forget')}
                                </button>
                            </span>
                        </div>
                    )}

                    <div className="mt-5">
                        <VehicleSelector
                            key={vehiculo ? etiquetaVehiculo(vehiculo) : 'sin-auto'}
                            arbol={arbol}
                            inicial={vehiculo}
                            layout="stack"
                            onSubmit={(elegido) => {
                                guardarVehiculo(elegido);
                                onCerrar();
                                router.push(`/section/products?${new URLSearchParams({ lang, vehiculo: vehiculoAParametro(elegido) })}`);
                            }}
                        />
                    </div>
                </div>
            </div>
        </PopPortal>
    );
}
